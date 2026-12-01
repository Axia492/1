import { field, formFields, now, sourceText, statuses } from './domain.mjs';

const feishuBase = 'https://open.feishu.cn/open-apis/';
async function request(url, method, body, token = '') {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(url, {
    method, headers, redirect: 'error',
    body: body == null ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  const result = await response.json();
  if (!response.ok || (typeof result.code === 'number' && result.code !== 0)) {
    const error = new Error('Upstream request failed');
    error.code = Number(result.code) || response.status;
    throw error;
  }
  return result;
}

export function createProvider(env, db, preview) {
  if (preview) return {
    async list() {
      const { results } = await db.prepare('SELECT * FROM preview_records ORDER BY id').all();
      return results.map(row => ({ id: row.id, token: row.client_token, fields: JSON.parse(row.fields), created: row.created_at }));
    },
    async get(id) {
      const row = await db.prepare('SELECT * FROM preview_records WHERE id = ?').bind(id).first();
      if (!row) throw new Error('Preview record missing');
      return { id, token: row.client_token, fields: JSON.parse(row.fields), created: row.created_at };
    },
    async create(fields, token) {
      await db.prepare('INSERT OR IGNORE INTO preview_records VALUES (?, ?, ?, ?)').bind(
        'preview-' + token, token, JSON.stringify({ ...fields, [field.status]: statuses[0] }), now()).run();
      return this.get('preview-' + token);
    },
    async update(id, fields) {
      const row = await this.get(id);
      const updated = { ...row.fields, ...fields };
      await db.prepare('UPDATE preview_records SET fields = ? WHERE id = ?').bind(JSON.stringify(updated), id).run();
      return { ...row, fields: updated };
    },
    async send(email, code) {
      if (!email.endsWith('@example.test')) throw new Error('Preview email domain required');
      await db.prepare('INSERT INTO preview_mail(email, code, sent_at) VALUES (?, ?, ?)').bind(email, code, now()).run();
    },
  };

  const base = feishuBase + 'bitable/v1/apps/' + encodeURIComponent(env.FEISHU_BASE_ID) +
    '/tables/' + encodeURIComponent(env.FEISHU_TABLE_ID) + '/records';
  let tokenPromise;
  async function call(url, method, body) {
    tokenPromise ??= request(feishuBase + 'auth/v3/tenant_access_token/internal', 'POST', {
      app_id: env.FEISHU_APP_ID, app_secret: env.FEISHU_APP_SECRET,
    }).then(result => result.tenant_access_token);
    const token = await tokenPromise;
    if (!token) throw new Error('Feishu token missing');
    return request(url, method, body, token);
  }
  const fieldNames = [...formFields, field.status, env.FEISHU_REQUEST_FIELD];
  function record(item) {
    if (!item?.record_id || !item.fields) throw new Error('Invalid Feishu record');
    const submitted = item.created_time ?? sourceText(item.fields[env.FEISHU_CREATED_FIELD]);
    const date = new Date(Number(submitted));
    const created = submitted && Number(submitted) > 0 && Number.isFinite(date.getTime()) ? date.toISOString() : null;
    const token = sourceText(item.fields[env.FEISHU_REQUEST_FIELD]);
    return { id: item.record_id, token, fields: item.fields, created };
  }
  async function search(filter) {
    const all = [];
    const pages = new Set();
    let pageToken;
    do {
      const params = new URLSearchParams({ page_size: '100' });
      if (pageToken) params.set('page_token', pageToken);
      const { data } = await call(base + '/search?' + params, 'POST', {
        field_names: env.FEISHU_CREATED_FIELD ? [...fieldNames, env.FEISHU_CREATED_FIELD] : fieldNames,
        automatic_fields: true, ...(filter ? { filter } : {}),
      });
      if (!Array.isArray(data?.items) && data?.total !== 0) throw new Error('Invalid Feishu page');
      all.push(...(data.items ?? []).map(record));
      pageToken = data.has_more ? data.page_token : undefined;
      if (data.has_more && (!pageToken || pages.has(pageToken))) throw new Error('Invalid Feishu pagination');
      pages.add(pageToken);
    } while (pageToken);
    return all;
  }
  return {
    list: () => search(),
    async get(id) {
      const { data } = await call(base + '/' + encodeURIComponent(id) + '?display_formula_ref=false', 'GET');
      return record(data.record);
    },
    async create(fields, token) {
      try {
        const { data } = await call(base + '?client_token=' + token, 'POST', {
          fields: { ...fields, [field.status]: statuses[0], [env.FEISHU_REQUEST_FIELD]: token },
        });
        return record(data.record);
      } catch (error) {
        const found = await search({ conjunction: 'and', conditions: [{
          field_name: env.FEISHU_REQUEST_FIELD, operator: 'is', value: [token],
        }] });
        if (found.length === 1 && found[0].token === token) return found[0];
        throw error;
      }
    },
    async update(id, fields) {
      const { data } = await call(base + '/' + encodeURIComponent(id), 'PUT', { fields });
      return record(data.record);
    },
    async send(email, code) {
      await request('https://api.resend.com/emails', 'POST', {
        from: env.EMAIL_FROM, to: [email],
        subject: '翼展未来报名验证码',
        text: '您的验证码是 ' + code + '，10 分钟内有效。请勿向他人透露。',
      }, env.RESEND_API_KEY);
    },
  };
}
