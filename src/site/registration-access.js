(() => {
  'use strict';
  const element = id => document.getElementById(id);
  const signupEmail = element('signup-email');
  const signupSend = element('signup-send');
  const signupCode = element('signup-code');
  const signupVerify = element('signup-verify');
  const signupFeedback = element('signup-feedback');
  const lookupForm = element('lookup-form');
  const lookupCode = element('lookup-code');
  const lookupConfirm = element('lookup-confirm');
  const lookupFeedback = element('lookup-feedback');
  const lookupResult = element('lookup-result');
  const correctForm = element('correct-form');
  const correctFeedback = element('correct-feedback');
  let signupChallenge;
  let verifiedEmail;
  let lookupChallenge;
  let registration;
  let correctionAttempt;
  const time = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23', timeZone: 'Asia/Shanghai',
  });
  const formatTime = value => value ? time.format(new Date(value)) : '暂无记录';
  const keys = ['队长手机号', '队长微信', '团队介绍与分工', '队长作品链接', '队员1作品链接', '队员2作品链接', '公益课程团队作品链接'];

  async function call(path, body) {
    const response = await fetch('/api/registration/' + path, {
      method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined, cache: 'no-store', signal: AbortSignal.timeout(40000),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.ok) {
      const error = new Error(data?.error || '服务暂时不可用，请稍后重试。');
      error.status = response.status;
      throw error;
    }
    return data;
  }

  async function action(button, feedback, operation) {
    if (button.disabled) return;
    button.disabled = true;
    feedback.textContent = '正在处理…';
    try {
      await operation();
    } catch (error) {
      feedback.textContent = error.name === 'TimeoutError' ? '请求超时，请稍后重试。' : error.message;
    } finally {
      button.disabled = false;
    }
  }

  const currentEmail = () => signupEmail.value.trim().toLowerCase();
  const signupControl = element('signup-code-row');
  signupSend.addEventListener('click', () => {
    if (!signupEmail.reportValidity()) return;
    const email = currentEmail();
    action(signupSend, signupFeedback, async () => {
      const result = await call('code', { email });
      if (currentEmail() !== email) { signupFeedback.textContent = '邮箱已修改，请重新发送验证码。'; return; }
      signupChallenge = { id: result.challenge, email };
      signupCode.value = '';
      signupControl.hidden = false;
      signupFeedback.textContent = result.message;
      signupCode.focus();
    });
  });
  signupEmail.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); signupSend.click(); }
  });
  signupVerify.addEventListener('click', () => {
    if (!signupChallenge || !signupCode.reportValidity() || !signupCode.value) return;
    const challenge = signupChallenge;
    action(signupVerify, signupFeedback, async () => {
      await call('verify', { challenge: challenge.id, code: signupCode.value, scope: 'signup' });
      if (signupChallenge !== challenge) { signupFeedback.textContent = '邮箱已修改，请重新验证。'; return; }
      verifiedEmail = challenge.email;
      signupControl.hidden = true;
      signupCode.value = '';
      signupFeedback.textContent = '队长邮箱已验证。';
    });
  });
  signupEmail.addEventListener('input', () => {
    signupChallenge = undefined;
    verifiedEmail = undefined;
    signupControl.hidden = true;
    signupFeedback.textContent = '';
  });
  signupCode.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); signupVerify.click(); }
  });

  window.addEventListener('wing:signup-expired', () => {
    verifiedEmail = undefined;
    signupFeedback.textContent = '请重新发送验证码并验证邮箱。';
  });

  window.addEventListener('wing:signup-check', event => {
    if (verifiedEmail !== currentEmail()) {
      event.preventDefault();
      signupFeedback.textContent = '请完成队长邮箱验证后再提交。';
      signupEmail.focus();
    }
  });

  function show(result) {
    registration = result;
    correctionAttempt = undefined;
    const { fields } = result;
    element('lookup-team').textContent = fields['队名'] || '报名详情';
    const status = element('lookup-review-state');
    status.textContent = result.status || '状态待同步';
    status.dataset.review = result.status || '';
    element('lookup-track').textContent = fields['参赛赛道'] || '暂无记录';
    element('lookup-members').textContent = ['队长姓名', '队员1姓名', '队员2姓名'].map(key => fields[key]).filter(Boolean).join('、') || '暂无记录';
    element('lookup-submitted').textContent = formatTime(result.submittedAt);
    element('lookup-sync').textContent = formatTime(result.syncedAt) + (result.stale ? '（上次同步）' : '');
    element('correct-note').textContent = result.editable
      ? '待审核期间可补正联系方式、团队分工和作品链接。修改赛道、成员或学号请联系主办方。'
      : '如需补正资料，请联系主办方。';
    element('correct-fields').replaceChildren();
    correctForm.hidden = !result.editable;
    correctFeedback.textContent = '';
    if (result.editable) {
      for (const key of keys.filter(key => key in fields)) {
        const long = key !== '队长手机号' && key !== '队长微信';
        const label = document.createElement('label');
        label.className = 'field';
        label.textContent = key;
        const input = document.createElement(long ? 'textarea' : 'input');
        input.name = key;
        input.value = fields[key];
        input.maxLength = key === '团队介绍与分工' ? 3000 : long ? 2000 : 100;
        input.required = !['队员1作品链接', '队员2作品链接'].includes(key);
        if (long) input.rows = 2;
        if (key === '队长手机号') input.type = 'tel';
        label.append(input);
        element('correct-fields').append(label);
      }
    }
    lookupResult.hidden = false;
  }

  lookupForm.addEventListener('input', () => {
    lookupChallenge = undefined;
    lookupConfirm.hidden = true;
    lookupResult.hidden = true;
    lookupFeedback.textContent = '';
  });
  lookupForm.addEventListener('submit', event => {
    event.preventDefault();
    const names = new FormData(lookupForm);
    const identity = { name: names.get('name'), studentId: names.get('studentId') };
    const button = element('lookup-send');
    action(button, lookupFeedback, async () => {
      const result = await call('lookup', identity);
      const current = new FormData(lookupForm);
      if (current.get('name') !== identity.name || current.get('studentId') !== identity.studentId) {
        lookupFeedback.textContent = '查询信息已修改，请重新查询。';
        return;
      }
      lookupChallenge = result.challenge;
      lookupResult.hidden = true;
      lookupConfirm.hidden = false;
      lookupCode.value = '';
      lookupFeedback.textContent = result.message;
      lookupCode.focus();
    });
  });

  lookupConfirm.addEventListener('submit', event => {
    event.preventDefault();
    if (!lookupChallenge) return;
    const challenge = lookupChallenge;
    action(element('lookup-verify'), lookupFeedback, async () => {
      await call('verify', { challenge, code: lookupCode.value, scope: 'lookup' });
      const result = await call('current');
      if (lookupChallenge !== challenge) return;
      show(result);
      lookupConfirm.hidden = true;
      lookupCode.value = '';
      lookupFeedback.textContent = '邮箱验证成功。';
      lookupResult.focus();
    });
  });

  correctForm.addEventListener('submit', event => {
    event.preventDefault();
    if (!registration?.editable) return;
    const fields = Object.fromEntries([...new FormData(correctForm)]
      .filter(([key, value]) => value.trim() !== (registration.fields[key] ?? '').trim()));
    const serialized = JSON.stringify(fields);
    if (correctionAttempt && correctionAttempt.serialized !== serialized) {
      correctFeedback.textContent = '上次补正结果暂未确认，请恢复上次内容重试。';
      return;
    }
    if (!Object.keys(fields).length) { correctFeedback.textContent = '资料暂无修改。'; return; }
    const body = correctionAttempt?.body ?? {
      requestId: crypto.randomUUID(), registrationKey: registration.registrationKey, revision: registration.revision, fields,
    };
    correctionAttempt = { serialized, body };
    action(element('correct-save'), correctFeedback, async () => {
      try {
        show(await call('correct', body));
        correctFeedback.textContent = '补正已保存，首次报名时间不变。';
      } catch (error) {
        if (error.status >= 400 && error.status < 500) correctionAttempt = undefined;
        throw error;
      }
    });
  });

  if (['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)) {
    for (const node of document.querySelectorAll('[data-preview-only]')) node.hidden = false;
  }
})();
