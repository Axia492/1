import { cleanup, inviteLegacy, requestCode, requestLookup, session, verifyCode } from './auth.mjs';
import { ApiError, equal, field, formFields, hash, isLoopback, isRecord, previewKey } from './domain.mjs';
import { createProvider } from './providers.mjs';
import { initPreview, mailbox, review } from './preview.mjs';
import { previewMailPage } from './preview-mail.mjs';
import { byRecord } from './store.mjs';
import { correct, lookupResult, progress, reconcile, register } from './workflow.mjs';

function json(body, status = 200, cookie) {
  return Response.json(body, { status, headers: {
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    ...(cookie ? { 'Set-Cookie': cookie } : {}),
  } });
}

function environment(env, preview) {
  if (!preview) {
    const keys = ['FEISHU_BASE_ID', 'FEISHU_TABLE_ID', 'FEISHU_APP_ID', 'FEISHU_APP_SECRET',
      'FEISHU_REQUEST_FIELD', 'RESEND_API_KEY', 'EMAIL_FROM'];
    if (env.MODE !== 'live' || typeof env.REGISTRATION_SECRET !== 'string' ||
        env.REGISTRATION_SECRET.length < 32 || keys.some(key => !env[key]) ||
        [...formFields, field.status, env.FEISHU_CREATED_FIELD].includes(env.FEISHU_REQUEST_FIELD)) {
      throw new ApiError(503, '报名服务暂未配置，请稍后重试。');
    }
  }
  return { db: env.DB, secret: preview ? previewKey : env.REGISTRATION_SECRET, preview,
    provider: createProvider(env, env.DB, preview),
    writesEnabled: preview || env.REGISTRATION_WRITES === 'enabled',
    adminToken: preview ? 'local-preview-operator' : env.ADMIN_TOKEN };
}

async function input(request, url) {
  if (request.headers.get('Origin') && request.headers.get('Origin') !== url.origin ||
      request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    throw new ApiError(403, '请从报名页面操作。');
  }
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, '请从报名表单提交。');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, '请求内容无效。');
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 32768) {
        await reader.cancel();
        throw new ApiError(413, '表单内容太长。');
      }
      text += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(text + decoder.decode());
    if (!isRecord(body)) throw new Error('Expected an object');
    return body;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, '请求内容无效。');
  }
}

async function organizer(env, request) {
  const received = request.headers.get('Authorization') ?? '';
  if (!env.adminToken || !equal(await hash(received), await hash('Bearer ' + env.adminToken))) {
    throw new ApiError(403, '此操作需要主办方权限。');
  }
}

async function api(env, request, url, ctx) {
  if (env.preview) await initPreview(env);
  if (request.method === 'GET') {
    if (env.preview && url.pathname === '/api/preview/mail') return previewMailPage();
    if (url.pathname === '/api/registration/progress') return json(await progress(env));
    if (url.pathname === '/api/registration/current') return json(await lookupResult(env, await session(env, request, 'lookup')));
  }
  if (request.method !== 'POST') return json({ ok: false, error: '找不到该接口。' }, 404);
  const body = await input(request, url);
  if (!env.writesEnabled && ['/api/hackathon-registration', '/api/registration/code', '/api/registration/correct',
    '/api/registration/admin/bind', '/api/registration/admin/correct'].includes(url.pathname)) {
    throw new ApiError(503, '报名服务暂未开放，请稍后再试。');
  }
  switch (url.pathname) {
    case '/api/registration/code':
      return json(await requestCode(env, request, body, ctx));
    case '/api/registration/lookup':
      return json(await requestLookup(env, request, body, ctx));
    case '/api/registration/verify': {
      const result = await verifyCode(env, request, body);
      return json({ ok: true }, 200, result.cookie);
    }
    case '/api/hackathon-registration': {
      const auth = await session(env, request, 'signup');
      return json(await register(env, body, auth.email));
    }
    case '/api/registration/correct': {
      const auth = await session(env, request, 'lookup');
      return json(await correct(env, await byRecordForSession(env, auth), body, false, auth.email));
    }
    case '/api/registration/admin/bind':
    case '/api/registration/admin/current':
    case '/api/registration/admin/correct': {
      await organizer(env, request);
      if (typeof body.recordId !== 'string') throw new ApiError(400, '请提供飞书记录编号。');
      const row = await byRecord(env.db, body.recordId);
      if (!row) throw new ApiError(404, '找不到报名记录。');
      if (url.pathname.endsWith('/bind')) return json(await inviteLegacy(env, row, body));
      if (url.pathname.endsWith('/current')) return json(await lookupResult(env, { registration_id: row.id, email: row.owner_email }));
      return json(await correct(env, row, body, true));
    }
    case '/api/preview/mail':
      if (env.preview) return json(await mailbox(env, body));
      break;
    case '/api/preview/review':
      if (env.preview) {
        await organizer(env, request);
        return json(await review(env, body));
      }
      break;
  }
  return json({ ok: false, error: '找不到该接口。' }, 404);
}

async function byRecordForSession(env, auth) {
  const row = await env.db.prepare('SELECT * FROM registrations WHERE id = ? AND owner_email = ?')
    .bind(auth.registration_id, auth.email).first();
  if (!row) throw new ApiError(401, '请重新查询并验证报名信息。');
  return row;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const preview = env.MODE === 'preview' && isLoopback(url.hostname);
    if (env.MODE === 'preview' && !preview) return new Response(null, { status: 404 });
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }
    if (url.pathname.startsWith('/api/preview/') && !preview) return new Response(null, { status: 404 });
    try {
      return await api(environment(env, preview), request, url, ctx);
    } catch (error) {
      if (error instanceof ApiError) return json({ ok: false, error: error.message }, error.status);
      console.error('Registration handler failed');
      return json({ ok: false, error: '服务暂时不可用，请稍后重试。' }, 503);
    }
  },
  scheduled(controller, env, ctx) {
    const runtime = environment(env, env.MODE === 'preview');
    ctx.waitUntil((async () => {
      await reconcile(runtime);
      await cleanup(runtime.db, runtime.preview);
    })());
  },
};
