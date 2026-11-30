(() => {
  'use strict';

  /* ------------------------------------------------------------------
     ISSUE 02：移动端无法扫描自身屏幕上的二维码 → 提供两条替代路径
       1) 复制群号（主路径，兼容所有设备）
       2) 一键加群 mqqapi://（已安装 QQ 的设备直接唤起加群页）
     复制失败时保留手动输入群号的降级路径（群号本身在页面上可见）。
     ------------------------------------------------------------------ */

  const copyText = async value => {
    if (navigator.clipboard?.writeText) {
      try { await navigator.clipboard.writeText(value); return true; } catch { /* 继续走降级路径 */ }
    }
    try {
      const area = document.createElement('textarea');
      area.value = value;
      area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0';
      document.body.appendChild(area);
      area.select();
      area.setSelectionRange(0, value.length);
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch { return false; }
  };

  const status = document.querySelector('#copy-status');

  document.querySelectorAll('[data-copy]').forEach(button => {
    button.addEventListener('click', async () => {
      const value = (button.dataset.copy || '').trim();
      if (!value) return;
      const original = button.dataset.copyLabel || button.textContent;
      const ok = await copyText(value);
      button.textContent = ok ? '已复制' : '复制失败';
      button.classList.toggle('is-copied', ok);
      if (status) status.textContent = ok
        ? `QQ 群号 ${value} 已复制，可粘贴到 QQ 中搜索群名加入`
        : `自动复制失败，请手动记录群号 ${value}`;
      clearTimeout(button.dataset.resetTimer);
      button.dataset.resetTimer = String(setTimeout(() => {
        button.textContent = original;
        button.classList.remove('is-copied');
      }, 2000));
    });
  });
})();
