import * as THREE from './vendor/three/three.module.min.js'
import { applyWingPair, fieldOfView, makeWingPair, project, vertexShader, wingPoint, wingShader, wingUniforms } from './prism-wings.js?v=2'
import { drawRelay } from './prism-relay.js?v=2'

const { clamp, lerp } = THREE.MathUtils
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const compactLayout = matchMedia('(max-width: 760px)')
const cold = ['105,147,241', '219,238,255']
const violet = ['164,105,236', '240,218,255']
const white = ['161,160,225', '234,243,255']

function path(points, colors, power, contact = 0) {
  return { points, colors, power, contact }
}

function drawBackdrop(context, width, height, { lead, peer, phase }, { isCourses, compact, light, quiet }) {
  const leadCatch = project(wingPoint(lead, .29, .055, 1), width, height)
  const peerCatch = project(wingPoint(peer, .19, .035, 1), width, height)
  const peerTip = project(wingPoint(peer, .83, .055, 1), width, height)
  const returnPoint = project(wingPoint(lead, -.25, .065, 1), width, height)
  const [x, y] = leadCatch
  const wall = context.createRadialGradient(x, y, 0, x, y, width * .68)
  wall.addColorStop(0, light ? '#e1dbef' : '#2d2440')
  wall.addColorStop(.58, light ? '#ece8f3' : '#1a1728')
  wall.addColorStop(1, light ? '#f7f8fc' : '#0a0b10')
  context.fillStyle = wall
  context.fillRect(0, 0, width, height)

  // The folded faces pick up these broad studio lights at different angles.
  context.save()
  context.translate(x, y)
  context.rotate(isCourses ? -.29 : .36)
  const strips = light
    ? [[-.20, .115, '166,185,228', .30], [.01, .062, '137,112,179', .32], [.16, .10, '255,255,255', .69]]
    : [[-.20, .115, '205,221,255', .31], [.01, .080, '240,237,255', .51], [.17, .102, '177,144,243', .27]]
  for (const [offset, span, color, power] of strips) {
    const center = height * offset
    const spread = height * span
    const band = context.createLinearGradient(0, center - spread, 0, center + spread)
    band.addColorStop(0, 'rgba(' + color + ',0)')
    band.addColorStop(.5, 'rgba(' + color + ',' + power + ')')
    band.addColorStop(1, 'rgba(' + color + ',0)')
    context.fillStyle = band
    context.fillRect(-width, center - spread, width * 2, spread * 2)
  }
  context.restore()

  const paths = [
    path([[width * .06, y + height * .19], leadCatch], white, 1.15, 1),
    path([leadCatch, peerCatch], cold, lerp(.52, 1.26, phase.open), 1),
    path([peerCatch, returnPoint], violet, phase.returned * 1.75, 1),
  ]
  if (isCourses) {
    paths.push(
      path([peerTip, [width, y - height * lerp(.05, .25, phase.open)]], cold, phase.open * 1.18),
      path([peerCatch, [width * .95, y + height * lerp(.12, .32, phase.open)]], violet, phase.open * 1.23),
    )
  } else {
    paths.push(
      path([[width * .17, height * .15], leadCatch], cold, .88, 1),
      path([peerCatch, [width, y + height * .25]], violet, phase.open * 1.34, 1),
    )
  }
  drawRelay(context, paths, compact, quiet ? .62 : 1)
}

function createGlass(canvas, onRestore) {
  const context = canvas.getContext('webgl2', {
    alpha: false, antialias: false, powerPreference: 'low-power',
  })
  if (!context) return null

  const renderer = new THREE.WebGLRenderer({ canvas, context })
  const scene = new THREE.Scene()
  const camera = new THREE.Camera()
  const wall = document.createElement('canvas')
  const texture = new THREE.CanvasTexture(wall)
  texture.generateMipmaps = false
  texture.minFilter = THREE.LinearFilter
  const wallContext = wall.getContext('2d')
  const index = 1.61
  const uniforms = {
    uRes: { value: new THREE.Vector2() },
    uTime: { value: 0 },
    uTexA: { value: texture },
    uTexB: { value: texture },
    uMix: { value: 0 },
    ...wingUniforms(),
    uC: { value: 0 },
    uA: { value: index },
    uB: { value: 0 },
    uN: { value: index },
    uDn: { value: 0 },
    uAbs: { value: new THREE.Vector3(.018, .019, .020) },
    uDark: { value: .58 },
    uCaustic: { value: .55 },
    uStage: { value: 0 },
    uFloorY: { value: -1 },
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  const mesh = new THREE.Mesh(geometry, new THREE.RawShaderMaterial({
    vertexShader, fragmentShader: wingShader, uniforms, glslVersion: THREE.GLSL3,
    depthTest: false, depthWrite: false,
  }))
  mesh.frustumCulled = false
  scene.add(mesh)

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    canvas.classList.remove('is-rendered')
  })
  canvas.addEventListener('webglcontextrestored', onRestore)

  return (bounds, progress, kind, compact) => {
    if (context.isContextLost()) return
    const pixelRatio = Math.min(devicePixelRatio, 1.1, Math.sqrt(180000 / (bounds.width * bounds.height)))
    const width = Math.max(2, Math.round(bounds.width * pixelRatio))
    const height = Math.max(2, Math.round(bounds.height * pixelRatio))
    if (wall.width !== width || wall.height !== height) {
      wall.width = width
      wall.height = height
      renderer.setSize(width, height, false)
    }

    const halfWidth = fieldOfView * width / height
    const isCourses = kind === 'courses'
    const light = kind === 'signup'
    const quiet = light || kind === 'register'
    const pair = makeWingPair({
      x: halfWidth * (compact ? .25 : .23),
      y: fieldOfView * (compact ? .14 : .10),
      size: Math.min(halfWidth * (compact ? .37 : .33), compact ? .46 : .77) * (quiet ? .79 : 1),
      progress, compact, course: isCourses,
      cuts: isCourses ? 3 : 0,
      seam: isCourses ? lerp(.054, .024, progress) : 0,
    })
    drawBackdrop(wallContext, width, height, pair, { isCourses, compact, light, quiet })
    texture.needsUpdate = true

    const cauchy = lerp(.018, .035, pair.phase.open)
    uniforms.uRes.value.set(width, height)
    uniforms.uTime.value = progress * 2
    applyWingPair(uniforms, pair)
    uniforms.uDark.value = light ? .16 : .58
    uniforms.uCaustic.value = quiet ? .30 : .55
    uniforms.uA.value = index - cauchy / (.5876 * .5876)
    uniforms.uB.value = cauchy
    uniforms.uDn.value = cauchy * 1.91
    renderer.render(scene, camera)
    canvas.classList.add('is-rendered')
  }
}

const canvas = document.querySelector('.inner-prism, .quiet-prism')
const intro = canvas.closest('[data-optic-anchor]')
const continuation = document.querySelector('[data-optic-continuation]')
const spill = continuation?.querySelector('.inner-optics')
const kind = intro.dataset.opticAnchor
const quiet = canvas.classList.contains('quiet-prism')
let frame = 0
let glass
let signature = ''

function visible(bounds) {
  return bounds.width && bounds.height && bounds.bottom > 0 && bounds.top < innerHeight
}

function render() {
  frame = 0
  const bounds = canvas.getBoundingClientRect()
  if (visible(bounds)) {
    const compact = compactLayout.matches
    const scrollProgress = clamp(scrollY / Math.min(140, bounds.height * (compact ? .50 : .58)), 0, 1)
    const progress = motion.matches ? .55 : quiet ? lerp(.32, .59, scrollProgress) : scrollProgress
    const step = Math.round(progress * 90) / 90
    const next = [step, bounds.width, bounds.height, compact, devicePixelRatio].join(':')
    if (next !== signature) {
      signature = next
      glass?.(bounds, step, kind, compact)
    }
  }

  const section = continuation?.getBoundingClientRect()
  if (section && visible(section)) {
    const progress = motion.matches ? .55
      : clamp((innerHeight - section.top) / Math.min(section.height, innerHeight * .85), 0, 1)
    spill.style.setProperty('--spill-shift', lerp(-29, 24, progress).toFixed(1) + 'px')
    spill.style.setProperty('--spill-power', lerp(.62, 1, progress).toFixed(2))
  }
}

function schedule() {
  if (!frame && !document.hidden) frame = requestAnimationFrame(render)
}

try {
  glass = createGlass(canvas, () => {
    signature = ''
    schedule()
  })
} catch {
  canvas.classList.remove('is-rendered')
}
const visibility = new IntersectionObserver(schedule)
visibility.observe(canvas)
if (continuation) visibility.observe(continuation)
const resize = new ResizeObserver(schedule)
resize.observe(canvas)
window.addEventListener('scroll', schedule, { passive: true })
window.addEventListener('resize', schedule)
document.addEventListener('visibilitychange', schedule)
motion.addEventListener('change', schedule)
schedule()
