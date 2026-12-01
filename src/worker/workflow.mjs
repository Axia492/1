import { ApiError, field, formFields, hash, identity, inputText, isUuid, keyed, now, sourceFields, statuses, validateCorrection, validateRegistration } from './domain.mjs';
import { audit, byId, meta, mirror, refreshProgress, reserve, runSync, settleCorrection, statement } from './store.mjs';

function conflict(error) {
  return /member_conflict|UNIQUE constraint failed: claims.student_key/i.test(String(error));
}

async function publishProgress(env) {
  if (!(await meta(env.db, 'last_sync')) || await meta(env.db, 'sync_lock') || await meta(env.db, 'sync_error')) return;
  await refreshProgress(env.db, now()).run();
}

export async function progress(env) {
  const updated = await meta(env.db, 'progress');
  const lastSync = await meta(env.db, 'last_sync');
  const snapshot = updated ? JSON.parse(updated) : { count: null, updatedAt: null };
  const hasError = await meta(env.db, 'sync_error');
  return { ...snapshot, target: 300, stale: Boolean(hasError) || !lastSync || Date.now() - Date.parse(lastSync) > 11 * 60 * 1000 };
}

async function finishRegistration(env, row) {
  try {
    const at = now();
    const source = await env.provider.create(JSON.parse(row.fields), row.id);
    const result = await mirror(env.db, env.secret, source, at);
    if (!result?.record_id) throw new Error('Missing confirmed record');
    await publishProgress(env);
    return result;
  } catch {
    const confirmed = await byId(env.db, row.id);
    if (confirmed?.record_id) return confirmed;
    throw new ApiError(503, '报名结果暂未确认。请保留当前页面并重试提交。');
  }
}

export async function register(env, body, email) {
  if (body.email !== email) throw new ApiError(401, '请重新验证当前填写的队长邮箱。');
  if (!isUuid(body.requestId) || body.consent !== true || (body.website ?? '') !== '') {
    throw new ApiError(400, '请检查报名信息并同意报名声明后提交。');
  }
  const id = body.requestId;
  const fields = validateRegistration(body.fields, body.teamSize);
  const keys = await identity(env.secret, fields);
  if (keys.repeated) throw new ApiError(400, '同一队伍内的学号不能重复。');
  const digest = await hash(JSON.stringify(fields));
  let row = await byId(env.db, id);
  if (!row) {
    if (!(await meta(env.db, 'last_sync'))) throw new ApiError(503, '报名信息暂未同步，请稍后重试。');
    try {
      row = await reserve(env.db, { id, at: now(), fields, captain: keys.captain, name: keys.name,
        email, status: statuses[0], digest }, keys.students);
    } catch (error) {
      row = await byId(env.db, id);
      if (!row && conflict(error)) throw new ApiError(409, '队伍内有学号已用于其他报名，请核对后再提交。');
      if (!row) throw error;
    }
  }
  if (row.owner_email !== email || row.payload_hash !== digest) {
    throw new ApiError(409, '提交编号已使用，请保留原报名信息重试或联系主办方。');
  }
  const result = row.record_id ? row : await finishRegistration(env, row);
  return { ok: true, receipt: result.receipt };
}

async function registrationView(env, row, stale = false) {
  return {
    ok: true, registrationKey: await keyed(env.secret, 'view:' + row.id), fields: JSON.parse(row.fields), status: row.status || null, submittedAt: row.submitted_at,
    syncedAt: row.synced_at, stale, revision: row.revision,
    editable: !stale && row.status === statuses[0] && !row.write_id,
  };
}

export async function lookupResult(env, auth) {
  const original = await byId(env.db, auth.registration_id);
  try {
    const startedAt = now();
    const source = await env.provider.get(original.record_id);
    const current = await mirror(env.db, env.secret, source, startedAt);
    if (current.owner_email !== auth.email) throw new ApiError(401, '请重新查询并验证报名信息。');
    return registrationView(env, current);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const current = await byId(env.db, auth.registration_id);
    if (current.owner_email !== auth.email) throw new ApiError(401, '请重新查询并验证报名信息。');
    return registrationView(env, current, true);
  }
}

export async function correct(env, owner, body, organizer = false, email = null) {
  if (!organizer && body.registrationKey !== await keyed(env.secret, 'view:' + owner.id)) throw new ApiError(409, '请重新查询报名后再修改。');
  if (!isUuid(body.requestId) || !Number.isInteger(body.revision)) throw new ApiError(400, '请刷新报名详情后重试。');
  const stored = await statement(env.db, 'SELECT * FROM corrections WHERE id = ? AND registration_id = ?',
    body.requestId, owner.id).first();
  if (stored) {
    if (stored.actor !== (organizer ? 'organizer' : 'captain')) throw new ApiError(409, '修改编号已使用。');
    if (stored.state === 'canceled') throw new ApiError(409, '审核状态已有变化，请联系主办方。');
    if (stored.state === 'confirmed') return registrationView(env, await byId(env.db, owner.id));
    return applyCorrection(env, stored, owner, false);
  }
  const at = now();
  let source;
  try { source = await env.provider.get(owner.record_id); }
  catch { throw new ApiError(503, '暂时无法核对最新审核状态，请稍后重试。'); }
  owner = await mirror(env.db, env.secret, source, at);
  if (!organizer && owner.owner_email !== email) throw new ApiError(401, '请重新查询并验证报名信息。');
  if (!organizer && owner.status !== statuses[0]) throw new ApiError(409, '仅待审核报名可在线补正，请联系主办方。');
  if (owner.write_id || owner.revision !== body.revision) throw new ApiError(409, '报名资料已有更新，请重新查询后修改。');

  const current = JSON.parse(owner.fields);
  let patch;
  let roster = [];
  const reason = organizer ? inputText(body.reason, 500) : '';
  if (organizer) {
    if (!reason) throw new ApiError(400, '请填写主办方修改记录。');
    const next = validateRegistration(body.fields, body.teamSize);
    const keys = await identity(env.secret, next);
    if (keys.repeated) throw new ApiError(400, '同一队伍内的学号不能重复。');
    const previous = new Set((await identity(env.secret, current)).students);
    roster = keys.students.filter(key => !previous.has(key));
    patch = Object.fromEntries(formFields.filter(key => (current[key] ?? '') !== (next[key] ?? ''))
      .map(key => [key, next[key] ?? null]));
  } else {
    patch = validateCorrection(body.fields, current);
  }
  if (!Object.keys(patch).length) return registrationView(env, owner);

  const operation = { id: body.requestId, registration_id: owner.id, fields: JSON.stringify(patch),
    actor: organizer ? 'organizer' : 'captain', reason, revision: owner.revision, state: 'pending', created_at: now() };
  try {
    await env.db.batch([
      statement(env.db, 'UPDATE registrations SET write_id = ? WHERE id = ? AND revision = ? AND write_id IS NULL',
        operation.id, owner.id, owner.revision),
      statement(env.db, 'INSERT INTO mirror_guards(value) SELECT 0 WHERE changes() != 1'),
      statement(env.db, 'INSERT INTO corrections VALUES (?, ?, ?, ?, ?, ?, ?, ?)', ...Object.values(operation)),
      ...roster.map(key => statement(env.db, 'INSERT INTO claims VALUES (?, ?)', key, owner.id)),
    ]);
  } catch (error) {
    if (conflict(error)) throw new ApiError(409, '修改中有学号已用于其他报名。');
    if (String(error).includes('constraint')) throw new ApiError(409, '报名资料已有更新，请重新查询后修改。');
    throw error;
  }
  return applyCorrection(env, operation, owner, true);
}

export async function applyCorrection(env, operation, owner, first) {
  const patch = JSON.parse(operation.fields);
  const at = now();
  try {
    const source = await env.provider.get(owner.record_id);
    let current = sourceFields(source.fields);
    const confirmed = () => Object.entries(patch).every(([key, value]) =>
      (current.fields[key] ?? '') === (value ?? ''));
    if (!confirmed()) {
      if (operation.actor === 'captain' && current.status !== statuses[0]) {
        await env.db.batch([
          statement(env.db, "UPDATE corrections SET state = 'canceled' WHERE id = ? AND state = 'pending'", operation.id),
          statement(env.db, 'UPDATE registrations SET write_id = NULL WHERE id = ? AND write_id = ?', owner.id, operation.id),
          audit(env.db, owner.id, 'correction_closed', operation.actor, { fields: Object.keys(patch) }),
        ]);
        throw new ApiError(409, '审核状态已有变化，请联系主办方。');
      }
      if (!first && Date.now() - Date.parse(operation.created_at) < 20000) {
        throw new ApiError(503, '修改结果暂未确认，请保留当前页面稍后重试。');
      }
      await env.provider.update(owner.record_id, patch);
      current = sourceFields((await env.provider.get(owner.record_id)).fields);
    }
    if (!confirmed()) throw new Error('Source did not confirm correction');
    await settleCorrection(env.db, env.secret, operation, owner, current, at);
    await publishProgress(env);
    return registrationView(env, await byId(env.db, owner.id));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const saved = await statement(env.db, 'SELECT state FROM corrections WHERE id = ?', operation.id).first('state');
    if (saved === 'confirmed') return registrationView(env, await byId(env.db, owner.id));
    throw new ApiError(503, '修改结果暂未确认，请保留当前页面稍后重试。');
  }
}

export async function reconcile(env) {
  await runSync(env.db, env.secret, env.provider);
  const { results: corrections } = await env.db.prepare("SELECT c.* FROM corrections c JOIN registrations r ON r.write_id = c.id WHERE c.state = 'pending' ORDER BY c.created_at LIMIT 10").all();
  // A timed-out correction can be confirmed by readback without resending it from the scheduler.
  for (const operation of corrections) {
    try {
      const owner = await byId(env.db, operation.registration_id);
      const at = now();
      const current = sourceFields((await env.provider.get(owner.record_id)).fields);
      if (Object.entries(JSON.parse(operation.fields)).every(([key, value]) => (current.fields[key] ?? '') === (value ?? ''))) {
        await settleCorrection(env.db, env.secret, operation, owner, current, at);
        await publishProgress(env);
      }
    } catch {
      console.error('Correction reconciliation pending');
    }
  }
}
