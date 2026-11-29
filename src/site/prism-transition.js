(() => {
  'use strict';

  if (!('onpageswap' in window && 'onpagereveal' in window && window.navigation)) return;

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const storageKey = 'wing-prism-handoff';
  const routes = new Map([
    ['index:register', 'white'],
    ['index:courses', 'white'],
    ['hackathon:courses', 'white'],
    ['hackathon:register', 'white'],
    ['register:hackathon', 'white'],
    ['index:signup', 'split'],
    ['index:signup#course-groups', 'split'],
    ['courses:signup', 'split'],
    ['courses:signup#course-groups', 'split'],
    ['hackathon:signup', 'split'],
    ['register:signup#course-groups', 'split'],
  ]);
  let departure;

  function page(url) {
    return url.pathname.split('/').pop().replace(/\.html$/, '') || 'index';
  }

  function route(from, to) {
    if (from.origin !== location.origin || to.origin !== location.origin || page(from) === page(to)) return;
    return routes.get(page(from) + ':' + page(to) + to.hash);
  }

  function pulseAt(point, color) {
    const pulse = document.createElement('span');
    pulse.className = 'prism-pulse';
    pulse.dataset.prismPulse = color;
    pulse.setAttribute('aria-hidden', 'true');
    pulse.style.transform = 'translate3d(' + point.x + 'px,' + point.y + 'px,0) translate(-50%,-50%)';
    document.body.append(pulse);
    return pulse;
  }

  function position(element, x, y) {
    const rect = element.getBoundingClientRect();
    return {
      x: Math.max(16, Math.min(innerWidth - 16, rect.left + rect.width * x)),
      y: Math.max(16, Math.min(innerHeight - 16, rect.top + rect.height * y)),
    };
  }

  function morphCourseGroup(transition, element) {
    const root = document.documentElement;
    root.classList.add('course-group-route');
    element.classList.add('course-group-morph');
    const cleanup = () => {
      root.classList.remove('course-group-route');
      element.classList.remove('course-group-morph');
    };
    transition.finished.then(cleanup, cleanup);
  }

  document.addEventListener('click', event => {
    departure = undefined;
    if (motion.matches || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    const from = new URL(location.href);
    const to = new URL(link.href);
    let color = route(from, to);
    if (!color) return;

    const direction = link.dataset.courseGroupLink;
    const group = page(to) === 'signup' && to.hash === '#course-groups' &&
      ['video', 'brand'].includes(direction) ? direction : null;
    if (group) color = group;

    const prism = link.closest('.hero-actions') && document.querySelector('.hero .prism-art');
    const art = prism?.getBoundingClientRect();
    const fromPrism = art && art.width && art.bottom > 32 && art.top < innerHeight - 32;
    const point = fromPrism ? position(prism, .72, .58) : position(link, .88, .5);
    departure = { from: from.href, to: to.href, color, point, group, link };
  }, true);

  window.addEventListener('pageswap', event => {
    const transition = event.viewTransition;
    if (!transition) return;
    transition.ready.catch(() => {});
    const activation = event.activation;
    if (motion.matches || activation?.navigationType !== 'push' ||
        !departure || departure.to !== activation.entry?.url || departure.from !== location.href) {
      transition.skipTransition();
      return;
    }

    const { from, to, color, point, group, link } = departure;
    departure = undefined;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ from, to, color, group }));
    } catch {
      transition.skipTransition();
      return;
    }
    if (group) morphCourseGroup(transition, link);
    const pulse = pulseAt(point, color);
    transition.finished.then(() => pulse.remove(), () => pulse.remove());
  });

  window.addEventListener('pagereveal', event => {
    const transition = event.viewTransition;
    if (!transition) return;
    transition.ready.catch(() => {});

    let packet;
    try {
      packet = JSON.parse(sessionStorage.getItem(storageKey));
      sessionStorage.removeItem(storageKey);
    } catch {
      transition.skipTransition();
      return;
    }

    const activation = window.navigation.activation;
    if (motion.matches || activation?.navigationType !== 'push' || !packet ||
        packet.from !== activation.from?.url || packet.to !== location.href ||
        !['white', 'split', 'video', 'brand'].includes(packet.color)) {
      transition.skipTransition();
      return;
    }

    const anchor = location.hash === '#course-groups' ? document.querySelector('#course-groups')
      : document.querySelector('[data-optic-anchor]');
    if (!anchor) {
      transition.skipTransition();
      return;
    }
    const groupTitle = anchor.id === 'course-groups' &&
      ['video', 'brand'].includes(packet.group) && anchor.querySelector('[data-course-group-title]');
    let groupCode;
    if (groupTitle) {
      anchor.scrollIntoView({ block: 'start', behavior: 'instant' });
      morphCourseGroup(transition, groupTitle);
      const groupPanel = document.querySelector('[data-course-group-panel]');
      groupCode = groupPanel?.querySelector('[data-course-group="' + packet.group + '"] .gimg');
    }
    const stage = anchor.querySelector('.inner-prism');
    const heading = anchor.matches('.wrap') ? anchor.querySelector('h1') : null;
    const point = groupCode ? position(groupCode, packet.group === 'video' ? -.22 : 1.22, .14)
      : stage ? position(stage, .64, .46)
      : heading ? position(heading, packet.color === 'video' ? .70 : .88, .5)
      : position(anchor, .87, anchor.id === 'course-groups' ? .5 : .41);
    if (anchor.id === 'course-groups') point.y = Math.max(38, point.y);
    const pulse = pulseAt(point, packet.color);
    transition.finished.then(() => pulse.remove(), () => pulse.remove());
  });
})();
