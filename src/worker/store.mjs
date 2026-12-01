import { identity, isUuid, now, sourceFields } from './domain.mjs';

export const statement = (db, sql, ...values) => db.prepare(sql).bind(...values);
export const byId = (db, id) => statement(db, 'SELECT * FROM registrations WHERE id = ?', id).first();
export const byRecord = (db, id) => statement(db, 'SELECT * FROM registrations WHERE record_id = ?', id).first();
export const meta = (db, key) => statement(db, 'SELECT value FROM metadata WHERE key = ?', key).first('value');
export const changed = result => result.meta.changes > 0;
export const saveMeta = (db, key, value) => statement(db,
  'INSERT INTO metadata VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);

function replaceRoster(db, id, keys) {
  return [
    statement(db, 'DELETE FROM members WHERE registration_id = ?', id),
    ...keys.map(key => statement(db, 'INSERT INTO members VALUES (?, ?)', id, key)),
  ];
}

export function audit(db, id, action, actor, detail) {
  return statement(db, 'INSERT INTO audit(registration_id, action, actor, detail, created_at) VALUES (?, ?, ?, ?, ?)',
    id, action, actor, JSON.stringify(detail), now());
}

export async function reserve(db, registration, keys) {
  const { id, at, fields, captain, name, email, status, digest } = registration;
  await db.batch([
    statement(db, 'INSERT INTO registrations(id, receipt, submitted_at, fields, captain_key, name_key, owner_email, status, payload_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, 'WING-' + id, at, JSON.stringify(fields), captain, name, email, status, digest),
    ...keys.map(key => statement(db, 'INSERT INTO claims VALUES (?, ?)', key, id)),
  ]);
  return byId(db, id);
}

async function mirrorWrites(db, secret, source, observedAt, current, skipUnchanged = false) {
  if (current?.record_id && current.record_id !== source.id) throw new Error('Duplicate Feishu submission reference');
  if (current?.write_id || (current?.synced_at && current.synced_at >= observedAt)) return [];

  const { fields, status } = sourceFields(source.fields);
  const serialized = JSON.stringify(fields);
  if (skipUnchanged && current?.record_id && current.fields === serialized && current.status === status) return [];
  const keys = await identity(secret, fields);
  const id = current?.id ?? 'legacy:' + source.id;
  const initial = !current;
  const update = initial
    ? statement(db, 'INSERT INTO registrations(id, record_id, receipt, submitted_at, fields, captain_key, name_key, status, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, source.id, '', source.created, serialized, keys.captain, keys.name, status, observedAt)
    : statement(db, 'UPDATE registrations SET submitted_at = CASE WHEN record_id IS NULL THEN COALESCE(?, submitted_at) ELSE submitted_at END, record_id = ?, fields = ?, captain_key = ?, name_key = ?, status = ?, synced_at = ?, revision = revision + ?, owner_email = CASE WHEN captain_key = ? AND name_key = ? THEN owner_email ELSE NULL END WHERE id = ?',
      source.created ?? null, source.id, serialized, keys.captain, keys.name, status, observedAt,
      Number(current.fields !== serialized || current.status !== status), keys.captain, keys.name, id);

  // First compare-and-write the observed revision. A failed comparison rolls back the whole roster batch.
  const commands = initial ? [] : [statement(db,
    'INSERT INTO mirror_guards(value) SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM registrations WHERE id = ? AND revision = ? AND write_id IS NULL AND synced_at IS ?)',
    id, current.revision, current.synced_at)];
  return [...commands, update, ...replaceRoster(db, id, keys.students),
    statement(db, "DELETE FROM legacy_invites WHERE registration_id = ? AND ? = 1", id,
      Number(Boolean(current && (current.captain_key !== keys.captain || current.name_key !== keys.name)))),
    statement(db, 'DELETE FROM claims WHERE registration_id = ?', id)];
}

export async function mirror(db, secret, source, observedAt) {
  const current = await byRecord(db, source.id) ?? (isUuid(source.token) ? await byId(db, source.token) : null);
  const writes = await mirrorWrites(db, secret, source, observedAt, current);
  if (!writes.length) return current;
  await db.batch(writes);
  return byRecord(db, source.id);
}

export function refreshProgress(db, updatedAt) {
  return statement(db, "INSERT INTO metadata(key, value) SELECT 'progress', json_object('count', COUNT(DISTINCT student_key), 'updatedAt', ?) FROM members WHERE true ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    updatedAt);
}

export async function settleCorrection(db, secret, operation, owner, updated, at) {
  const fields = updated.fields;
  const patch = JSON.parse(operation.fields);
  const keys = await identity(secret, fields);
  const changedCaptain = Number(owner.captain_key !== keys.captain || owner.name_key !== keys.name);
  await db.batch([
    statement(db, 'INSERT INTO mirror_guards(value) SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM registrations WHERE id = ? AND write_id = ?)',
      owner.id, operation.id),
    statement(db, 'UPDATE registrations SET fields = ?, status = ?, revision = revision + 1, synced_at = ?, write_id = NULL, captain_key = ?, name_key = ?, owner_email = CASE WHEN ? = 1 THEN NULL ELSE owner_email END WHERE id = ?',
      JSON.stringify(fields), updated.status, at, keys.captain, keys.name, changedCaptain, owner.id),
    ...replaceRoster(db, owner.id, keys.students),
    statement(db, 'DELETE FROM claims WHERE registration_id = ?', owner.id),
    statement(db, 'DELETE FROM legacy_invites WHERE registration_id = ? AND ? = 1', owner.id, changedCaptain),
    statement(db, "UPDATE corrections SET state = 'confirmed' WHERE id = ?", operation.id),
    audit(db, owner.id, 'correct', operation.actor, { reason: operation.reason, fields: Object.keys(patch) }),
  ]);
}

export async function runSync(db, secret, provider) {
  const startedAt = now();
  const lock = await statement(db, "INSERT INTO metadata VALUES ('sync_lock', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE metadata.value < ?",
    startedAt, new Date(Date.now() - 4 * 60 * 1000).toISOString()).run();
  if (!changed(lock)) return false;
  try {
    const rows = await provider.list();
    const seen = new Set(rows.map(row => row.id));
    if (seen.size !== rows.length) throw new Error('Duplicate source records');
    const { results: local } = await db.prepare('SELECT * FROM registrations').all();
    if (local.some(row => row.record_id && row.synced_at < startedAt && !seen.has(row.record_id))) {
      throw new Error('Source records unavailable; retaining last full snapshot');
    }
    const bySource = new Map(local.filter(row => row.record_id).map(row => [row.record_id, row]));
    const byToken = new Map(local.map(row => [row.id, row]));
    for (let offset = 0; offset < rows.length; offset += 30) {
      const batch = await Promise.all(rows.slice(offset, offset + 30).map(row => mirrorWrites(db, secret, row, startedAt,
        bySource.get(row.id) ?? (isUuid(row.token) ? byToken.get(row.token) : null), true)));
      const writes = batch.flat();
      if (writes.length) await db.batch(writes);
    }
    await db.batch([saveMeta(db, 'last_sync', now()), refreshProgress(db, now()),
      db.prepare("DELETE FROM metadata WHERE key = 'sync_error'")]);
    return true;
  } catch (error) {
    await saveMeta(db, 'sync_error', now()).run();
    throw error;
  } finally {
    await statement(db, "DELETE FROM metadata WHERE key = 'sync_lock' AND value = ?", startedAt).run();
  }
}
