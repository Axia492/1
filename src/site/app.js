(() => {
  'use strict';
  const data = window.FESTIVAL;
  if (!data) return;
  const escape = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const validRegistrationPage = value => {
    try {
      const url = new URL(value, location.href);
      return url.origin === location.origin && ['/signup', '/signup.html', '/register', '/register.html'].includes(url.pathname) && !url.username && !url.password ? url.href : null;
    } catch { return null; }
  };
  const canRegister = item => item.status === 'open' && !!validRegistrationPage(item.registrationUrl);
  const registration = item => canRegister(item)
    ? `<a class="button full-width" href="${escape(validRegistrationPage(item.registrationUrl))}">${escape(item.label || '查看课程群')}</a>`
    : `<button class="disabled-button full-width" disabled>${item.status === 'closed' ? '报名已结束' : escape(item.pendingLabel || '报名入口待公布')}</button>`;

  const menu = document.querySelector('.menu-toggle');
  const nav = document.querySelector('#main-nav');
  menu?.addEventListener('click', () => {
    const expanded = menu.getAttribute('aria-expanded') !== 'true';
    menu.setAttribute('aria-expanded', String(expanded)); nav.classList.toggle('is-open', expanded);
  });
  nav?.addEventListener('click', event => {
    if (event.target.closest('a')) { menu.setAttribute('aria-expanded', 'false'); nav.classList.remove('is-open'); }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav?.classList.contains('is-open')) { menu.setAttribute('aria-expanded','false');nav.classList.remove('is-open');menu.focus(); }
  });

  const grid = document.querySelector('#course-grid');
  function renderCourses(filter = 'all') {
    if (!grid) return;
    const courses = data.courses.filter(course => filter === 'all' || course.direction === filter);
    grid.innerHTML = courses.map(course => `<article class="course-card ${course.direction === 'brand' ? 'brand-course' : ''}"><div class="card-top"><span class="course-tag">${escape(course.tag)}</span><span class="mono">${escape(course.code)}</span></div><h3>${escape(course.title)}</h3><p>${escape(course.summary)}</p><div class="card-date">${escape(course.date)}</div>${course.notice ? `<p class="course-notice">${escape(course.notice)}</p>` : ''}<div class="card-bottom"><small>${canRegister(course) ? '报名开放 · 公益免费' : course.status === 'closed' ? '报名已结束' : '报名入口待公布'}</small><button class="detail-button" data-course="${escape(course.id)}" aria-label="查看${escape(course.title)}详情">${canRegister(course) ? '详情与报名' : '查看课程'}</button></div></article>`).join('');
    document.querySelector('#course-count').textContent = `${courses.length} 门课程`;
  }
  document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('[data-filter]').forEach(other => other.setAttribute('aria-pressed', String(other === button)));
    renderCourses(button.dataset.filter);
  }));
  renderCourses();

  const courseDialog = document.querySelector('#course-dialog');
  let returnFocus = null;
  const homeCourseDialog = document.body.classList.contains('home-page') ? courseDialog : null;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let courseTransition = null;
  let updatingCourseDialog = false;

  function changeCourseDialog(card, opening, update) {
    courseTransition?.skipTransition();
    if (!card || !document.startViewTransition || reducedMotion.matches) {
      card?.classList.remove('course-card-parked');
      update();
      return;
    }

    card.classList.add('course-card-morph');
    homeCourseDialog.classList.add('course-dialog-morph');
    updatingCourseDialog = true;
    const transition = document.startViewTransition(() => {
      try {
        if (!opening) card.classList.remove('course-card-parked');
        update();
        if (opening) card.classList.add('course-card-parked');
      } finally {
        updatingCourseDialog = false;
      }
    });
    courseTransition = transition;
    const finish = () => {
      if (courseTransition !== transition) return;
      card.classList.remove('course-card-morph');
      homeCourseDialog.classList.remove('course-dialog-morph');
      courseTransition = null;
    };
    transition.finished.then(finish, finish);
  }

  const openDialog = (dialog, trigger) => {
    returnFocus = trigger || document.activeElement;
    dialog.showModal(); document.body.classList.add('body-locked');
  };
  function openCourse(id, trigger, fromCard = false) {
    if (!courseDialog || courseDialog.open || updatingCourseDialog) return;
    const course = data.courses.find(item => item.id === id);
    if (!course) return;
    document.querySelector('#dialog-code').textContent = `${course.code} / COURSE INFORMATION`;
    const fields = [['课程日期',course.dates],['课程安排',course.hours],['上课地点',course.venue],['适合谁',course.audience],['学习方向',course.learning],['课前准备',course.preparation]].filter(([,value]) => value);
    document.querySelector('#dialog-content').innerHTML = `<h2 id="dialog-title">${escape(course.title)}</h2><p class="dialog-lead">${escape(course.summary)}</p><dl class="detail-list">${fields.map(([label,value])=>`<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl><div class="dialog-footer"><p>课程公益免费，为黑客松夺奖助力，两个方向可同时报名。直接加入对应课程资讯群，即确认课程报名，无需审核。具体名额及课前准备以正式通知为准。${canRegister(course) ? '下方按钮可查看两个方向的课程群二维码与群号，直接入群即可。' : course.status === 'closed' ? '本课程已停止接收报名。' : '正式报名入口尚未公布，可先通过活动海报获取后续通知。'}</p>${registration(course)}</div>`;
    const card = homeCourseDialog && fromCard ? trigger.closest('.course-card') : null;
    changeCourseDialog(card, true, () => {
      openDialog(courseDialog, trigger);
      if (homeCourseDialog) courseDialog.scrollTop = 0;
    });
  }

  function closeDialog(dialog) {
    if (!dialog.open || updatingCourseDialog) return;
    const card = dialog === homeCourseDialog ? returnFocus?.closest('.course-card-parked') : null;
    if (!card) {
      dialog.close();
      return;
    }
    changeCourseDialog(card, false, () => {
      dialog.close();
      document.body.classList.remove('body-locked');
      returnFocus?.focus({ preventScroll: true });
    });
  }

  grid?.addEventListener('click', event => {
    const button = event.target.closest('[data-course]');
    if (button) openCourse(button.dataset.course, button, true);
  });
  document.querySelectorAll('dialog').forEach(dialog => {
    dialog.querySelector('[data-close]').addEventListener('click', () => closeDialog(dialog));
    if (dialog === homeCourseDialog) {
      dialog.addEventListener('cancel', event => {
        event.preventDefault();
        closeDialog(dialog);
      });
    }
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeDialog(dialog);
    });
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      if (dialog === homeCourseDialog) returnFocus?.closest('.course-card')?.classList.remove('course-card-parked');
      document.body.classList.remove('body-locked');
      returnFocus?.focus({ preventScroll: dialog === homeCourseDialog });
    });
  });
  const hackRegistration=document.querySelector('#hack-registration');
  if (hackRegistration) hackRegistration.innerHTML=registration(data.hackathon);
  const openItems = [...data.courses,data.hackathon].filter(canRegister);
  if (openItems.length) document.querySelector('#registration-notice').innerHTML='<span>黑客松团队报名</span>每队固定 3 人 · 提交后待审核；课程直接入群。';
  const requestedCourse = new URLSearchParams(location.search).get('course');
  if (requestedCourse && grid) openCourse(requestedCourse, document.querySelector(`[data-course="${CSS.escape(requestedCourse)}"]`));
})();
