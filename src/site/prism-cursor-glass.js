import * as THREE from './vendor/three/three.module.min.js'
import { applyWingPair, makeWingPair, vertexShader, wingShader, wingUniforms } from './prism-wings.js?v=2'

const cursorShader = wingShader.slice(0, wingShader.indexOf('  if(hit){'))
  .replace('vec3 col = mix(trans, env(R), F);', 'vec3 col = mix(trans, env(R), F + (1. - F) * .09);') + `
  if (!hit) discard;
  vec3 glass = shadeGlass(ro + rd * t, rd);
  fragColor = vec4(clamp(glass, 0., 1.), .92);
}
`

function makeLightCard() {
  const card = document.createElement('canvas')
  card.width = 96
  card.height = 64
  const context = card.getContext('2d')
  const light = context.createLinearGradient(7, 4, 71, 64)
  light.addColorStop(0, '#181126')
  light.addColorStop(.31, '#574585')
  light.addColorStop(.38, '#9d8bd1')
  light.addColorStop(.46, '#f0f5ff')
  light.addColorStop(.55, '#645080')
  light.addColorStop(.66, '#392c58')
  light.addColorStop(.78, '#aed2ef')
  light.addColorStop(.84, '#cce8f8')
  light.addColorStop(1, '#211737')
  context.fillStyle = light
  context.fillRect(0, 0, card.width, card.height)
  const texture = new THREE.CanvasTexture(card)
  texture.minFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  return texture
}

export function createCursorGlass(canvas) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'low-power' })
  if (!context) return null
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true })
  let shaderFailed = false
  renderer.debug.onShaderError = () => { shaderFailed = true }
  canvas.addEventListener('webglcontextrestored', () => { shaderFailed = false })
  const scene = new THREE.Scene()
  const camera = new THREE.Camera()
  const texture = makeLightCard()
  const index = 1.53
  const dispersion = .027
  const geometry = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  const uniforms = {
    ...wingUniforms(),
    uRes: { value: new THREE.Vector2() },
    uTexA: { value: texture },
    uTexB: { value: texture },
    uMix: { value: 0 },
    uA: { value: index - dispersion / (.5876 * .5876) },
    uB: { value: dispersion },
    uN: { value: index },
    uAbs: { value: new THREE.Vector3(.024, .020, .016) },
    uDark: { value: .39 },
  }
  const material = new THREE.RawShaderMaterial({
    uniforms, vertexShader, fragmentShader: cursorShader, glslVersion: THREE.GLSL3,
    transparent: true, depthTest: false, depthWrite: false,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  scene.add(mesh)
  renderer.setClearColor(0, 0)

  const pair = makeWingPair({ x: 0, y: 0, size: .84, progress: .66, compact: true })
  const { lead, peer } = pair
  const angles = new THREE.Euler(0, 0, 0, 'ZYX')

  return {
    draw({ bank, pitch, spread, lift, ripple, dock }) {
      if (shaderFailed || context.isContextLost()) return false
      const ratio = Math.min(Math.max(devicePixelRatio, 1.35), 1.6)
      const width = Math.round(canvas.clientWidth * ratio)
      const height = Math.round(canvas.clientHeight * ratio)
      if (!width || !height) return false
      if (canvas.width !== width || canvas.height !== height) {
        renderer.setSize(width, height, false)
        uniforms.uRes.value.set(width, height)
      }
      lead.center.set(-.80 - spread * .26 + bank * .11, -.06 + lift * .19 - bank * .20, .12 - bank * .20)
      peer.center.set(.68 + spread * .23 + bank * .11, .12 - ripple * .17 + bank * .24, -.07 + bank * .22)
      lead.rotation.setFromEuler(angles.set(
        .42 + pitch * .56 + ripple * .35,
        -.30 + bank * .77 - lift * .18,
        -.24 - spread * .43 + bank * .27 + ripple * .18,
      ))
      peer.rotation.setFromEuler(angles.set(
        -.36 + pitch * .42 - lift * .41,
        .47 + bank * .68 + ripple * .22,
        .37 + spread * .41 + bank * .20 - lift * .20,
      ))
      lead.fold = .34 + spread * .36 + .09 * ripple
      peer.fold = .52 + spread * .25 + .11 * lift
      pair.phase.returned = .28 + .24 * ripple + .12 * dock
      applyWingPair(uniforms, pair)
      renderer.render(scene, camera)
      return !shaderFailed
    },
  }
}
