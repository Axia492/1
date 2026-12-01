const handoff = window.desktopPageHandoff
const root = document.documentElement
const cover = document.querySelector('.desktop-page-transition')
const pages = new Set(['/index', '/courses', '/signup', '/hackathon', '/register'])
const artworkUrl = new URL('../assets/mature-glass-wings.webp', import.meta.url)

let artwork
let artworkRequest
let cancelPlayback
let finishPlayback
let recovery

function clearEffect() {
  cancelPlayback?.()
  cancelPlayback = undefined
  finishPlayback = undefined
  clearTimeout(recovery)
  if (cover.hasAttribute('popover')) {
    cover.hidePopover()
    cover.removeAttribute('popover')
  }
  delete root.dataset.desktopTransition
  root.style.removeProperty('--desktop-transition-art')
  root.style.removeProperty('--desktop-transition-start-opacity')
  root.style.removeProperty('--desktop-transition-start-transform')
}

function play(phase, onFinish) {
  const animation = 'desktop-page-' + phase
  function complete(event) {
    if (event && (event.target !== cover || event.animationName !== animation)) return
    cancelPlayback()
    cancelPlayback = undefined
    finishPlayback = undefined
    onFinish()
  }

  const timeout = setTimeout(complete, phase === 'out' ? 280 : 560)
  cover.addEventListener('animationend', complete)
  cancelPlayback = () => {
    clearTimeout(timeout)
    cover.removeEventListener('animationend', complete)
  }
  finishPlayback = complete
  root.dataset.desktopTransition = phase
}

function raiseAboveDialog() {
  if (!document.querySelector('dialog[open]') || typeof cover.showPopover !== 'function') return
  cover.setAttribute('popover', 'manual')
  try {
    cover.showPopover()
  } catch {
    cover.removeAttribute('popover')
  }
}

function handleLink(event) {
  if (!handoff.motion.matches || !artwork || event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return

  const link = event.target.closest?.('a[href]')
  if (!link || link.hasAttribute('download') || (link.target && link.target.toLowerCase() !== '_self')) return

  const to = new URL(link.href, location.href)
  const from = new URL(location.href)
  if (to.origin !== from.origin || !pages.has(handoff.page(to)) || handoff.page(to) === handoff.page(from)) return

  const phase = root.dataset.desktopTransition
  if (phase === 'out' || phase === 'covered') {
    event.preventDefault()
    return
  }
  if (!handoff.prepare(to, artwork)) return
  event.preventDefault()
  const isStillRevealing = phase === 'in' || phase === 'arrival'
  const opacity = isStillRevealing ? getComputedStyle(cover).opacity : null
  const transform = isStillRevealing ? getComputedStyle(cover, '::before').transform : null
  clearEffect()
  handoff.display(artwork)
  if (isStillRevealing) {
    root.style.setProperty('--desktop-transition-start-opacity', opacity)
    root.style.setProperty('--desktop-transition-start-transform', transform)
  }
  play('out', () => {
    root.dataset.desktopTransition = 'covered'
    document.querySelector('dialog[open]')?.close()
    recovery = setTimeout(() => {
      handoff.discard()
      reveal()
    }, 12000)
    location.assign(to.href)
  })
  raiseAboveDialog()
}

function reveal() {
  if (!handoff.motion.matches) {
    clearEffect()
    return
  }
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const phase = root.dataset.desktopTransition
    if (phase === 'arrival' || phase === 'covered') play('in', clearEffect)
  }))
}

async function loadArtwork() {
  const response = await fetch(artworkUrl)
  if (!response.ok) return
  const blob = await response.blob()
  if (blob.type !== 'image/webp') return
  const source = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  const image = new Image()
  image.src = source
  await image.decode()
  artwork = source
}

function syncMotion() {
  if (handoff.motion.matches) {
    if (!artwork && !artworkRequest) {
      artworkRequest = loadArtwork().catch(() => {}).finally(() => { artworkRequest = undefined })
    }
  } else if (root.dataset.desktopTransition === 'out') {
    finishPlayback?.()
  } else {
    clearEffect()
  }
}

if (handoff && cover) {
  window.addEventListener('click', handleLink)
  window.addEventListener('pagehide', () => clearTimeout(recovery))
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return
    if (root.dataset.desktopTransition === 'covered') reveal()
    else clearEffect()
  })
  handoff.motion.addEventListener('change', syncMotion)
  syncMotion()
  if (root.dataset.desktopTransition === 'arrival') reveal()
}
