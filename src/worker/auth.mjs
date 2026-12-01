import { ApiError, captainName, emailAddress, epoch, equal, hash, isUuid, keyed, now, randomCode, studentId } from './domain.mjs';
import { audit, byId, statement } from './store.mjs';

const noMatch = '若信息匹配且已绑定邮箱，验证码将发送至登记邮箱。';
const invalidCode = '验证码无效或已过期，请检查后重试或重新获取。';

async function limit(env, key, max, seconds) {
  const time = epoch();
  const fingerprint = await keyed(env.secret, 'rate:' + key);
  const result = await statement(env.db,
    'INSERT INTO rate_limits VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET hits = CASE WHEN expires <= ? THEN 1 ELSE hits + 1 END, expires = CASE WHEN expires <= ? THEN excluded.expires ELSE expires END RETURNING hits',
    fingerprint, time + seconds, time, time).first();
  if (result.hits > max) throw new ApiError(429, '操作过于频繁，请稍后再试。');
}

function ip(request, preview) {
  return preview ? 'local' : request.headers.get('CF-Connecting-IP') ?? 'unknown';
}

async function challenge(env, scope, registration, email, ctx) {
  const id = crypto.randomUUID();
  const code = randomCode();
  const mac = await keyed(env.secret, 'otp:' + id + ':' + code);
  await statement(env.db, 'INSERT INTO challenges(id, scope, email, registration_id, mac, expires) VALUES (?, ?, ?, ?, ?, ?)',
    id, scope, email, registration, mac, epoch() + 600).run();
  if (email && scope === 'signup') {
    try { await env.provider.send(email, code); }
    catch { throw new ApiError(503, '验证码暂时发送失败，请稍后重试。'); }
  } else {
    ctx.waitUntil((email ? env.provider.send(email, code) : Promise.resolve()).catch(() => {
      console.error('Lookup email delivery failed');
    }));
  }
  return { ok: true, challenge: id, message: scope === 'signup' ? '验证码已发送，请查看邮箱。' : noMatch };
}

export async function requestCode(env, request, body, ctx) {
  const email = emailAddress(body.email);
  if (!email || (env.preview && !email.endsWith('@example.test'))) throw new ApiError(400,
    env.preview ? '测试邮箱请使用 @example.test。' : '请输入有效的邮箱地址。');
  await limit(env, 'code-ip:' + ip(request, env.preview), 40, 600);
  await limit(env, 'code-email:' + email, 5, 600);
  return challenge(env, 'signup', null, email, ctx);
}

export async function requestLookup(env, request, body, ctx) {
  const id = studentId(body.studentId);
  const name = captainName(body.name);
  if (!id || !name) throw new ApiError(400, '请输入队长姓名和学号。');
  await limit(env, 'lookup-ip:' + ip(request, env.preview), 40, 600);
  await limit(env, 'lookup-student:' + id, 6, 600);
  const { results: rows } = await statement(env.db,
    'SELECT r.id, r.owner_email, i.email AS invite_email FROM registrations r LEFT JOIN legacy_invites i ON i.registration_id = r.id AND i.created_at >= ? AND i.expected_owner IS r.owner_email WHERE r.captain_key = ? AND r.name_key = ? AND r.record_id IS NOT NULL LIMIT 2',
    new Date(Date.now() - 7 * 86400000).toISOString(),
    await keyed(env.secret, 'student:' + id), await keyed(env.secret, 'name:' + name)).all();
  const row = rows.length === 1 ? rows[0] : null;
  const email = row?.invite_email || row?.owner_email || null;
  if (email) {
    try { await limit(env, 'code-email:' + email, 5, 600); }
    catch (error) {
      if (error.status !== 429) throw error;
      return challenge(env, 'lookup', null, null, ctx);
    }
  }
  return challenge(env, row?.invite_email ? 'link' : 'lookup', row?.id ?? null, email, ctx);
}

export async function verifyCode(env, request, body) {
  await limit(env, 'verify-ip:' + ip(request, env.preview), 80, 600);
  if (!isUuid(body.challenge) || typeof body.code !== 'string' || !/^\d{6}$/.test(body.code) ||
      !['lookup', 'signup'].includes(body.scope)) throw new ApiError(400, invalidCode);
  const row = await statement(env.db, 'SELECT * FROM challenges WHERE id = ? AND expires > ? AND used = 0 AND attempts < 5',
    body.challenge, epoch()).first();
  const entered = await keyed(env.secret, 'otp:' + body.challenge + ':' + body.code);
  if (!row || (row.scope === 'link' ? 'lookup' : row.scope) !== body.scope) throw new ApiError(400, invalidCode);
  if (!equal(entered, row.mac) || !row.email) {
    await statement(env.db, 'UPDATE challenges SET attempts = attempts + 1 WHERE id = ? AND used = 0 AND attempts < 5', row.id).run();
    throw new ApiError(400, invalidCode);
  }

  if (row.registration_id && row.scope === 'lookup') {
    const existing = await byId(env.db, row.registration_id);
    if (existing?.owner_email !== row.email) throw new ApiError(400, invalidCode);
  }
  const token = crypto.randomUUID() + crypto.randomUUID();
  const scope = body.scope;
  const expiry = scope === 'signup' ? 3600 : 1800;
  const updates = [
    statement(env.db, 'UPDATE challenges SET used = 1 WHERE id = ? AND used = 0 AND expires > ? AND attempts < 5', row.id, epoch()),
    statement(env.db, 'INSERT INTO mirror_guards(value) SELECT 0 WHERE changes() != 1'),
  ];
  if (row.scope === 'link') {
    updates.push(
      statement(env.db, 'UPDATE registrations SET owner_email = ?, revision = revision + 1 WHERE id = ? AND EXISTS (SELECT 1 FROM legacy_invites WHERE registration_id = ? AND email = ? AND created_at >= ? AND expected_owner IS registrations.owner_email)',
        row.email, row.registration_id, row.registration_id, row.email, new Date(Date.now() - 7 * 86400000).toISOString()),
      statement(env.db, 'INSERT INTO mirror_guards(value) SELECT 0 WHERE changes() != 1'),
      statement(env.db, 'DELETE FROM legacy_invites WHERE registration_id = ?', row.registration_id),
      audit(env.db, row.registration_id, 'bind_confirmed', 'captain', {}),
    );
  }
  updates.push(statement(env.db, 'INSERT INTO sessions VALUES (?, ?, ?, ?, ?)',
    await hash(token), scope, row.email, row.registration_id, epoch() + expiry));
  try { await env.db.batch(updates); }
  catch (error) {
    if (String(error).includes('CHECK constraint failed')) throw new ApiError(400, invalidCode);
    throw error;
  }
  const cookie = 'wing_' + scope + '=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + expiry +
    (env.preview ? '' : '; Secure');
  return { cookie, ok: true };
}

export async function session(env, request, scope) {
  const value = request.headers.get('Cookie')?.split(';').map(part => part.trim())
    .find(part => part.startsWith('wing_' + scope + '='))?.split('=')[1];
  if (!value || !/^[a-f0-9-]{72}$/.test(value)) throw new ApiError(401, '请先完成邮箱验证。');
  const row = await statement(env.db, 'SELECT * FROM sessions WHERE token_hash = ? AND scope = ? AND expires > ?',
    await hash(value), scope, epoch()).first();
  if (!row) throw new ApiError(401, '验证已过期，请重新获取验证码。');
  if (scope === 'lookup') {
    const registration = await byId(env.db, row.registration_id);
    if (!registration?.record_id || registration.owner_email !== row.email) throw new ApiError(401, '请重新查询并验证报名信息。');
  }
  return row;
}

export async function inviteLegacy(env, registration, body) {
  const email = emailAddress(body.email);
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!email || !reason || reason.length > 500 || (env.preview && !email.endsWith('@example.test'))) {
    throw new ApiError(400, '请填写核验说明及队长邮箱。');
  }
  if (registration.owner_email && body.replace !== true) throw new ApiError(409, '该报名已有验证邮箱。');
  await env.db.batch([
    statement(env.db, 'INSERT INTO mirror_guards(value) SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM registrations WHERE id = ? AND owner_email IS ?)', registration.id, registration.owner_email),
    statement(env.db, 'INSERT INTO legacy_invites(registration_id, email, created_at, expected_owner) VALUES (?, ?, ?, ?) ON CONFLICT(registration_id) DO UPDATE SET email = excluded.email, created_at = excluded.created_at, expected_owner = excluded.expected_owner',
      registration.id, email, now(), registration.owner_email),
    audit(env.db, registration.id, 'bind_invited', 'organizer', { reason, email }),
  ]);
  return { ok: true };
}

export async function cleanup(db, preview) {
  const time = epoch();
  await db.batch([statement(db, 'DELETE FROM challenges WHERE expires <= ?', time),
    statement(db, 'DELETE FROM sessions WHERE expires <= ?', time),
    statement(db, 'DELETE FROM rate_limits WHERE expires <= ?', time),
    ...(preview ? [statement(db, 'DELETE FROM preview_mail WHERE sent_at < ?', new Date(Date.now() - 3600000).toISOString())] : [])]);
}
