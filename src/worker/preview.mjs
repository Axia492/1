import { ApiError, emailAddress, field, people, statuses, validateRegistration } from './domain.mjs';
import { byRecord, meta, saveMeta, statement } from './store.mjs';
import { reconcile } from './workflow.mjs';

export function sampleFields(name, id) {
  const person = people[0];
  return validateRegistration({
    [field.team]: '预览测试队',
    [field.track]: '品牌设计',
    [field.phone]: '13100000000',
    [field.wechat]: 'preview-captain',
    [field.role]: '队长负责队伍统筹与视觉设计。',
    [field.course]: '未参与过',
    [person.name]: name, [person.student]: id, [person.school]: '测试学院',
    [person.major]: '测试专业', [person.link]: 'https://example.test/portfolio',
  }, 1);
}

let initial;
export async function initPreview(env) {
  if (await meta(env.db, 'test_seed')) return;
  initial ??= seed(env).finally(() => { initial = undefined; });
  await initial;
}

async function seed(env) {
  const samples = [
    ['sample-pending', '测试队长', '0001001', statuses[0], '2026-11-28T08:15:00.000Z'],
    ['sample-legacy', '历史队长', '0001002', statuses[1], '2026-11-26T08:30:00.000Z'],
    ['sample-rejected', '往届测试', '0001003', statuses[2], '2026-11-26T06:00:00.000Z'],
  ];
  await env.db.batch(samples.map(([record, name, student, status, date]) => statement(env.db,
    'INSERT OR IGNORE INTO preview_records(id, fields, created_at) VALUES (?, ?, ?)',
    record, JSON.stringify({ ...sampleFields(name, student), [field.status]: status }), date)));
  await reconcile(env);
  await env.db.batch([
    statement(env.db, 'UPDATE registrations SET owner_email = ? WHERE record_id = ? AND owner_email IS NULL',
      'captain@example.test', 'sample-pending'),
    saveMeta(env.db, 'test_seed', '1'),
  ]);
}

export async function mailbox(env, body) {
  const email = emailAddress(body.email);
  if (!email.endsWith('@example.test')) throw new ApiError(400, '测试邮箱请使用 @example.test。');
  const result = await statement(env.db, 'SELECT code, sent_at AS sentAt FROM preview_mail WHERE email = ? ORDER BY id DESC LIMIT 1', email).first();
  return { ok: true, message: result };
}

export async function review(env, body) {
  const row = await byRecord(env.db, body.recordId);
  if (!row) throw new ApiError(404, '找不到测试报名。');
  if (!statuses.includes(body.status)) throw new ApiError(400, '请选择有效的审核状态。');
  await env.provider.update(row.record_id, { [field.status]: body.status });
  await reconcile(env);
  return { ok: true };
}
