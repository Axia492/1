(() => {
  const root = document.documentElement
  const motion = matchMedia('(min-width: 761px) and (prefers-reduced-motion: no-preference)')
  const key = 'wing.desktop.navigation'
  const artworkPattern = /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/

  function page(url) {
    return url.pathname.replace(/\/$/, '').replace(/\.html$/, '') || '/index'
  }

  function destination(url) {
    return page(url) + url.search + url.hash
  }

  function display(artwork) {
    root.style.setProperty('--desktop-transition-art', 'url("' + artwork + '")')
  }

  function prepare(url, artwork) {
    try {
      sessionStorage.setItem(key, JSON.stringify({
        to: destination(url), artwork, expires: Date.now() + 30000,
      }))
      return true
    } catch {
      return false
    }
  }

  function discard() {
    try { sessionStorage.removeItem(key) } catch { /* Storage can be disabled. */ }
  }

  window.desktopPageHandoff = { motion, page, prepare, display, discard }

  try {
    const saved = JSON.parse(sessionStorage.getItem(key))
    discard()
    if (!motion.matches || !(saved?.expires >= Date.now()) || saved.to !== destination(new URL(location.href)) ||
        typeof saved.artwork !== 'string' || !artworkPattern.test(saved.artwork)) return
    display(saved.artwork)
    root.dataset.desktopTransition = 'arrival'
    setTimeout(() => {
      if (root.dataset.desktopTransition === 'arrival') {
        delete root.dataset.desktopTransition
        root.style.removeProperty('--desktop-transition-art')
      }
    }, 4500)
  } catch {
    // The page can render normally when the handoff cannot be read.
  }
})()
