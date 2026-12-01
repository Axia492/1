const page = [
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
  '<title>测试邮箱 · 翼展未来</title><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/register.css">',
  '<main class="wrap register-main"><section class="form-section"><h1>测试邮箱</h1><p>验证码只在本机预览中生成。请输入 @example.test 邮箱查看最近一封。</p>',
  '<form id="mail-form" method="post"><div class="verification-row"><label class="field">测试邮箱<input name="email" type="email" value="captain@example.test" required></label>',
  '<button type="submit" class="form-submit">查看验证码</button></div></form><p id="mail-result" role="status"></p>',
  '<a class="text-link" href="/register.html#registration-lookup">返回报名页 ↗</a></section></main>',
  '<script>',
  'const form = document.getElementById("mail-form");',
  'const result = document.getElementById("mail-result");',
  'form.addEventListener("submit", async event => {',
  '  event.preventDefault();',
  '  result.textContent = "正在读取…";',
  '  try {',
  '    const response = await fetch("/api/preview/mail", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:new FormData(form).get("email")})});',
  '    const data = await response.json();',
  '    const time = new Intl.DateTimeFormat("zh-CN", {hour:"2-digit",minute:"2-digit",second:"2-digit",timeZone:"Asia/Shanghai"});',
  '    result.textContent = data.error || (data.message ? "验证码 " + data.message.code + " · " + time.format(new Date(data.message.sentAt)) : "当前没有验证码，请先在报名页请求发送。");',
  '  } catch { result.textContent = "暂时无法读取，请重试。"; }',
  '});',
  '</script></html>',
].join('\n');

export function previewMailPage() {
  return new Response(page, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
