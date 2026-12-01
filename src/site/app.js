(() => {
  'use strict';

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const compactLayout = matchMedia('(max-width: 760px)');
  const spawnRipple = (x, y, span) => {
    if (reducedMotion.matches || !compactLayout.matches) return;
    const size = Math.max(90, Math.min(220, span * 1.9));
    const ripple = document.createElement('span');
    ripple.className = 'ui-ripple';
    ripple.style.width = ripple.style.height = `${size}px`;
    ripple.style.left = `${x}px`;
    ripple.style.top = `${y}px`;
    document.body.appendChild(ripple);
    setTimeout(() => ripple.remove(), 760);
  };

  const clickableSelector = 'button,a[href],.button,.nav-cta,.btn,.filter,.menu-toggle,.detail-button,.copy-btn,.form-submit,.poster-button,.cs-trigger,.cs-option,.text-link,input,textarea,select,label';

  const frameSelector = '.form-section,.member-card,.course-card,.card,.track,.gcard,.dialog,.poster-frame,.preview-strip,.timeline-row,.hack-feature,.manifesto,.faq-layout,.announce,.enroll-box,.registration-guide,.success-card,.cred,.notes-list';
  const restartJelly = (el, cls, delay) => {
    el.classList.remove(cls);
    void el.offsetWidth;
    if (delay) el.style.animationDelay = `${delay}ms`;
    el.classList.add(cls);
  };
  const motionTarget = event => {
    if (reducedMotion.matches || !compactLayout.matches) return null;
    const target = event.target.closest?.(clickableSelector);
    if (!target || target.disabled || target.readOnly || target.getAttribute('aria-disabled') === 'true') return null;
    return target;
  };
  document.addEventListener('pointerdown', event => {
    const target = motionTarget(event);
    if (!target) return;
    const rect = target.getBoundingClientRect();
    spawnRipple(event.clientX, event.clientY, Math.max(rect.width, rect.height));
  });

  document.addEventListener('click', event => {
    const target = motionTarget(event);
    if (!target?.isConnected) return;
    restartJelly(target, 'jelly');

    const frame = target.closest?.(frameSelector);
    if (frame && frame !== target) {
      restartJelly(frame, 'jelly-frame');
      const siblings = [...frame.querySelectorAll(clickableSelector)]
        .filter(el => el !== target && !el.disabled && !el.readOnly);
      siblings.forEach((el, i) => restartJelly(el, 'jelly-soft', 45 + i * 22));
    }
  });

  document.addEventListener('animationend', event => {
    const name = event.animationName;
    const cls = { w2wJelly: 'jelly', w2wJellyFrame: 'jelly-frame', w2wJellySoft: 'jelly-soft' }[name];
    if (cls) {
      event.target.classList.remove(cls);
      event.target.style.animationDelay = '';
    }
  });

  const fieldSelector = 'input:not([type=radio]):not([type=checkbox]):not([type=hidden]),textarea,select';
  document.addEventListener('pointerdown', event => {
    const field = event.target.closest?.(fieldSelector);
    if (!field || field.disabled || field.readOnly) return;
    const rect = field.getBoundingClientRect();
    spawnRipple(rect.left + rect.width / 2, rect.top + rect.height / 2, Math.max(rect.width, rect.height) * 0.85);
  });

  document.addEventListener('focusin', event => {
    const field = event.target.matches?.(fieldSelector) ? event.target : null;
    if (!field) return;
    const rect = field.getBoundingClientRect();
    spawnRipple(rect.left + rect.width / 2, rect.top + rect.height / 2, Math.max(rect.width, rect.height) * 0.85);
  });

  const escape = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const pageKey = () => (document.body.className.split(/\s+/).find(c => c.endsWith('-page')) || '').replace('-page', '');

  const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const parseDate = value => {
    if (!value) return null;
    const d = new Date(`${value}T00:00:00`);
    return Number.isNaN(d.getTime()) ? null : d;
  };
  const statusOf = item => {
    const start = parseDate(item.start ?? item.startDate);
    const end = parseDate(item.end ?? item.endDate);
    const now = startOfToday().getTime();
    if (start && now < start.getTime()) return 'upcoming';
    if (end && now > end.getTime()) return 'ended';
    if (start || end) return 'ongoing';
    return 'upcoming';
  };
  const STATUS_TEXT = { upcoming: '未开始', ongoing: '进行中', ended: '已结束' };

  const validRegistrationPage = value => {
    try {
      const url = new URL(value, location.href);
      return url.origin === location.origin && ['/signup', '/signup.html', '/register', '/register.html'].includes(url.pathname) && !url.username && !url.password ? url.href : null;
    } catch { return null; }
  };
  const isEnded = item => statusOf(item) === 'ended';
  const canRegister = item => item.status === 'open' && (item.direction || !isEnded(item)) && !!validRegistrationPage(item.registrationUrl);
  const registration = (item, openLabel) => canRegister(item)
    ? `<a class="button full-width${openLabel ? ' is-open-entry' : ''}" href="${escape(validRegistrationPage(item.registrationUrl))}">${escape(openLabel || item.label || '查看报名')} <span aria-hidden="true">↗</span></a>`
    : `<button class="disabled-button full-width" disabled>${item.status === 'closed' ? '报名已结束' : isEnded(item) ? '本课程已结束' : escape(item.pendingLabel || '报名入口待公布')}</button>`;

  const menu = $('.menu-toggle');
  const nav = $('#main-nav');
  menu?.addEventListener('click', () => {
    const expanded = menu.getAttribute('aria-expanded') !== 'true';
    menu.setAttribute('aria-expanded', String(expanded)); nav.classList.toggle('is-open', expanded);
  });
  nav?.addEventListener('click', event => {
    if (event.target.closest('a')) { menu.setAttribute('aria-expanded', 'false'); nav.classList.remove('is-open'); }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav?.classList.contains('is-open')) { menu.setAttribute('aria-expanded', 'false'); nav.classList.remove('is-open'); menu.focus(); }
  });

  const data = window.FESTIVAL;
  if (!data) return;

  const courseStatusLabel = course => {
    if (course.status === 'closed') return '报名已结束';
    const state = statusOf(course);
    if (state === 'ended') return '已结束';
    if (state === 'ongoing') return '进行中 · 公益免费';
    return '报名开放 · 公益免费';
  };
  const grid = $('#course-grid');
  function renderCourses(filter = 'all') {
    if (!grid) return;
    const courses = data.courses.filter(course => filter === 'all' || course.direction === filter);
    grid.innerHTML = courses.map(course => {
      const state = statusOf(course);
      return `<article class="course-card ${course.direction === 'brand' ? 'brand-course' : ''} is-${state}"><div class="card-art" aria-hidden="true"></div><div class="card-top"><span class="course-tag">${escape(course.tag)}</span><span class="mono">${escape(course.code)}</span></div><h3>${escape(course.title)}</h3><p>${escape(course.summary)}</p><div class="card-date">${escape(course.date)}</div><div class="card-bottom"><small>${escape(courseStatusLabel(course))}</small><button class="detail-button" data-course="${escape(course.id)}" aria-label="查看${escape(course.title)}详情">${canRegister(course) && !isEnded(course) ? '详情与报名' : '查看课程'} <span aria-hidden="true">↗</span></button></div></article>`;
    }).join('');
    const count = $('#course-count');
    if (count) count.textContent = `${courses.length} 门课程`;
  }
  $$('[data-filter]').forEach(button => button.addEventListener('click', () => {
    $$('[data-filter]').forEach(other => other.setAttribute('aria-pressed', String(other === button)));
    renderCourses(button.dataset.filter);
  }));
  renderCourses();

  const courseDialog = $('#course-dialog');
  let returnFocus = null;
  const openDialog = (dialog, trigger) => {
    if (!dialog) return;
    returnFocus = trigger || document.activeElement;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    document.body.classList.add('body-locked');
  };
  function openCourse(id, trigger) {
    const course = data.courses.find(item => item.id === id);
    if (!course || !courseDialog) return;
    const codeSlot = $('#dialog-code');
    if (codeSlot) codeSlot.textContent = `${course.code} / COURSE INFORMATION`;
    const state = statusOf(course);
    const fields = [['课程日期', course.dates], ['授课时间', course.hours], ['上课地点', course.venue], ['适合谁', course.audience], ['学习方向', course.learning], ['课前准备', course.preparation]].filter(([, value]) => value);
    if (course.extra) fields.push(['课后答疑', course.extra]);
    const body = $('#dialog-content');
    if (!body) return;
    body.innerHTML = `<h2 id="dialog-title">${escape(course.title)}</h2><p class="dialog-lead">${escape(course.summary)}</p><p class="dialog-state is-${state}">${STATUS_TEXT[state]}</p><dl class="detail-list">${fields.map(([label, value]) => `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl><div class="dialog-footer"><p>请选择方向，直接加入对应课程群。入群即确认课程报名，两个方向可以同时加入。${canRegister(course) ? '下方按钮将打开课程群二维码。' : course.status === 'closed' ? '本课程已停止接收报名。' : isEnded(course) ? '本课程已结束，如需补报请在课程群内咨询。' : '正式报名入口尚未公布，可先通过活动海报获取后续通知。'}</p>${registration(course)}</div>`;
    openDialog(courseDialog, trigger);
  }
  grid?.addEventListener('click', event => { const button = event.target.closest('[data-course]'); if (button) openCourse(button.dataset.course, button); });

  $$('dialog').forEach(dialog => {
    const close = dialog.querySelector('[data-close]');
    close?.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      if (event.target === dialog) { const rect = dialog.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close(); }
    });
    dialog.addEventListener('close', () => { document.body.classList.remove('body-locked'); returnFocus?.focus(); });
  });

  const posterImg = $('#poster-dialog img');
  if (posterImg) {
    const frame = posterImg.closest('.poster-frame');
    const markLoaded = () => { posterImg.classList.add('is-loaded'); frame?.classList.add('is-loaded'); };
    const markFailed = () => { posterImg.classList.add('is-failed'); frame?.classList.add('is-failed'); };
    if (posterImg.complete && posterImg.naturalWidth) markLoaded();
    else posterImg.addEventListener('load', markLoaded, { once: true });
    posterImg.addEventListener('error', markFailed, { once: true });
    const warm = () => {
      if (posterImg.dataset.preloaded) return;
      posterImg.dataset.preloaded = '1';
      const probe = new Image();
      probe.src = posterImg.currentSrc || posterImg.src;
    };
    $$('[data-poster]').forEach(button => {
      button.addEventListener('mouseenter', warm, { once: true });
      button.addEventListener('focus', warm, { once: true });
      button.addEventListener('touchstart', warm, { once: true });
    });
  }

  $$('[data-poster]').forEach(button => button.addEventListener('click', () => openDialog($('#poster-dialog'), button)));
  const hackRegistration = $('#hack-registration');
  if (hackRegistration) hackRegistration.innerHTML = registration(data.hackathon);

  $$('.timeline-row[data-start]').forEach(row => {
    const state = statusOf({ start: row.dataset.start, end: row.dataset.end });
    row.classList.add(`is-${state}`);
    const slot = row.querySelector('.tl-status');
    if (slot) { slot.textContent = STATUS_TEXT[state]; slot.classList.add(`is-${state}`); slot.hidden = false; }
  });

  const weekStrip = $('#week-strip');
  if (weekStrip) {
    const ongoing = (data.timeline || []).filter(item => statusOf(item) === 'ongoing');
    if (ongoing.length) {
      weekStrip.innerHTML = `<div class="wrap week-inner"><span class="week-label">本周进行中</span>${ongoing.map(item => `<span class="week-item"><b>${escape(item.title)}</b><i>${escape(item.date)}</i>${item.venue ? `<i>${escape(item.venue)}</i>` : ''}</span>`).join('')}</div>`;
      weekStrip.hidden = false;
    }
  }

  const DISMISS_KEY = 'w2w.announcements.dismissed';
  const readDismissed = () => { try { return new Set(JSON.parse(localStorage.getItem(DISMISS_KEY) || '[]')); } catch { return new Set(); } };
  const writeDismissed = set => { try { localStorage.setItem(DISMISS_KEY, JSON.stringify([...set])); } catch {  } };
  const dismissed = readDismissed();
  const currentPage = pageKey();
  const isActive = item => {
    if (dismissed.has(item.id)) return false;
    const start = parseDate(item.startDate);
    const end = parseDate(item.endDate);
    const now = startOfToday().getTime();
    if (start && now < start.getTime()) return false;
    if (end && now > end.getTime()) return false;
    return true;
  };
  const scopeMatches = (item, scope) => !item.scope || item.scope === 'global' || item.scope === scope;
  const announcements = (data.announcements || []).filter(item => isActive(item));

  const strip = $('#registration-notice');
  if (strip) {
    strip.setAttribute('role', 'status');
    strip.setAttribute('aria-live', 'polite');
    const visible = announcements.filter(item => scopeMatches(item, currentPage));
    if (visible.length) {
      strip.innerHTML = visible.map(item => `<span class="announce-label">${escape(item.label || '通知')}</span><span class="announce-text">${escape(item.text)}</span>`).join('') + '<button class="announce-close" type="button" aria-label="关闭公告">×</button>';
      strip.classList.toggle('is-important', visible.some(item => item.level === 'important'));
      strip.hidden = false;
      const close = strip.querySelector('.announce-close');
      close?.addEventListener('click', () => {
        visible.forEach(item => dismissed.add(item.id));
        writeDismissed(dismissed);

        strip.hidden = true;
      });
    } else {
      strip.hidden = true;
    }
  }

  const pageBox = $('#page-announcements');
  if (pageBox) {
    const scoped = announcements.filter(item => item.scope === currentPage);
    if (scoped.length) {
      pageBox.innerHTML = scoped.map(item => `<div class="announce${item.level === 'important' ? ' announce-important' : ''}"><span class="announce-label">${escape(item.label || '通知')}</span><span class="announce-text">${escape(item.text)}</span></div>`).join('');
      pageBox.hidden = false;
    }
  }

  const requestedCourse = new URLSearchParams(location.search).get('course');
  if (requestedCourse && grid) openCourse(requestedCourse, $(`[data-course="${CSS.escape(requestedCourse)}"]`));

  const revealTargets = $$('.section-heading,.course-card,.timeline-row,.track,.hack-feature,.manifesto,.partner-note,.faq-layout,.form-section');
  if ('IntersectionObserver' in window && revealTargets.length) {
    revealTargets.forEach(el => el.classList.add('reveal'));
    const io = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const el = entry.target;

          const siblings = [...(el.parentElement?.children || [])].filter(n => n.classList.contains('reveal'));
          const idx = siblings.indexOf(el);
          el.style.transitionDelay = `${Math.max(0, idx) * 60}ms`;
          el.classList.add('is-in');
          io.unobserve(el);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    revealTargets.forEach(el => io.observe(el));
  } else {
    revealTargets.forEach(el => el.classList.add('is-in'));
  }
})();
