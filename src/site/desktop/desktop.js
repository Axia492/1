import './navigation.js'

const desktop = matchMedia('(min-width: 761px)')
const header = document.querySelector('.site-header')
const threshold = 18
let frame = 0
let lastScroll = scrollY
let directionOrigin = lastScroll
let direction = 0

function update() {
  frame = 0
  if (!desktop.matches) return

  const scroll = Math.max(0, scrollY)
  const nextDirection = Math.sign(scroll - lastScroll)
  if (nextDirection && nextDirection !== direction) {
    direction = nextDirection
    directionOrigin = lastScroll
  }
  if (scroll < 140) {
    header?.removeAttribute('data-desktop-nav-hidden')
  } else if (Math.abs(scroll - directionOrigin) >= threshold) {
    header?.toggleAttribute('data-desktop-nav-hidden', direction > 0)
  }
  lastScroll = scroll
}

function queueUpdate() {
  if (!frame) frame = requestAnimationFrame(update)
}

function reset() {
  header?.removeAttribute('data-desktop-nav-hidden')
  lastScroll = directionOrigin = scrollY
  direction = 0
  queueUpdate()
}

desktop.addEventListener('change', reset)
window.addEventListener('scroll', queueUpdate, { passive: true })
window.addEventListener('pageshow', queueUpdate)
update()
