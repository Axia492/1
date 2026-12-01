(() => {
  'use strict';
  const form = document.querySelector('#team-registration');
  const status = document.querySelector('#submit-status');
  const submit = document.querySelector('#submit-registration');
  const coursework = document.querySelector('#coursework');
  const courseLink = form.elements.namedItem('公益课程团队作品链接');
  const track = form.elements.namedItem('参赛赛道');
  const teamSize = form.elements.namedItem('teamSize');
  const memberCards = [...form.querySelectorAll('[data-member]')];
  const fieldsByMember = memberCards.map(card =>
    [...card.querySelectorAll('input, textarea')].map(input => ({ input, required: input.required }))
  );
  const picker = document.querySelector('#f-track');
  const trigger = picker.querySelector('.cs-trigger');
  const displayedValue = trigger.querySelector('.cs-value');
  const options = [...picker.querySelectorAll('.cs-option')];
  const sizes = new Map([['影视创作', [3]], ['品牌设计', [1, 2]]]);
  const requestId = sessionStorage.getItem('wing-registration-request') || crypto.randomUUID();
  let busy = false;
  let successful = false;
  let attemptedPayload = null;

  function showStatus(message) {
    status.textContent = message;
    status.focus();
  }

  function toggleMembers() {
    const count = Number(teamSize.value);
    memberCards.forEach((card, index) => {
      const active = index < count;
      card.hidden = !active;
      for (const { input, required } of fieldsByMember[index]) {
        input.disabled = !active;
        input.required = active && required;
      }
    });
  }

  function updateTeamSizes() {
    const counts = sizes.get(track.value) ?? [];
    teamSize.disabled = counts.length === 0;
    teamSize.replaceChildren(...(counts.length
      ? counts.map(count => new Option(count + ' 人', String(count)))
      : [new Option('请先选择赛道', '')]));
    toggleMembers();
  }

  function setOpen(open) {
    picker.classList.toggle('is-open', open);
    trigger.setAttribute('aria-expanded', String(open));
  }

  trigger.addEventListener('click', () => setOpen(trigger.getAttribute('aria-expanded') !== 'true'));
  picker.addEventListener('keydown', event => {
    const open = trigger.getAttribute('aria-expanded') === 'true';
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      trigger.focus();
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    setOpen(true);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const focused = options.indexOf(document.activeElement);
    const selected = options.findIndex(option => option.getAttribute('aria-selected') === 'true');
    const initial = step === 1 ? 0 : options.length - 1;
    const next = focused === -1 ? (selected === -1 ? initial : selected) : (focused + step + options.length) % options.length;
    options[next].focus();
  });
  document.addEventListener('click', event => {
    if (!picker.contains(event.target)) setOpen(false);
  });
  picker.addEventListener('focusout', event => {
    if (!picker.contains(event.relatedTarget)) setOpen(false);
  });
  options.forEach(option => option.addEventListener('click', () => {
    const value = option.dataset.value;
    options.forEach(item => {
      item.classList.toggle('is-selected', item === option);
      item.setAttribute('aria-selected', String(item === option));
    });
    displayedValue.textContent = value;
    displayedValue.classList.remove('is-placeholder');
    trigger.removeAttribute('aria-invalid');
    picker.classList.remove('is-invalid');
    if (track.value !== value) {
      track.value = value;
      updateTeamSizes();
    }
    setOpen(false);
    trigger.focus();
  }));

  function toggleCourse() {
    const attended = form.elements.namedItem('参与过公益课程').value === '参与过';
    coursework.hidden = !attended;
    courseLink.required = attended;
    courseLink.disabled = !attended;
  }

  teamSize.addEventListener('change', toggleMembers);
  form.addEventListener('change', toggleCourse);
  updateTeamSizes();
  toggleCourse();
  submit.disabled = false;

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || successful || !form.reportValidity()) return;
    if (!sizes.has(track.value)) {
      status.textContent = '请先选择参赛赛道。';
      trigger.setAttribute('aria-invalid', 'true');
      picker.classList.add('is-invalid');
      setOpen(true);
      trigger.focus();
      return;
    }

    if (!window.dispatchEvent(new Event('wing:signup-check', { cancelable: true }))) return;
    const email = document.querySelector('#signup-email').value.trim().toLowerCase();
    const values = new FormData(form);
    const fields = Object.fromEntries([...values].filter(([key]) => !['consent', 'website', 'teamSize'].includes(key)));
    const selectedSize = Number(teamSize.value);
    const payload = JSON.stringify({ fields, teamSize: selectedSize, email });
    if (attemptedPayload && attemptedPayload !== payload) {
      showStatus('上次提交结果尚未确认。请恢复上次内容重试，或联系主办方核对，避免重复报名。');
      return;
    }

    busy = true;
    submit.disabled = true;
    submit.textContent = '正在提交…';
    status.textContent = '正在保存报名信息，请勿关闭页面。';
    attemptedPayload = payload;
    sessionStorage.setItem('wing-registration-request', requestId);
    try {
      const response = await fetch(form.getAttribute('action'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, fields, teamSize: selectedSize, email, consent: values.has('consent'), website: values.get('website') || '' }),
        signal: AbortSignal.timeout(65000),
      });
      if (response.status === 404 || response.status === 405 || response.status === 501) {
        attemptedPayload = null;
        throw new Error('当前页面尚未接入正式报名服务。请从活动官网提交报名。');
      }
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok || typeof result.receipt !== 'string' || !result.receipt.trim()) {
        if (response.status >= 400 && response.status < 500 && result?.error) attemptedPayload = null;
        if (response.status === 401) window.dispatchEvent(new Event('wing:signup-expired'));
        throw new Error(result?.error || '暂时无法确认提交结果，请保留本页重试。');
      }

      successful = true;
      sessionStorage.removeItem('wing-registration-request');
      form.hidden = true;
      const success = document.querySelector('#registration-success');
      document.querySelector('#receipt').textContent = result.receipt;
      success.hidden = false;
      success.focus();
      window.dispatchEvent(new Event('wing:registration-updated'));
    } catch (error) {
      showStatus(error.name === 'TimeoutError'
        ? '提交结果暂未确认。请保留本页，点击重试；不要重复填写另一份报名。'
        : error.message);
      submit.disabled = false;
      submit.textContent = '重试提交';
    } finally {
      busy = false;
    }
  });

  window.addEventListener('beforeunload', event => {
    if (busy) event.preventDefault();
  });
})();
