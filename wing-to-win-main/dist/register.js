(() => {
  /* 团队报名：静态站点版本。表单结构、校验、防重复与提交凭据流程与官方报名页一致；
     由于本部署为纯静态站点，报名记录暂存于本机浏览器，正式提交需接入主办方报名接口。 */
  const form = document.querySelector('#team-registration');
  if (!form) return;
  const status = document.querySelector('#submit-status');
  const submit = document.querySelector('#submit-registration');
  const coursework = document.querySelector('#coursework');
  const courseLink = form.elements.namedItem('公益课程团队作品链接');
  const STORE_KEY = 'w2w.hackathon.registrations';
  submit.disabled = false;
  let requestId = crypto.randomUUID(), busy = false, successful = false, attemptedPayload = null;

  function readStore() { try { return JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); } catch { return []; } }
  function toggleCourse() {
    const yes = form.elements.namedItem('参与过公益课程').value === '参与过';
    coursework.hidden = !yes; courseLink.required = yes; courseLink.disabled = !yes;
  }
  form.addEventListener('change', toggleCourse); toggleCourse();

  /* 自定义赛道下拉：点击触发器展开，选中某项高亮泛光并回填 */
  const track = document.querySelector('#f-track');
  if (track) {
    const trigger = track.querySelector('.cs-trigger');
    const valueEl = track.querySelector('.cs-value');
    const menu = track.querySelector('.cs-menu');
    const options = [...track.querySelectorAll('.cs-option')];
    const hidden = track.querySelector('input[name="参赛赛道"]');
    const setOpen = open => {
      track.classList.toggle('is-open', open);
      trigger.setAttribute('aria-expanded', String(open));
    };
    trigger.addEventListener('click', event => {
      event.stopPropagation();
      setOpen(!track.classList.contains('is-open'));
    });
    const choose = option => {
      options.forEach(o => { o.classList.toggle('is-selected', o === option); o.setAttribute('aria-selected', String(o === option)); });
      valueEl.textContent = option.dataset.value;
      valueEl.classList.remove('is-placeholder');
      hidden.value = option.dataset.value;
      track.dataset.value = option.dataset.value;
      setOpen(false);
      form.dispatchEvent(new Event('change', { bubbles: true }));
    };
    options.forEach(option => option.addEventListener('click', event => { event.stopPropagation(); choose(option); }));
    document.addEventListener('click', event => { if (!track.contains(event.target)) setOpen(false); });
    document.addEventListener('keydown', event => {
      if (!track.classList.contains('is-open')) return;
      if (event.key === 'Escape') { setOpen(false); trigger.focus(); }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const current = options.findIndex(o => o.classList.contains('is-selected'));
        const next = event.key === 'ArrowDown' ? (current + 1) % options.length : (current - 1 + options.length) % options.length;
        options[next].focus();
      }
    });
    options.forEach(option => option.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(option); }
    }));
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || successful || !form.reportValidity()) return;
    /* 赛道为自定义下拉，需手动校验必选 */
    const trackInput = form.elements.namedItem('参赛赛道');
    if (!trackInput?.value) {
      const trackBox = document.querySelector('#f-track');
      trackBox?.classList.add('is-invalid');
      trackBox?.querySelector('.cs-trigger')?.focus();
      status.textContent = '请先选择参赛赛道。';
      status.focus();
      document.querySelector('#f-track')?.classList.add('is-open');
      document.querySelector('#f-track .cs-trigger')?.setAttribute('aria-expanded', 'true');
      return;
    }
    document.querySelector('#f-track')?.classList.remove('is-invalid');
    const values = new FormData(form);
    const fields = {};
    for (const [key, value] of values) if (!['consent', 'website'].includes(key)) fields[key] = value;
    const payload = JSON.stringify(fields);
    if (attemptedPayload && attemptedPayload !== payload) {
      status.textContent = '上次提交结果尚未确认。请恢复上次内容重试，或联系主办方核对，避免重复报名。';
      status.focus(); return;
    }
    const records = readStore();
    const dupe = records.find(item => item.fields && item.fields['队长微信号'] === fields['队长微信号']);
    if (dupe) {
      status.textContent = '该队长微信号已提交过报名，请勿重复提交。如需修改请联系主办方。';
      status.focus(); return;
    }
    busy = true; submit.disabled = true; submit.textContent = '正在提交…';
    status.textContent = '正在保存报名信息，请勿关闭页面。';
    attemptedPayload = payload;
    try {
      await new Promise(resolve => setTimeout(resolve, 620));
      const receipt = 'W2W-' + Date.now().toString(36).toUpperCase() + '-' + requestId.slice(0, 6).toUpperCase();
      records.push({ requestId, fields, receipt, submittedAt: new Date().toISOString() });
      try { localStorage.setItem(STORE_KEY, JSON.stringify(records)); } catch { /* 隐私模式忽略 */ }
      successful = true; form.hidden = true;
      const success = document.querySelector('#registration-success');
      success.hidden = false;
      document.querySelector('#receipt').textContent = receipt;
      success.focus();
    } catch (error) {
      status.textContent = error.message || '提交失败，请保留本页重试。';
      status.focus(); submit.disabled = false; submit.textContent = '重试提交';
    } finally { busy = false; }
  });
  window.addEventListener('beforeunload', event => { if (busy) { event.preventDefault(); event.returnValue = ''; } });
})();
