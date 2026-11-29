const mouseMotion = matchMedia('(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)')
const fieldSelector = '#team-registration .field :is(input, textarea, select):not(:disabled)'
const form = document.querySelector('#team-registration')
const header = document.querySelector('.site-header')
const pointer = { x: 0, y: 0, entered: false, inside: false }
const cursor = { x: 0, y: 0, vx: 0, vy: 0 }
const pose = { bank: 0, pitch: 0, speed: 0, dock: 0, lift: 0, ripple: 0, spread: 0 }
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
// The Dispersion droplet uses this spring and exponential damping, in seconds.
const stiffness = 95
const damping = 8.5

let layer, glass, frameId, lastTime, target
let visible = false
let targetDirty = true
let lastDraw = -Infinity

function buildCursor() {
  const node = document.createElement('div')
  node.className = 'prism-cursor'
  node.setAttribute('aria-hidden', 'true')
  node.innerHTML = '<span class="prism-cursor__light"></span><span class="prism-cursor__glass"><canvas></canvas></span>'
  document.body.append(node)
  const canvas = node.querySelector('canvas')
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    node.classList.remove('prism-cursor--rendered')
  })
  canvas.addEventListener('webglcontextrestored', queueFrame)
  import('./prism-cursor-glass.js?v=2')
    .then(({ createCursorGlass }) => {
      glass = createCursorGlass(canvas)
      queueFrame()
    })
    .catch(() => {})
  return node
}

function fieldAt(node) {
  return form && node?.matches(fieldSelector) ? node : null
}

function parkAbove(control) {
  const box = control.getBoundingClientRect()
  const y = box.top - 16
  const headerBottom = header?.getBoundingClientRect().bottom ?? 0
  if (!box.width || y < Math.max(16, headerBottom + 13) || y > innerHeight - 16) return null

  const label = control.closest('.field')
  const textNodes = document.createTreeWalker(label, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let textEnd = box.left
  while (textNodes.nextNode()) {
    const text = textNodes.currentNode
    if (!(text.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING)) break
    if (!text.data.trim()) continue
    range.selectNodeContents(text)
    for (const rect of range.getClientRects()) {
      if (rect.bottom >= y - 15) textEnd = Math.max(textEnd, rect.right)
    }
  }
  const x = Math.min(box.right - 37, innerWidth - 37)
  if (x - Math.max(textEnd, box.left) < 31) return null
  return { x, y, fieldTop: box.top }
}

function targetPosition() {
  if (!mouseMotion.matches || !pointer.entered || document.hidden || document.querySelector('dialog[open]')) return null
  const hovered = pointer.inside && fieldAt(document.elementFromPoint(pointer.x, pointer.y))
  const control = fieldAt(document.activeElement) || hovered
  if (control) return parkAbove(control)
  if (!pointer.inside) return null

  return {
    x: clamp(pointer.x + (pointer.x > innerWidth - 66 ? -34 : 34), 26, innerWidth - 26),
    y: clamp(pointer.y + (pointer.y > innerHeight - 42 ? -23 : 23), 19, innerHeight - 19),
  }
}

function queueFrame() {
  targetDirty = true
  if (!frameId) {
    lastTime = performance.now()
    frameId = requestAnimationFrame(paint)
  }
}

function paintGlass(time, parking) {
  const dt = Math.min(.05, (time - lastDraw) / 1000)
  lastDraw = time
  const ease = 1 - Math.exp(-dt * 12)
  pose.bank += (Math.tanh(cursor.vx / 360) - pose.bank) * ease
  pose.pitch += (Math.tanh(cursor.vy / 305) - pose.pitch) * ease
  pose.speed += (Math.min(1, Math.hypot(cursor.vx, cursor.vy) / 560) - pose.speed) * ease
  pose.dock += (Number(parking) - pose.dock) * ease

  const beat = time * .0029
  const idle = .43 + pose.dock * .47
  pose.lift = Math.sin(beat) * idle
  pose.ripple = Math.sin(beat + 1.46) * idle
  pose.spread = Math.max(.03, .18 + pose.speed * .72 - pose.dock * .08 + pose.lift * .14)

  const rendered = glass?.draw(pose)
  const style = layer.style
  style.setProperty('--glass-scale', 1 - pose.dock * .27)
  style.setProperty('--light-angle', `${-7 + pose.bank * 20 + pose.ripple * 12}deg`)
  style.setProperty('--light-shift', `${pose.bank * 11 + pose.lift * 7}px`)
  style.setProperty('--light-spread', .53 + pose.spread * .47 + pose.dock * (.25 + pose.ripple * .17))
  style.setProperty('--light-power', Math.min(.85, .29 * pose.speed + pose.dock * (.53 + pose.lift * .19)))
  layer.classList.toggle('prism-cursor--rendered', !!rendered)
  if (!rendered) {
    style.setProperty('--wing-gap', `${pose.spread * 8}px`)
    style.setProperty('--lead-lift', `${-pose.lift * 5 + pose.bank * 6}px`)
    style.setProperty('--peer-lift', `${pose.ripple * 5 - pose.bank * 6}px`)
    style.setProperty('--lead-turn', `${-21 + pose.bank * 47 - pose.lift * 19}deg`)
    style.setProperty('--peer-turn', `${24 + pose.bank * 41 + pose.ripple * 23}deg`)
    style.setProperty('--lead-roll', `${13 + pose.spread * 24 + pose.ripple * 13}deg`)
    style.setProperty('--peer-roll', `${-16 - pose.spread * 21 + pose.lift * 16}deg`)
    style.setProperty('--fallback-sheen', `${52 + pose.bank * 22 + pose.ripple * 17}%`)
  }
}

function paint(time) {
  frameId = undefined
  const targetChanged = targetDirty
  if (targetDirty) {
    target = targetPosition()
    targetDirty = false
  }
  if (!target) {
    visible = false
    layer?.classList.remove('prism-cursor--visible')
    return
  }

  layer ??= buildCursor()
  const parking = target.fieldTop !== undefined
  if (!visible) {
    Object.assign(cursor, { x: target.x, y: target.y, vx: 0, vy: 0 })
    Object.assign(pose, { bank: 0, pitch: 0, speed: 0, dock: Number(parking) })
    lastDraw = -Infinity
    visible = true
  }
  const dt = clamp((time - lastTime) / 1000, .001, .05)
  const drag = Math.exp(-damping * dt)
  const dx = target.x - cursor.x
  const dy = target.y - cursor.y
  const distance = Math.hypot(dx, dy)
  const pull = stiffness * Math.min(1, 190 / Math.max(1, distance)) * dt
  cursor.vx = (cursor.vx + dx * pull) * drag
  cursor.vy = (cursor.vy + dy * pull) * drag
  cursor.x += cursor.vx * dt
  cursor.y += cursor.vy * dt

  const moving = distance > .25 || Math.hypot(cursor.vx, cursor.vy) > 3
  const moved = moving || cursor.x !== target.x || cursor.y !== target.y
  if (!moving) Object.assign(cursor, { x: target.x, y: target.y, vx: 0, vy: 0 })
  if (moved || targetChanged) {
    const height = parking ? layer.offsetHeight : 0
    const overlap = parking ? clamp(cursor.y + height * .5 - target.fieldTop + 2, 0, height) : 0
    layer.style.transform = `translate3d(${cursor.x}px, ${cursor.y}px, 0) translate(-50%, -50%)`
    layer.style.clipPath = overlap ? `inset(0 0 ${overlap}px 0)` : ''
    layer.classList.toggle('prism-cursor--parked', parking)
    layer.classList.add('prism-cursor--visible')
  }
  if (time - lastDraw >= (moving ? 15 : 30)) paintGlass(time, parking)

  lastTime = time
  frameId = requestAnimationFrame(paint)
}

function dismiss() {
  pointer.entered = pointer.inside = false
  queueFrame()
}

window.addEventListener('pointermove', event => {
  if (!mouseMotion.matches || event.pointerType !== 'mouse') return
  Object.assign(pointer, { x: event.clientX, y: event.clientY, entered: true, inside: true })
  queueFrame()
}, { passive: true })

window.addEventListener('pointerdown', event => {
  if (event.pointerType === 'touch') dismiss()
}, { passive: true })

document.addEventListener('pointerout', event => {
  if (event.pointerType !== 'mouse' || event.relatedTarget) return
  pointer.inside = false
  queueFrame()
})

document.addEventListener('focusin', queueFrame)
document.addEventListener('focusout', queueFrame)
window.addEventListener('scroll', queueFrame, { passive: true })
window.addEventListener('resize', queueFrame, { passive: true })
if (form) new ResizeObserver(queueFrame).observe(form)
window.addEventListener('blur', dismiss)
window.addEventListener('pagehide', dismiss)
document.addEventListener('visibilitychange', dismiss)
mouseMotion.addEventListener('change', dismiss)
