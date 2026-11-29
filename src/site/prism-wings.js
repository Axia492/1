import * as THREE from './vendor/three/three.module.min.js'
import { fragmentShader, vertexShader } from './vendor/dispersion/optics.js'

export { vertexShader }
export const fieldOfView = 4 * .31530734

const { lerp, smoothstep } = THREE.MathUtils
const rotationMatrix = new THREE.Matrix4()
const wingOutline = [[-.86, 0], [-.32, -.26], [.35, -.21], [1.03, 0], [.06, .37]]
const feathers = [
  [[-.41, -.33], [-.22, -.46], [.39, -.49], [.96, -.35], [.26, -.31]],
  [[-.46, -.51], [-.29, -.65], [.27, -.68], [.76, -.53], [.16, -.51]],
  [[-.49, -.70], [-.36, -.82], [.15, -.86], [.59, -.71], [.06, -.70]],
  [[-.52, -.88], [-.39, -1.01], [-.02, -1.05], [.41, -.90], [-.07, -.88]],
]
const wingDepth = .088
const wingTaper = .023
const featherDepth = .066
const featherTaper = .018
const ridgeSlope = .047

function profile(name, outline) {
  const planes = outline.map(([x, y], i) => {
    const [nextX, nextY] = outline[(i + 1) % outline.length]
    const length = Math.hypot(nextX - x, nextY - y)
    const nx = (nextY - y) / length
    const ny = (x - nextX) / length
    return 'dot(p,vec2(' + nx.toFixed(6) + ',' + ny.toFixed(6) + '))+' + (-nx * x - ny * y).toFixed(6)
  })
  return 'float ' + name + '(vec2 p) { return ' + planes.reduce((a, b) => 'max(' + a + ',' + b + ')') + '; }'
}

const featherProfiles = feathers.map((outline, index) => profile('feather' + index, outline)).join('\n')
const featherSteps = feathers.map((outline, index) => {
  const root = Math.min(...outline.map(([x]) => x))
  const tip = Math.max(...outline.map(([x]) => x))
  const crease = lerp(root, tip, .67)
  return `
  if (uFeathers > ${index.toFixed(1)}) {
    float grow = clamp(uFeathers - ${index.toFixed(1)}, 0., 1.);
    float blade = feather${index}(q.xy);
    blade = max(blade, q.x - mix(${root.toFixed(3)}, ${tip.toFixed(3)}, grow));
    blade = max(blade, .011 - abs(q.x - ${crease.toFixed(3)} + .46 * (q.y - ${outline[0][1].toFixed(3)})));
    wing = min(wing, smax(blade, featherFace, .014));
  }
  `
}).join('\n')

const wingDistance = `
uniform mat3 uWingFrame;
uniform mat3 uPeerFrame;
uniform vec2 uFold;
uniform vec2 uFractures;
uniform float uFeathers;
uniform vec3 uReturnPoint;
uniform float uReturn;

${profile('wingProfile', wingOutline)}
${featherProfiles}

float foldedWing(vec3 q, float fold) {
  float ridge = ${ridgeSlope} * q.x - fold * abs(q.y);
  float halfDepth = ${wingDepth} - ${wingTaper} * q.x;
  float faces = (abs(q.z - ridge) - halfDepth) * .81;
  float wing = smax(wingProfile(q.xy), faces, .018);

  if (uFractures.x > 0.) {
    float seam = abs(.936 * q.x + .352 * q.y + .405);
    if (uFractures.x > 1.) seam = min(seam, abs(.926 * q.x - .377 * q.y + .045));
    if (uFractures.x > 2.) seam = min(seam, abs(.954 * q.x + .300 * q.y - .272));
    if (uFractures.x > 3.) seam = min(seam, abs(.907 * q.x - .421 * q.y - .585));
    wing = max(wing, uFractures.y - seam);
  }

  if (uFeathers > 0.) {
    float featherRidge = ${ridgeSlope} * q.x - fold * abs(q.y) * .29;
    float featherFace = (abs(q.z - featherRidge) - (${featherDepth} - ${featherTaper} * q.x)) * .92;
    ${featherSteps}
  }
  return wing;
}

float map(vec3 p) {
  vec3 lead = uWingFrame * (p - uObj) / uS;
  lead.x *= -1.;
  vec3 peer = uPeerFrame * (p - uSat) / uSatR;
  return min(foldedWing(lead, uFold.x) * uS, foldedWing(peer, uFold.y) * uSatR);
}
`

// Keep Dispersion's ray marching, exit refraction and spectral sampling.
export const wingShader = fragmentShader
  .replace(/float map\(vec3 p\)\{[^}]+\}/, wingDistance)
  .replace('uSatR+0.3*uS', '1.25*uSatR')
  .replace('dd2<uSatR+0.35*uS', 'dd2<1.35*uSatR')
  .replace('cs *= 1. - 0.16*occl - 0.30*ring;', 'cs *= 1. - 0.11*occl - 0.17*ring;')
  .replace('col += pow(max(dot(R,L),0.),90.)*1.6', 'col += pow(max(dot(R,L),0.),90.)*.68')
  .replace('vec3 col = mix(trans, env(R), F);', `
    vec3 col = mix(trans, env(R), F);
    vec3 ripple = (P - uReturnPoint) / uS;
    ripple.yz *= vec2(1.3, 1.5);
    float returnedLight = exp(-dot(ripple, ripple) * 23.) * uReturn;
    col += vec3(.29, .16, .50) * returnedLight;
  `)

export function wingPoint(wing, x, y, face = 0, feather = false) {
  const fold = feather ? wing.fold * .29 : wing.fold
  const depth = feather ? featherDepth - featherTaper * x : wingDepth - wingTaper * x
  const z = ridgeSlope * x - fold * Math.abs(y) + face * depth
  return new THREE.Vector3(x * wing.side, y, z).multiplyScalar(wing.size)
    .applyQuaternion(wing.rotation).add(wing.center)
}

function makeWing({ x, y, z, size, fold, side, tilt, yaw, roll, gap, feathered }) {
  const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, roll, 'ZYX'))
  const wing = { center: new THREE.Vector3(0, y, z), rotation, size, fold, side }
  let limit = -Infinity
  const split = x * side + gap * .5
  const outlines = feathered ? [wingOutline, ...feathers] : [wingOutline]
  for (const [index, outline] of outlines.entries()) {
    for (const [px, py] of outline) {
      for (const face of [-1, 1]) {
        const point = wingPoint(wing, px, py, face, index > 0)
        const projectedSplit = split * (1 - point.z / 4)
        const boundary = feathered ? Math.max(split, projectedSplit) : split
        limit = Math.max(limit, boundary - point.x * side)
      }
    }
  }
  // Keep the volumes apart and give the fuller silhouettes a gap in perspective.
  wing.center.x = side * limit
  return wing
}

export function makeWingPair({ x, y, size, progress, compact, course = false, cuts = 0, seam = 0, plume = 0 }) {
  const gap = size * .11
  const swing = compact ? .81 : 1
  const feathered = plume > 0
  const phase = {
    open: smoothstep(progress, .02, .74),
    returned: smoothstep(progress, .55, 1),
  }
  const lead = makeWing({
    x, y: y + size * .035, z: .10, size, side: -1, gap, feathered,
    tilt: lerp(.18, .44, phase.returned * swing),
    yaw: lerp(-.18, -.07, phase.returned),
    roll: lerp(-.29, -.49, phase.returned * swing),
    fold: lerp(.35, .48, phase.returned),
  })
  const peer = makeWing({
    x, y: y - size * .08, z: -.12, size: size * .78, side: 1, gap, feathered,
    tilt: lerp(-.34, .14, phase.open * swing),
    yaw: lerp(.75, .14, phase.open * swing),
    roll: lerp(.21, course ? .58 : .49, phase.open * swing),
    fold: lerp(.70, .39, phase.open),
  })
  return { lead, peer, phase, cuts, seam, plume }
}

export function project(point, width, height) {
  const pixels = height * .5 / (fieldOfView * (1 - point.z / 4))
  return [width * .5 + point.x * pixels, height * .5 - point.y * pixels]
}

export function wingUniforms() {
  return {
    uObj: { value: new THREE.Vector3() },
    uS: { value: 1 },
    uWingFrame: { value: new THREE.Matrix3() },
    uPeerFrame: { value: new THREE.Matrix3() },
    uFold: { value: new THREE.Vector2() },
    uFractures: { value: new THREE.Vector2() },
    uFeathers: { value: 0 },
    uReturnPoint: { value: new THREE.Vector3() },
    uReturn: { value: 0 },
    uSat: { value: new THREE.Vector3() },
    uSatR: { value: 1 },
  }
}

export function applyWingPair(uniforms, { lead, peer, phase, cuts, seam, plume }) {
  uniforms.uObj.value.copy(lead.center)
  uniforms.uSat.value.copy(peer.center)
  uniforms.uS.value = lead.size
  uniforms.uSatR.value = peer.size
  uniforms.uWingFrame.value.setFromMatrix4(rotationMatrix.makeRotationFromQuaternion(lead.rotation)).transpose()
  uniforms.uPeerFrame.value.setFromMatrix4(rotationMatrix.makeRotationFromQuaternion(peer.rotation)).transpose()
  uniforms.uFold.value.set(lead.fold, peer.fold)
  uniforms.uFractures.value.set(cuts, seam)
  uniforms.uFeathers.value = plume
  uniforms.uReturnPoint.value.copy(wingPoint(lead, -.25, .065, 1))
  uniforms.uReturn.value = phase.returned
}
