import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../worker/index.mjs';
import { field, people, statuses } from '../worker/domain.mjs';
import { sampleFields } from '../worker/preview.mjs';
import { runSync } from '../worker/store.mjs';
import { progress, register } from '../worker/workflow.mjs';

const address = 'http://127.0.0.1:8769';
const registration = '/api/registration/';
const admin = 'Bearer local-preview-operator';
const migrations = ['0001_registration', '0002_preview', '0003_sync_guard', '0004_email_replacement'];

function harness() {
  const sql = new DatabaseSync(':memory:');
  for (const migration of migrations) {
    sql.exec(readFileSync('./src/worker/migrations/' + migration + '.sql', 'utf8'));
  }
  const DB = {
    prepare(query) {
      const prepared = sql.prepare(query);
      function bind(...values) {
        return {
          async first(column) {
            const row = prepared.get(...values);
            return (column ? row?.[column] : row) ?? null;
          },
          async all() { return { results: prepared.all(...values) }; },
          async run() { return { meta: { changes: prepared.run(...values).changes } }; },
        };
      }
      return { ...bind(), bind };
    },
    async batch(commands) {
      sql.exec('BEGIN');
      try {
        const result = [];
        for (const command of commands) result.push(await command.run());
        sql.exec('COMMIT');
        return result;
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
  };
  async function call(path, body, headers = {}) {
    const waiting = [];
    const request = new Request(address + path, {
      method: body ? 'POST' : 'GET',
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = await worker.fetch(request, { DB, MODE: 'preview' }, { waitUntil: task => waiting.push(task) });
    await Promise.all(waiting);
    return { status: result.status, data: await result.json(),
      cookie: result.headers.get('Set-Cookie')?.split(';')[0] };
  }
  async function verify(scope, challenge, email) {
    const { data } = await call('/api/preview/mail', { email });
    assert.ok(data.message?.code);
    return call(registration + 'verify', { scope, challenge, code: data.message.code });
  }
  return { call, verify, sql, DB };
}

test('Captain lookup remains private until one-time email verification and preserves the first time on correction', async () => {
  const { call, verify, sql } = harness();
  assert.equal((await call(registration + 'current')).status, 401);
  const attempt = name => call(registration + 'lookup', { name, studentId: '0001001' });
  const absent = await attempt('Missing');
  const match = await attempt('测试队长');
  assert.deepEqual(Object.keys(match.data), ['ok', 'challenge', 'message']);
  assert.equal(absent.data.message, match.data.message);
  const auth = await verify('lookup', match.data.challenge, 'captain@example.test');
  assert.equal(auth.status, 200);
  assert.equal((await verify('lookup', match.data.challenge, 'captain@example.test')).status, 400);
  const headers = { Cookie: auth.cookie };
  const original = (await call(registration + 'current', undefined, headers)).data;
  assert.equal(original.status, statuses[0]);
  assert.equal(original.submittedAt, '2026-11-28T08:15:00.000Z');
  const patch = { requestId: crypto.randomUUID(), registrationKey: original.registrationKey,
    revision: original.revision, fields: { [field.wechat]: 'corrected-contact' } };
  assert.equal((await call(registration + 'correct',
    { ...patch, fields: { [people[0].student]: '0009999' } }, headers)).status, 400);
  const result = await call(registration + 'correct', patch, headers);
  assert.equal(result.status, 200);
  assert.equal(result.data.submittedAt, original.submittedAt);
  assert.equal(result.data.fields[field.wechat], 'corrected-contact');
  assert.equal((await call(registration + 'correct', patch, headers)).status, 200);
  assert.equal(sql.prepare("SELECT COUNT(*) AS count FROM audit WHERE action = 'correct'").get().count, 1);

  assert.equal((await call('/api/preview/review', {
    recordId: 'sample-pending', status: statuses[1],
  }, { Authorization: admin })).status, 200);
  const reviewed = (await call(registration + 'current', undefined, headers)).data;
  assert.equal(reviewed.status, statuses[1]);
  assert.equal(reviewed.editable, false);
  assert.equal((await call(registration + 'correct',
    { ...patch, requestId: crypto.randomUUID(), revision: reviewed.revision }, headers)).status, 409);
});

test('An organizer can invite a legacy captain to bind an email without rewriting the source record', async () => {
  const { call, verify, sql } = harness();
  const identity = { name: '历史队长', studentId: '0001002' };
  const email = 'history@example.test';
  const body = { recordId: 'sample-legacy', email, reason: 'Verified using the original contact' };
  const unbound = await call(registration + 'lookup', identity);
  assert.equal(unbound.status, 200);
  assert.equal((await call('/api/preview/mail', { email })).data.message, null);
  assert.equal((await call(registration + 'admin/bind', body)).status, 403);
  assert.equal((await call(registration + 'admin/bind', body, { Authorization: admin })).status, 200);
  const invited = await call(registration + 'lookup', identity);
  const auth = await verify('lookup', invited.data.challenge, email);
  assert.equal(auth.status, 200);
  const history = (await call(registration + 'current', undefined, { Cookie: auth.cookie })).data;
  assert.equal(history.status, statuses[1]);
  assert.equal(history.submittedAt, '2026-11-26T08:30:00.000Z');
  assert.equal(sql.prepare("SELECT COUNT(*) AS count FROM audit WHERE action LIKE 'bind_%'").get().count, 2);
  assert.equal(sql.prepare("SELECT created_at FROM preview_records WHERE id = 'sample-legacy'").get().created_at,
    history.submittedAt);
  const replacement = 'replacement@example.test';
  assert.equal((await call(registration + 'admin/bind', { ...body, email: replacement, replace: true }, { Authorization: admin })).status, 200);
  assert.equal((await call(registration + 'current', undefined, { Cookie: auth.cookie })).status, 200);
  const next = await call(registration + 'lookup', identity);
  const replaced = await verify('lookup', next.data.challenge, replacement);
  assert.equal(replaced.status, 200);
  assert.equal((await call(registration + 'current', undefined, { Cookie: auth.cookie })).status, 401);
  assert.equal((await call(registration + 'current', undefined, { Cookie: replaced.cookie })).status, 200);
});

test('New signup requires a verified email, preserves idempotency and rejects a student already on another team', async () => {
  const { call, verify, sql } = harness();
  const email = 'new@example.test';
  const payload = { requestId: crypto.randomUUID(), fields: sampleFields('New captain', '0002001'),
    email, teamSize: 1, website: '', consent: true };
  assert.equal((await call('/api/hackathon-registration', payload)).status, 401);
  const code = (await call(registration + 'code', { email })).data;
  const auth = await verify('signup', code.challenge, email);
  assert.equal(auth.status, 200);
  const headers = { Cookie: auth.cookie };
  assert.equal((await call('/api/hackathon-registration', { ...payload, email: 'wrong@example.test' }, headers)).status, 401);
  assert.equal((await call('/api/hackathon-registration', {
    ...payload, fields: { ...payload.fields, [field.track]: '影视创作' },
  }, headers)).status, 400);
  const submitted = await call('/api/hackathon-registration', payload, headers);
  assert.equal(submitted.status, 200);
  assert.equal((await call('/api/hackathon-registration', payload, headers)).data.receipt, submitted.data.receipt);
  assert.equal((await call('/api/hackathon-registration', {
    ...payload, requestId: crypto.randomUUID(), fields: { ...payload.fields, [people[0].student]: '０００２００１' },
  }, headers)).status, 409);
  assert.equal((await call(registration + 'progress')).data.count, 4);
  assert.equal(sql.prepare('SELECT COUNT(*) AS count FROM preview_records').get().count, 4);
});

test('Progress keeps its last full snapshot on failure; 300 is a display target', async () => {
  const { DB, sql } = harness();
  const env = { db: DB, secret: 'unit-test-key' };
  const created = '2026-11-25T00:00:00.000Z';
  const rows = Array.from({ length: 301 }, (_, i) => ({
    id: 'record-' + i, created, fields: { ...sampleFields('Captain ' + i, 's-' + i), [field.status]: statuses[i % 3] },
  }));
  rows.push({ ...rows[0], id: 'old-duplicate' });
  assert.equal((await progress(env)).count, null);
  await runSync(DB, env.secret, { list: async () => rows });
  assert.equal((await progress(env)).count, 301);
  assert.equal(sql.prepare('SELECT COUNT(*) AS count FROM registrations').get().count, 302);
  await assert.rejects(runSync(DB, env.secret, { list: async () => { throw new Error('Source down'); } }));
  assert.equal((await progress(env)).count, 301);
  assert.equal((await progress(env)).stale, true);
  await runSync(DB, env.secret, { list: async () => rows });
  env.provider = {
    async create(fields, token) { return { id: 'new-' + token, created, token, fields: { ...fields, [field.status]: statuses[0] } }; },
  };
  const email = 'signup@example.test';
  const data = { requestId: crypto.randomUUID(), fields: sampleFields('New', 'private-id'),
    email, teamSize: 1, website: '', consent: true };
  assert.ok((await register(env, data, email)).receipt);
  assert.equal((await progress(env)).count, 302);
});

test('An ambiguous provider response reserves all identities and retries with the same token', async () => {
  const { DB, sql } = harness();
  let calls = 0;
  let delivered;
  const env = { db: DB, secret: 'unit-test-key', provider: {
    async create(fields, token) {
      calls++;
      if (calls === 1) {
        delivered = { id: 'created-once', token, fields: { ...fields, [field.status]: statuses[0] } };
        throw new Error('Timeout after provider accepted request');
      }
      assert.equal(token, delivered.token);
      return delivered;
    },
  } };
  await runSync(DB, env.secret, { list: async () => [] });
  const email = 'signup@example.test';
  const data = { requestId: crypto.randomUUID(), fields: sampleFields('Retry', 'reserved-id'),
    email, teamSize: 1, website: '', consent: true };
  await assert.rejects(register(env, data, email), error => error.status === 503);
  assert.equal((await progress(env)).count, 0);
  await assert.rejects(register(env, { ...data, requestId: crypto.randomUUID() }, email), error => error.status === 409);
  assert.ok((await register(env, data, email)).receipt);
  assert.equal(calls, 2);
  assert.equal((await progress(env)).count, 1);
  assert.equal(sql.prepare('SELECT COUNT(*) AS count FROM claims').get().count, 0);
});
