import * as THREE from './vendor/three/three.module.min.js'

const art = document.querySelector('.prism-art')
const hero = art.closest('.hero')
const poster = document.querySelector('.prism-poster')
const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
const desktop = window.matchMedia('(min-width: 761px)')
const { clamp, lerp, smoothstep, degToRad } = THREE.MathUtils

const foldProfile = [
  [-3.25, -.08, .15], [-2.02, -.91, -.20], [.89, -.84, -.32],
  [3.14, .16, .08], [1.90, .63, -.13], [-.88, .98, -.31],
]

function createFold(scene, palette, behind) {
  const face = foldProfile.map(([x, y, z]) => new THREE.Vector3(x, y, z))
  const back = face.map(({ x, y, z }) => new THREE.Vector3(x, y, z - .22))
  const points = [...face, ...back]
  const faces = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]]
  const triangles = faces.flatMap(([a, b, c]) => [a, b, c, c + 6, b + 6, a + 6])
  const edges = []
  const edgeColors = []
  const edgePalette = palette.edges.map(color => new THREE.Color(color))

  for (let from = 0; from < face.length; from++) {
    const to = (from + 1) % face.length
    triangles.push(from, from + 6, to, to, from + 6, to + 6)
    edges.push(face[from], face[to])
    edgeColors.push(...edgePalette[from % 3], ...edgePalette[to % 3])
  }
  edges.push(face[0], face[3])
  edgeColors.push(...edgePalette[1], ...edgePalette[0])

  const geometry = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(triangles.flatMap(index => [...points[index]]), 3))
  geometry.computeVertexNormals()

  const material = createRefractionMaterial(palette, behind)
  const edgeGeometry = new THREE.BufferGeometry()
    .setFromPoints(edges)
    .setAttribute('color', new THREE.Float32BufferAttribute(edgeColors, 3))
  const edgeMaterial = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    opacity: .6,
  })
  const group = new THREE.Group()
  group.add(new THREE.Mesh(geometry, material), new THREE.LineSegments(edgeGeometry, edgeMaterial))
  scene.add(group)
  return { group, material, edgeMaterial }
}

function createRefractionMaterial(palette, behind) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBehind: { value: behind },
      uTint: { value: new THREE.Vector3(...palette.tint) },
      uAspect: { value: 1 },
      uBend: { value: .29 },
      uDispersion: { value: .12 },
    },
    vertexShader: [
      'varying vec3 vNormal;',
      'varying vec4 vClip;',
      'varying vec2 vFold;',
      'void main() {',
      '  vNormal = normalize(normalMatrix * normal);',
      '  vFold = position.xy;',
      '  vClip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '  gl_Position = vClip;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D uBehind;',
      'uniform vec3 uTint;',
      'uniform float uAspect;',
      'uniform float uBend;',
      'uniform float uDispersion;',
      'varying vec3 vNormal;',
      'varying vec4 vClip;',
      'varying vec2 vFold;',
      'vec2 refractedUv(vec2 uv, vec3 n, float ior) {',
      '  vec3 ray = refract(vec3(0.0, 0.0, -1.0), n, 1.0 / ior);',
      '  vec2 offset = ray.xy / max(.55, abs(ray.z));',
      '  return clamp(uv + offset * vec2(1.0 / uAspect, 1.0) * uBend, .002, .998);',
      '}',
      'void main() {',
      '  vec3 n = normalize(vNormal);',
      '  vec2 uv = (vClip.xy / vClip.w) * .5 + .5;',
      '  vec3 light = vec3(',
      '    texture2D(uBehind, refractedUv(uv, n, 1.49 - uDispersion)).r,',
      '    texture2D(uBehind, refractedUv(uv, n, 1.49)).g,',
      '    texture2D(uBehind, refractedUv(uv, n, 1.49 + uDispersion)).b',
      '  );',
      '  float grazing = pow(1.0 - clamp(n.z, 0.0, 1.0), 2.4);',
      '  float topLight = pow(max(0.0, dot(n, normalize(vec3(-.34, .43, 1.0)))), 19.0);',
      '  float sideLight = pow(max(0.0, dot(n, normalize(vec3(.32, -.32, 1.0)))), 24.0);',
      '  float fade = .45 + .55 * exp(-vFold.x * vFold.x * .12);',
      '  vec3 col = light * uTint * (1.0 - grazing * .36);',
      '  col += vec3(.105, .061, .195) * topLight * fade;',
      '  col += vec3(.027, .037, .105) * sideLight * fade;',
      '  col += vec3(.13, .073, .26) * grazing;',
      '  gl_FragColor = vec4(col, 1.0);',
      '  #include <tonemapping_fragment>',
      '  #include <colorspace_fragment>',
      '}',
    ].join('\n'),
  })
}

function createBackdrop(scene) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uCharge: { value: 0 },
      uShift: { value: 0 },
    },
    vertexShader: [
      'varying vec2 vUv;',
      'void main() {',
      '  vUv = uv;',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform float uCharge;',
      'uniform float uShift;',
      'varying vec2 vUv;',
      'float beam(float distance, float width) {',
      '  float x = distance / width;',
      '  return exp(-x * x);',
      '}',
      'void main() {',
      '  vec2 p = (vUv - .5) * 2.0;',
      '  float halo = exp(-dot(p * vec2(.95, 1.3), p * vec2(.95, 1.3)) * 5.0);',
      '  float bounds = exp(-dot(p * vec2(1.12, .75), p * vec2(1.12, .75)) * 3.4);',
      '  float wave = p.y - p.x * .40 - .08 - .075 * sin(p.x * 4.3 + .65) + .12 * uShift;',
      '  float trail = p.y + p.x * .50 + .16 + .055 * cos(p.x * 4.8) - .10 * uShift;',
      '  float violet = beam(wave, .115) * .19 + beam(wave, .005) * .42;',
      '  violet += beam(wave + .048, .0045) * .125 + beam(wave - .066, .0035) * .09;',
      '  float blue = beam(trail, .09) * .070 + beam(trail, .005) * .245;',
      '  blue += beam(trail + .040, .004) * .065;',
      '  vec3 color = vec3(.003, .002, .006) + vec3(.048, .016, .11) * halo;',
      '  color += vec3(.75, .26, 1.12) * violet * bounds * (.86 + .58 * uCharge);',
      '  color += vec3(.23, .36, 1.0) * blue * bounds;',
      '  gl_FragColor = vec4(color, 1.0);',
      '  #include <tonemapping_fragment>',
      '  #include <colorspace_fragment>',
      '}',
    ].join('\n'),
  })
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(13, 7.8), material)
  backdrop.position.z = -3
  scene.add(backdrop)
  return material.uniforms
}

function createGlint(scene) {
  const material = new THREE.ShaderMaterial({
    uniforms: { uIntensity: { value: 0 } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: [
      'varying vec2 vUv;',
      'void main() {',
      '  vUv = uv;',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform float uIntensity;',
      'varying vec2 vUv;',
      'void main() {',
      '  vec2 p = abs(vUv - .5) * 2.0;',
      '  float falloff = (1.0 - smoothstep(.06, 1.0, p.x));',
      '  float core = exp(-p.y * p.y * 380.0) * falloff;',
      '  float glow = exp(-p.y * p.y * 15.0) * falloff * falloff;',
      '  vec3 color = mix(vec3(.59, .25, 1.0), vec3(.96, .85, 1.0), core);',
      '  gl_FragColor = vec4(color, (core * .92 + glow * .34) * uIntensity);',
      '}',
    ].join('\n'),
  })
  const glint = new THREE.Mesh(new THREE.PlaneGeometry(3.5, .68), material)
  glint.position.set(.22, .05, 1.3)
  glint.rotation.z = degToRad(27)
  glint.renderOrder = 5
  scene.add(glint)
  return glint
}

function startPrism() {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { alpha: false, antialias: true })
  if (!context) return

  canvas.className = 'prism-canvas'
  art.append(canvas)

  const renderer = new THREE.WebGLRenderer({ canvas, context })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#0a0b10')
  const camera = new THREE.OrthographicCamera()
  camera.position.z = 12
  const type = renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType
  const backgroundLayer = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false })
  const rearLayer = new THREE.WebGLRenderTarget(1, 1, { type })
  const front = createFold(scene, {
    tint: [.88, .78, 1.03],
    edges: ['#ad8aff', '#e3d3ff', '#7855bb'],
  }, rearLayer.texture)
  const rear = createFold(scene, {
    tint: [.81, .77, 1.0],
    edges: ['#9474eb', '#8258d9', '#c3b4ff'],
  }, backgroundLayer.texture)
  const frontBounds = new THREE.Box3()
  const rearBounds = new THREE.Box3()
  const backdrop = createBackdrop(scene)
  const glint = createGlint(scene)
  let frame = 0
  let width = 0
  let height = 0

  function render() {
    frame = 0
    const heroRect = hero.getBoundingClientRect()
    const artRect = art.getBoundingClientRect()
    const progress = clamp(window.scrollY / (heroRect.height * .65), 0, 1)
    const converge = smoothstep(progress, .03, .68)
    const release = smoothstep(progress, .64, 1)
    const energy = smoothstep(progress, .10, .58) * (1 - release * .82)
    const handoff = 1 - smoothstep(poster.getBoundingClientRect().top / innerHeight, .37, .98)
    poster.style.setProperty('--prism-handoff', handoff.toFixed(3))
    if (
      motion.matches || desktop.matches || artRect.bottom < 0 || artRect.top > innerHeight
      || artRect.width === 0 || artRect.height === 0 || context.isContextLost()
    ) return

    const nextWidth = Math.round(artRect.width)
    const nextHeight = Math.round(artRect.height)
    if (nextWidth !== width || nextHeight !== height) {
      width = nextWidth
      height = nextHeight
      const aspect = width / height
      const halfHeight = Math.max(2.85, 3.8 / aspect)
      camera.left = -halfHeight * aspect
      camera.right = halfHeight * aspect
      camera.top = halfHeight
      camera.bottom = -halfHeight
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
      const layerScale = renderer.getPixelRatio() * .84
      const layerWidth = Math.max(1, Math.round(width * layerScale))
      const layerHeight = Math.max(1, Math.round(height * layerScale))
      backgroundLayer.setSize(layerWidth, layerHeight)
      rearLayer.setSize(layerWidth, layerHeight)
      front.material.uniforms.uAspect.value = aspect
      rear.material.uniforms.uAspect.value = aspect
    }

    const follow = (height > 440 ? -.84 : -.16) * converge
    front.group.position.set(lerp(-.52, .09, converge), lerp(-.71, .04, converge) + follow, 0)
    front.group.rotation.set(.13 - converge * .23, -.22 + converge * .39, degToRad(34 - converge * 9))
    rear.group.position.set(lerp(.66, .08, converge), lerp(.82, -.04, converge) + follow, -.68)
    rear.group.rotation.set(-.34 + converge * .24, .22 - converge * .54, degToRad(-25 + converge * 9))
    rear.group.scale.set(.94, .85, 1)
    // Keep the complete rotated volumes apart even when their silhouettes overlap.
    frontBounds.setFromObject(front.group, true)
    rearBounds.setFromObject(rear.group, true)
    front.group.position.z = Math.max(.76, rearBounds.max.z - frontBounds.min.z + .24)

    front.material.uniforms.uDispersion.value = .10 + energy * .17
    rear.material.uniforms.uDispersion.value = .08 + energy * .13
    front.material.uniforms.uBend.value = .29 + energy * .05
    rear.material.uniforms.uBend.value = .26 + energy * .04
    front.edgeMaterial.opacity = .50 + energy * .36
    rear.edgeMaterial.opacity = .34 + energy * .28
    backdrop.uCharge.value = energy
    backdrop.uShift.value = progress
    glint.position.y = .05 + follow
    glint.material.uniforms.uIntensity.value = .78 * energy
    // Sample only the layers behind each fold, never its own surface.
    front.group.visible = false
    rear.group.visible = false
    glint.visible = false
    renderer.setRenderTarget(backgroundLayer)
    renderer.render(scene, camera)

    rear.group.visible = true
    renderer.setRenderTarget(rearLayer)
    renderer.render(scene, camera)

    front.group.visible = true
    glint.visible = true
    renderer.setRenderTarget(null)
    renderer.render(scene, camera)
    art.classList.add('prism-art--rendered')
  }

  function scheduleRender() {
    if (frame === 0) frame = requestAnimationFrame(render)
  }

  canvas.addEventListener('webglcontextlost', () => art.classList.remove('prism-art--rendered'))
  canvas.addEventListener('webglcontextrestored', scheduleRender)
  motion.addEventListener('change', () => {
    art.classList.remove('prism-art--rendered')
    scheduleRender()
  })
  window.addEventListener('scroll', scheduleRender, { passive: true })
  new ResizeObserver(scheduleRender).observe(art)
  scheduleRender()
}

function startCompactPrism() {
  if (!motion.matches && !desktop.matches) {
    desktop.removeEventListener('change', startCompactPrism)
    motion.removeEventListener('change', startCompactPrism)
    startPrism()
  }
}

desktop.addEventListener('change', startCompactPrism)
motion.addEventListener('change', startCompactPrism)
startCompactPrism()
