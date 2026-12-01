(() => {
  'use strict';
  const widgets = [...document.querySelectorAll('[data-registration-progress]')];
  if (!widgets.length) return;
  const time = new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23', timeZone: 'Asia/Shanghai',
  });

  async function refresh() {
    try {
      const response = await fetch('/api/registration/progress', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error('Progress unavailable');
      const { count, target, updatedAt, stale } = await response.json();
      if (!Number.isSafeInteger(count) || count < 0 || target !== 300 || !Number.isFinite(Date.parse(updatedAt))) {
        throw new Error('No progress snapshot');
      }
      for (const widget of widgets) {
        widget.querySelector('[data-count]').textContent = '已报名 ' + count + ' / ' + target + ' 人';
        const bar = widget.querySelector('progress');
        bar.value = Math.min(count, target);
        bar.hidden = false;
        widget.querySelector('[data-progress-meta]').textContent =
          (stale ? '上次同步 ' : '更新于 ') + time.format(new Date(updatedAt));
      }
    } catch {
      for (const widget of widgets) {
        const bar = widget.querySelector('progress');
        widget.querySelector('[data-progress-meta]').textContent = bar.hidden ? '报名人数暂未同步' : '显示上次获取的数据';
      }
    }
  }

  refresh();
  window.addEventListener('wing:registration-updated', refresh);
  setInterval(() => { if (!document.hidden) refresh(); }, 60000);
})();
