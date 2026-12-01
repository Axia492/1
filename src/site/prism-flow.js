import * as THREE from './vendor/three/three.module.min.js'
import { fieldOfView, project } from './prism-wings.js?v=2'
import { createGlassStage, paintGlassLight, poseGlass, setGlassLight } from './prism-shards.js?v=6'
import { drawRelay, makeRelayPaths } from './prism-relay.js?v=2'
import { prismStops, samplePrismSequence } from './desktop/prism-sequence.js'

const desktopLighting = {
  dark: 1, lightAngle: .17, wall: ['#101626', '#221b36', '#38294e'],
}

const scenes = {
  hackathon: {
    x: .70, size: .53, dark: 1, lightAngle: -.25, offsetY: 28,
    compact: { x: .66, y: .22, size: .25 },
    wall: ['#080a15', '#111024', '#30204a'],
  },
  courses: {
    x: .72, size: .57, dark: 1, lightAngle: -.30, offsetY: 19,
    compact: { x: .70, y: .17, size: .27 },
    wall: ['#050711', '#100f23', '#252247'],
  },
  interlude: {
    x: .50, size: .83, dark: 1, lightAngle: -.37, offsetY: 9,
    compact: { x: .68, y: .37, size: .28 },
    wall: ['#22162f', '#0c0b17', '#352258'],
  },
  calendar: {
    x: .75, size: .55, dark: 1, lightAngle: .15, offsetY: 28,
    compact: { x: .69, y: .22, size: .29 },
    wall: ['#080b17', '#101329', '#28224a'],
  },
  faq: {
    x: .245, size: .415, dark: 1, lightAngle: -.16, offsetY: 227,
    compact: { x: .72, y: .23, size: .28 },
    wall: ['#090b18', '#151128', '#2a2045'],
  },
  footer: {
    x: .635, size: .83, dark: 1, lightAngle: .17, offsetY: 28,
    compact: { x: .62, y: .46, size: .40 },
    wall: ['#0c0c13', '#231a33', '#40295e'],
  },
}

const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
const desktop = window.matchMedia('(min-width: 761px)')
const { clamp, lerp, smoothstep } = THREE.MathUtils

const wingCheckpoints = [
  [0, 0], [.16, .10], [.34, .22], [.55, .45],
  [.76, .64], [.88, .76], [1, 1],
]

function betweenCheckpoints(index, progress) {
  const [startGrowth, startOpen] = wingCheckpoints[index]
  const [endGrowth, endOpen] = wingCheckpoints[index + 1]
  const isFinale = index === wingCheckpoints.length - 2
  const eased = smoothstep(progress, isFinale ? .32 : 0, 1)
  return { growth: lerp(startGrowth, endGrowth, eased), open: lerp(startOpen, endOpen, eased) }
}

function wingProgressAtScroll(scenes, viewportHeight) {
  const readingLine = Math.min(viewportHeight * .63, 610)
  const last = scenes.length - 1
  const footer = scenes[last].rect
  const bottom = footer.bottom - viewportHeight
  if (bottom <= .5) return scenes.length

  // Each active window ends while the current artwork can still be seen.
  const finaleTravel = Math.min(footer.height * .94, viewportHeight * .37)
  const starts = scenes.map(({ rect }, index) => index === last
    ? bottom - finaleTravel
    : Math.min(rect.top - readingLine, bottom - finaleTravel - (last - index)))

  let active = scenes.findIndex((_, index) => index < last && starts[index + 1] > 0)
  if (active === -1) active = last
  const rect = scenes[active].rect
  const duration = active === last - 1
    ? Math.min(viewportHeight * .66, rect.height * .92)
    : Math.min(viewportHeight * .34, rect.height * .56)
  const end = active === last ? bottom : Math.min(starts[active + 1], starts[active] + duration)
  const phase = Math.round(clamp(-starts[active] / Math.max(1, end - starts[active]), 0, 1) * 240) / 240
  return active + phase
}

function paintStage(canvas, preset, compact, floorLine, lightOffset) {
  const context = canvas.getContext('2d')
  const { width, height } = canvas
  const focusX = width * (compact ? preset.compact.x : preset.x)
  const focusY = height * (preset.dark ? .39 : .25) + lightOffset
  const [left, middle, shadow] = preset.wall
  const wall = context.createLinearGradient(0, 0, width, height * .67)
  wall.addColorStop(0, left)
  wall.addColorStop(.56, middle)
  wall.addColorStop(1, shadow)
  context.fillStyle = wall
  context.fillRect(0, 0, width, height)

  const wash = context.createRadialGradient(focusX, focusY, 0, focusX, focusY, height * .78)
  wash.addColorStop(0, preset.dark ? 'rgba(131,139,198,.45)' : 'rgba(249,248,255,.88)')
  wash.addColorStop(1, 'rgba(240,230,255,0)')
  context.fillStyle = wash
  context.fillRect(0, 0, width, height)

  // The lit plate is sampled by the glass and visible in the backdrop.
  context.save()
  context.translate(focusX, focusY)
  context.rotate(preset.lightAngle)
  const strips = preset.dark
    ? [[-.16, .149, '131,145,216', .32], [-.04, .038, '232,236,255', .48], [.17, .078, '190,167,250', .50], [.032, .012, '226,215,255', .85], [.050, .007, '147,161,255', .65]]
    : [[-.17, .142, '246,250,255', .67], [.016, .048, '63,55,85', .32], [.093, .043, '245,249,255', .82], [.066, .013, '252,247,255', .98], [.086, .007, '163,139,216', .41]]
  for (const [offset, span, rgb, power] of strips) {
    const y = offset * height
    const radius = span * height
    const beam = context.createLinearGradient(0, y - radius, 0, y + radius)
    beam.addColorStop(0, 'rgba(' + rgb + ',0)')
    beam.addColorStop(.39, 'rgba(' + rgb + ',' + power * .72 + ')')
    beam.addColorStop(.54, 'rgba(' + rgb + ',' + power + ')')
    beam.addColorStop(1, 'rgba(' + rgb + ',0)')
    context.fillStyle = beam
    context.fillRect(-width * .49, y - radius, width * 1.31, radius * 2)
  }
  context.restore()

  const floor = context.createLinearGradient(0, floorLine, 0, height)
  floor.addColorStop(0, preset.dark ? 'rgba(59,48,84,.55)' : 'rgba(143,125,171,.35)')
  floor.addColorStop(.028, preset.dark ? 'rgba(140,137,197,.21)' : 'rgba(255,255,255,.32)')
  floor.addColorStop(.12, preset.dark ? 'rgba(39,34,63,.66)' : 'rgba(215,206,231,.40)')
  floor.addColorStop(1, preset.dark ? 'rgba(8,8,17,.89)' : 'rgba(188,174,207,.26)')
  context.fillStyle = floor
  context.fillRect(0, floorLine, width, height - floorLine)

  const fade = context.createLinearGradient(0, 0, width, 0)
  fade.addColorStop(0, left)
  fade.addColorStop(.28, left)
  fade.addColorStop(.65, 'rgba(224,213,239,0)')
  context.fillStyle = fade
  context.fillRect(0, 0, width, height)
}

function paintFaqLight(context, x, y, unit, phase, compact) {
  context.save()
  context.translate(x, y)
  context.scale(unit, unit)

  // A local violet backplate puts dark and bright bands behind the same glass volume.
  context.save()
  context.scale(3.05, 1.96)
  const plate = context.createRadialGradient(0, 0, .05, 0, 0, 1)
  plate.addColorStop(0, compact ? 'rgba(107,70,161,.76)' : 'rgba(81,47,133,.85)')
  plate.addColorStop(.50, 'rgba(109,72,160,.71)')
  plate.addColorStop(.77, 'rgba(141,106,187,.31)')
  plate.addColorStop(1, 'rgba(149,126,182,0)')
  context.fillStyle = plate
  context.fillRect(-1, -1, 2, 2)
  context.restore()

  context.translate(0, lerp(.73, -.47, phase))
  context.rotate(lerp(.22, -.35, phase))
  for (const [offset, thickness, color] of [
    [-.08, .30, '186,156,246'],
    [0, .088, '249,240,255'],
    [.20, .15, '151,174,247'],
  ]) {
    context.save()
    context.translate(0, offset)
    context.scale(2.65, thickness)
    const beam = context.createRadialGradient(0, 0, 0, 0, 0, 1)
    beam.addColorStop(0, 'rgba(' + color + ',.85)')
    beam.addColorStop(.52, 'rgba(' + color + ',.51)')
    beam.addColorStop(1, 'rgba(' + color + ',0)')
    context.fillStyle = beam
    context.fillRect(-1, -1, 2, 2)
    context.restore()
  }
  context.restore()
}

function paintRoute(canvas, paths, width, height, compact, strength) {
  const ratio = Math.min(1, Math.sqrt(320000 / (width * height)))
  const pixelsWide = Math.max(1, Math.round(width * ratio))
  const pixelsHigh = Math.max(1, Math.round(height * ratio))
  if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
    canvas.width = pixelsWide
    canvas.height = pixelsHigh
  }
  const context = canvas.getContext('2d')
  context.setTransform(pixelsWide / width, 0, 0, pixelsHigh / height, 0, 0)
  context.clearRect(0, 0, width, height)
  drawRelay(context, paths, compact, strength)
}

function createPlate() {
  const wall = document.createElement('canvas')
  wall.width = 1
  wall.height = 1
  const texture = new THREE.CanvasTexture(wall)
  texture.generateMipmaps = false
  texture.minFilter = THREE.LinearFilter
  return { wall, texture }
}

function softenPlate(context, width, height, x, y) {
  context.save()
  context.globalAlpha = 1
  context.globalCompositeOperation = 'destination-in'
  context.translate(x, y)
  context.scale(width * .58, height * .69)
  const mask = context.createRadialGradient(0, 0, .10, 0, 0, 1)
  mask.addColorStop(0, '#000')
  mask.addColorStop(.56, 'rgba(0,0,0,.73)')
  mask.addColorStop(1, 'transparent')
  context.fillStyle = mask
  context.fillRect(-2, -2, 4, 4)
  context.restore()
}

function layoutTop(element) {
  let top = 0
  // Use layout coordinates so that content reveal transforms cannot move a handoff.
  for (let node = element; node; node = node.offsetParent) top += node.offsetTop
  return top
}

function startPrismFlow() {
  const buffer = document.createElement('canvas')
  const context = buffer.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'high-performance' })
  if (!context) return

  const renderer = new THREE.WebGLRenderer({ canvas: buffer, context, alpha: true })
  renderer.setClearColor(0x000000, 0)
  const stage = createGlassStage()
  const continuousCanvas = document.createElement('canvas')
  continuousCanvas.className = 'desktop-prism-flow'
  continuousCanvas.setAttribute('aria-hidden', 'true')
  continuousCanvas.hidden = true
  const continuousOutput = continuousCanvas.getContext('2d')
  const continuousPlate = createPlate()
  let continuousSignature = ''
  document.body.prepend(continuousCanvas)

  const layers = []
  for (const section of document.querySelectorAll('[data-prism-scene]')) {
    const name = section.dataset.prismScene
    const art = section.querySelector('.prism-art')
    const route = document.createElement('canvas')
    route.className = 'prism-relay-canvas'
    route.setAttribute('aria-hidden', 'true')
    section.prepend(route)
    if (art) {
      layers.push({ name, section, route, art, signature: '' })
      continue
    }
    const canvas = document.createElement('canvas')
    const output = canvas.getContext('2d')
    if (!output) continue
    canvas.className = 'prism-flow-canvas'
    canvas.setAttribute('aria-hidden', 'true')
    route.after(canvas)
    layers.push({ name, section, route, canvas, output, ...createPlate(), preset: scenes[name], signature: '' })
  }

  const wingLayers = layers.filter(layer => !layer.art)
  function renderContinuous() {
    const { clientWidth: width, clientHeight: height, scrollHeight } = document.documentElement
    if (!continuousOutput || !width || !height) return
    const maxScroll = Math.max(0, scrollHeight - height)
    const scroll = clamp(scrollY, 0, maxScroll)
    const stops = prismStops(layers.map(({ section }) => layoutTop(section)), height, maxScroll)
    const pose = samplePrismSequence(stops, motion.matches ? 0 : scroll)
    const ratio = Math.min(devicePixelRatio, 1.15, Math.sqrt(950000 / (width * height)))
    const pixelsWide = Math.max(2, Math.round(width * ratio))
    const pixelsHigh = Math.max(2, Math.round(height * ratio))
    const signature = [width, height, pixelsWide, pixelsHigh, ...Object.values(pose)].join(':')
    if (continuousSignature === signature) return
    continuousSignature = signature

    const { wall, texture } = continuousPlate
    if (wall.width !== pixelsWide || wall.height !== pixelsHigh) {
      wall.width = continuousCanvas.width = pixelsWide
      wall.height = continuousCanvas.height = pixelsHigh
    }
    if (buffer.width !== pixelsWide || buffer.height !== pixelsHigh) renderer.setSize(pixelsWide, pixelsHigh, false)

    const halfWidth = fieldOfView * width / height
    const x = (pose.x * 2 - 1) * halfWidth
    const y = (1 - pose.y * 2) * fieldOfView
    const size = Math.min(.60, halfWidth * .36) * pose.scale
    const floor = y - size * lerp(1.90, 1.17, pose.growth)
    const floorLine = project(new THREE.Vector3(0, floor, -1), pixelsWide, pixelsHigh)[1]
    paintStage(wall, { ...desktopLighting, x: pose.x }, false, floorLine, (pose.y - .39) * pixelsHigh)
    const primary = project(new THREE.Vector3(x - size * .78, y + size * .06, .07), width, height)
    const peer = project(new THREE.Vector3(x + size * .70, y + size * .12, -.01), width, height)
    const paths = makeRelayPaths('courses', width, height, false, primary, peer, pose.open)
    poseGlass(stage, { x, y, size, floor, growth: pose.growth, open: pose.open,
      width, height, compact: false, continuous: true })
    setGlassLight(stage, texture, pixelsWide, pixelsHigh, desktopLighting.dark)
    const wallContext = wall.getContext('2d')
    wallContext.save()
    wallContext.scale(pixelsWide / width, pixelsHigh / height)
    drawRelay(wallContext, paths, false, .48)
    paintGlassLight(wallContext, stage, width, height, desktopLighting.dark)
    wallContext.restore()
    texture.needsUpdate = true
    renderer.render(stage.scene, stage.camera)

    continuousOutput.clearRect(0, 0, pixelsWide, pixelsHigh)
    continuousOutput.globalAlpha = pose.light * .66
    continuousOutput.drawImage(wall, 0, 0)
    softenPlate(continuousOutput, pixelsWide, pixelsHigh, pose.x * pixelsWide, pose.y * pixelsHigh)
    continuousOutput.globalAlpha = pose.light
    continuousOutput.drawImage(buffer, 0, 0)
    continuousCanvas.hidden = false
    document.body.classList.add('has-continuous-prism')
  }

  function hideContinuous() {
    continuousCanvas.hidden = true
    continuousSignature = ''
    document.body.classList.remove('has-continuous-prism')
  }

  let frame = 0
  function renderLayers() {
    frame = 0
    if (context.isContextLost()) return

    if (desktop.matches) {
      renderContinuous()
      return
    }
    if (!continuousCanvas.hidden) hideContinuous()
    const frames = layers.map(layer => ({ layer, rect: layer.section.getBoundingClientRect() }))
    const wingScenes = frames.filter(({ layer }) => !layer.art)
    const wingProgress = motion.matches || !wingScenes.length ? null : wingProgressAtScroll(wingScenes, innerHeight)
    for (const { layer, rect } of frames) {
      const { name, art, route, canvas, output, wall, texture, preset } = layer
      const compact = rect.width <= 760
      const width = Math.round(rect.width)
      const height = Math.round(rect.height)
      if (!width || !height || rect.bottom <= 0 || rect.top >= innerHeight) continue
      const stageHeight = Math.min(height, compact ? 370 : 510)
      const closing = name === 'footer'
      const travel = closing ? Math.min(height, Math.max(1, innerHeight - (compact ? 64 : 0))) : innerHeight + stageHeight
      const progress = motion.matches ? (name === 'footer' ? 1 : .54)
        : Math.round(clamp((innerHeight - rect.top) / travel, 0, 1) * 240) / 240
      if (art) {
        const bounds = art.getBoundingClientRect()
        const x = bounds.left - rect.left + bounds.width * .52
        const y = bounds.top - rect.top + bounds.height * lerp(.55, .64, progress)
        const signature = [width, height, x, y, progress].join(':')
        if (layer.signature !== signature) {
          const paths = makeRelayPaths(name, width, height, compact, [x, y], null, progress)
          paintRoute(route, paths, width, height, compact, .91)
          layer.signature = signature
        }
        continue
      }

      const ratio = Math.min(devicePixelRatio, 1.5, Math.sqrt(875000 / (width * stageHeight)))
      const pixelsWide = Math.max(2, Math.round(width * ratio))
      const pixelsHigh = Math.max(2, Math.round(stageHeight * ratio))
      const stageVisible = rect.top + stageHeight > 0
      const anchor = closing ? innerHeight - height : innerHeight * .21
      // Offset the scene inside the canvas so the UI and section bounds stay in normal flow.
      const parallax = motion.matches ? 0 : Math.round(clamp(
        (anchor - rect.top) * (compact ? .14 : .24),
        -stageHeight * .075,
        stageHeight * .14,
      ))
      // Hold each chapter at its shared entry or exit pose outside its scroll window.
      const chapter = wingLayers.indexOf(layer)
      const phase = wingProgress === null ? (closing ? 1 : .54) : clamp(wingProgress - chapter, 0, 1)
      const { growth, open } = betweenCheckpoints(chapter, phase)
      const signature = [width, height, stageHeight, pixelsWide, pixelsHigh, progress, parallax, growth, stageVisible].join(':')
      if (signature === layer.signature) continue

      const halfWidth = fieldOfView * width / stageHeight
      const mobilePose = compact ? preset.compact : null
      const startX = mobilePose?.x ?? preset.x
      const x = (startX + (open - .5) * .025) * width
      const centerY = closing ? stageHeight * .43 : Math.min(stageHeight * .45, 149)
      const y = (mobilePose ? stageHeight * mobilePose.y : centerY + (preset.offsetY ?? 0)) + parallax
      const worldX = (2 * x / width - 1) * halfWidth
      const worldY = (1 - 2 * y / stageHeight) * fieldOfView
      const size = Math.min(mobilePose?.size ?? preset.size, halfWidth * (compact ? .43 : .48))
      const floor = worldY - size * lerp(compact ? 2.06 : 2.25, 1.16, smoothstep(growth, 0, .82))
      const primary = project(new THREE.Vector3(worldX - size * .78, worldY + size * .06, .07), width, stageHeight)
      const peer = project(new THREE.Vector3(worldX + size * .70, worldY + size * .12, -.01), width, stageHeight)
      const paths = makeRelayPaths(name, width, height, compact, primary, peer, progress)
      paintRoute(route, paths, width, height, compact, .72)
      layer.signature = signature
      if (!stageVisible) continue

      if (wall.width !== pixelsWide || wall.height !== pixelsHigh) {
        wall.width = pixelsWide
        wall.height = pixelsHigh
      }
      const floorLine = project(new THREE.Vector3(0, floor, -1), pixelsWide, pixelsHigh)[1]
      paintStage(wall, preset, compact, floorLine, parallax * pixelsHigh / stageHeight * .72)
      const wallContext = wall.getContext('2d')
      if (name === 'faq') {
        const sweep = motion.matches ? .52 : smoothstep(progress, .30, .82)
        paintFaqLight(wallContext, x * pixelsWide / width, y * pixelsHigh / stageHeight,
          size * pixelsHigh / (2 * fieldOfView), sweep, compact)
      }
      poseGlass(stage, { x: worldX, y: worldY, size, growth, open, compact, width, height: stageHeight, floor })
      setGlassLight(stage, texture, pixelsWide, pixelsHigh, preset.dark)
      wallContext.save()
      wallContext.scale(pixelsWide / width, pixelsHigh / stageHeight)
      drawRelay(wallContext, paths, compact, preset.dark ? .75 : .60)
      paintGlassLight(wallContext, stage, width, stageHeight, preset.dark)
      wallContext.restore()
      texture.needsUpdate = true
      if (buffer.width !== pixelsWide || buffer.height !== pixelsHigh) renderer.setSize(pixelsWide, pixelsHigh, false)

      renderer.render(stage.scene, stage.camera)

      if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
        canvas.width = pixelsWide
        canvas.height = pixelsHigh
      }
      canvas.style.height = stageHeight + 'px'
      canvas.classList.toggle('prism-flow-fade', stageHeight < height)
      output.drawImage(wall, 0, 0)
      output.drawImage(buffer, 0, 0)
    }
  }

  function scheduleRender() {
    if (!frame) frame = requestAnimationFrame(renderLayers)
  }

  buffer.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    hideContinuous()
    for (const { canvas, output } of layers) {
      if (output) output.clearRect(0, 0, canvas.width, canvas.height)
    }
  })
  buffer.addEventListener('webglcontextrestored', () => {
    for (const layer of layers) layer.signature = ''
    scheduleRender()
  })
  const resizeObserver = new ResizeObserver(scheduleRender)
  for (const { section, art } of layers) {
    resizeObserver.observe(section)
    if (art) resizeObserver.observe(art)
  }
  window.addEventListener('scroll', scheduleRender, { passive: true })
  window.addEventListener('resize', scheduleRender)
  motion.addEventListener('change', scheduleRender)
  scheduleRender()
}

startPrismFlow()
