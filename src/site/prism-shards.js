import * as THREE from './vendor/three/three.module.min.js'
import { fragmentShader } from './vendor/dispersion/optics.js'
import { fieldOfView, project } from './prism-wings.js?v=2'

const { lerp, smoothstep } = THREE.MathUtils
const receiverZ = -1
const light = new THREE.Vector3(.33, -.45, -.83).normalize()
// The tapered blades rise at different angles and leave open space between their roots.
const outlines = [
  [[.20, .02], [.62, .32], [1.98, .77], [1.56, .27], [.68, -.11]],
  [[.34, -.25], [1.72, .12], [1.48, -.19], [.69, -.46]],
  [[.48, -.52], [1.47, -.31], [1.14, -.61], [.68, -.74]],
  [[.56, -.80], [1.18, -.67], [.97, -.89], [.71, -1.00]],
  [[.67, -1.06], [.98, -1.02], [.81, -1.20]],
]
const fractureDepths = [0, 3, 2, 2, 1]
const planeLimit = 32
const dispersion = .042
const cameraPosition = new THREE.Vector3(0, 0, 4)
const bladeCenters = outlines.map(outline => outline.reduce(
  (center, [x, y]) => center.add(new THREE.Vector2(x, y)), new THREE.Vector2(),
).divideScalar(outline.length))
const bladeTilts = [
  [.035, -.070, .021],
  [-.041, .031, -.017],
  [.060, .053, .022],
  [-.052, -.026, -.025],
  [.029, .066, .008],
]

function shaderSection(from, to) {
  return fragmentShader.slice(fragmentShader.indexOf(from), fragmentShader.indexOf(to))
}

const studio = shaderSection('vec2 proj(', '// dark stage:')
const spectralWeights = shaderSection('float bump(', 'float hash(')
const spectralGlass = shaderSection('vec3 shadeGlass(', 'void main(){')
  .replace('vec3 N0 = calcN(P);', 'vec3 N0 = normalize(vNormal);')
  .replace('vec3 N = facetN(P, N0);', 'vec3 N = N0;')
  .replace('P - N0*0.003', 'P + d * 0.0007')
  .replace(/  for\(int b=0;b<3;b\+\+\)\{[\s\S]*?(?=  vec3 acc)/, `
  for(int bounce=0; bounce<3; bounce++){
    float distance = glassExit(q, d, eN);
    q += d * distance;
    len += distance;
    vec3 r = refract(d, -eN, uN);
    if(dot(r,r)>0.0001 || bounce==2) break;
    d = reflect(d, eN);
    q += d * 0.0007;
  }
`)
  .replace('trans *= 1. + uStage*1.7;', '')
  .replace('90.)*1.6', '96.)*1.02')
  .replace('40.)*0.35', '65.)*.31')
  .replace('mix(trans, env(R), F)', 'mix(trans, env(R), F + (1. - F) * .065)')
  .replace('vec3 L = normalize(vec3(-0.32,0.48,0.82));', 'vec3 L = uKey;')

const vertex = `
precision highp float;
uniform mat4 modelViewMatrix, projectionMatrix;
in vec3 position, normal;
out vec3 vPosition;
flat out vec3 vNormal;
void main(){
  vPosition = position;
  vNormal = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`

const fragment = `
precision highp float;
uniform mat4 modelMatrix;
uniform vec2 uRes;
uniform sampler2D uTexA, uTexB;
uniform float uMix, uDark, uFloorY, uS, uN, uA, uB, uMerge;
uniform vec3 uAbs, uEye, uKey;
uniform int uPlaneCount;
uniform vec4 uPlanes[${planeLimit}];
in vec3 vPosition;
flat in vec3 vNormal;
out vec4 fragColor;
#define CAMZ 4.
#define K ${fieldOfView / 4}
const float PLANE = ${receiverZ.toFixed(1)};

${studio}
${spectralWeights}

vec3 env(vec3 d){
  vec3 ray = normalize(mat3(modelMatrix) * d);
  vec3 room = envStudio(ray);
  float card = pow(max(0., dot(ray, normalize(vec3(.53,.24,-.81)))), 9.);
  return room * .82 + vec3(.075,.084,.112) + vec3(.59,.66,.94) * card;
}

vec3 bgAlong(vec3 p, vec3 d){
  vec3 origin = (modelMatrix * vec4(p,1.)).xyz;
  vec3 ray = normalize(mat3(modelMatrix) * d);
  float depth = ray.z < -.001 ? (PLANE - origin.z) / ray.z : 1000.;
  if(ray.y < -.001){
    float floorDepth = (uFloorY - origin.y) / ray.y;
    if(floorDepth > 0.) depth = min(depth, floorDepth);
  }
  if(depth >= 1000.) return env(d);
  vec3 point = origin + ray * depth;
  if(point.z >= CAMZ - .01) return env(d);
  vec2 uv = proj(point);
  float outside = max(abs(uv.x - .5), abs(uv.y - .5));
  return mix(bgTex(uv), env(d), smoothstep(.48, .78, outside) * .70);
}

float glassExit(vec3 origin, vec3 direction, out vec3 normal){
  float nearest = 3.;
  normal = vNormal;
  for(int i=0; i<${planeLimit}; i++){
    if(i >= uPlaneCount) break;
    vec4 plane = uPlanes[i];
    float facing = dot(plane.xyz, direction);
    if(facing <= .00001) continue;
    float distance = (plane.w - dot(plane.xyz, origin)) / facing;
    if(distance > .000001 && distance < nearest){
      nearest = distance;
      normal = plane.xyz;
    }
  }
  return nearest;
}

${spectralGlass}

void main(){
  float grain = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))));
  if ((uMerge > 0. && grain >= uMerge) || (uMerge < 0. && grain < -uMerge)) discard;
  vec3 ray = normalize(vPosition - uEye);
  vec3 color = shadeGlass(vPosition, ray);
  fragColor = vec4(clamp(color, 0., 1.), 1.);
}
`

function randomFrom(seed) {
  return () => {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return (seed >>> 0) / 4294967296
  }
}

function clip(outline, normal, limit) {
  const cut = []
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]
    const b = outline[(i + 1) % outline.length]
    const before = a.dot(normal) - limit
    const after = b.dot(normal) - limit
    if (before <= 0) cut.push(a)
    if ((before < 0 && after > 0) || (before > 0 && after < 0)) {
      cut.push(a.clone().lerp(b, before / (before - after)))
    }
  }
  return cut
}

function fracture(polygon, depth, random) {
  if (!depth) return [polygon]
  const width = Math.max(...polygon.map(p => p.x)) - Math.min(...polygon.map(p => p.x))
  const height = Math.max(...polygon.map(p => p.y)) - Math.min(...polygon.map(p => p.y))
  const angle = (height > width ? Math.PI * .5 : 0) + (random() - .5) * 2.1
  const axis = new THREE.Vector2(Math.cos(angle), Math.sin(angle))
  const span = polygon.map(point => point.dot(axis))
  const min = Math.min(...span)
  const max = Math.max(...span)
  const fractureAt = lerp(min, max, lerp(.21, .79, random()))
  const gap = Math.min(.0038, (max - min) * .024)
  const sides = [clip(polygon, axis, fractureAt - gap), clip(polygon, axis.negate(), -fractureAt - gap)]
  return sides.every(cell => cell.length >= 3) ? sides.flatMap(cell => fracture(cell, depth - 1, random)) : [polygon]
}

function leadingChips(polygon, side, random) {
  const axis = new THREE.Vector2(.88, .47).normalize()
  const projections = polygon.map(point => point.dot(axis))
  const breakAt = lerp(Math.min(...projections), Math.max(...projections), side < 0 ? .59 : .68)
  const strip = side < 0 ? .106 : .088
  const reverse = axis.clone().negate()
  const root = clip(polygon, axis, breakAt - .006)
  const seam = clip(clip(polygon, reverse, -breakAt - .006), axis, breakAt + strip - .006)
  const cap = clip(polygon, reverse, -breakAt - strip - .006)
  const drift = side < 0 ? new THREE.Vector3(-.43, .40, -.19) : new THREE.Vector3(.48, .29, -.24)
  const seamDrift = drift.clone().multiplyScalar(.53)
  return [
    ...fracture(root, 3, random).map(cell => ({ cell })),
    ...fracture(seam, 2, random).map(cell => ({ cell, drift: seamDrift })),
    ...fracture(cap, 1, random).map(cell => ({ cell, drift })),
  ]
}

function makeVolume(bounds, depth, slopeX, slopeY) {
  const front = new THREE.Vector3(-slopeX, -slopeY, 1)
  const plane = (normal, limit) => new THREE.Plane(normal.clone(), -limit).normalize()
  const bevel = Math.min(depth * .6, .017)
  const planes = [plane(front, depth), plane(new THREE.Vector3(0, 0, -1), depth * .72)]
  for (const { normal: edge, limit } of bounds) {
    const normal = new THREE.Vector3(edge.x, edge.y, 0)
    planes.push(plane(normal, limit))
    planes.push(plane(normal.clone().addScaledVector(front, .85), limit + .85 * (depth - bevel)))
    planes.push(plane(new THREE.Vector3(normal.x, normal.y, -.72), limit + .72 * (depth * .72 - bevel * .74)))
  }

  const faces = planes.map(() => [])
  for (let i = 0; i < planes.length; i++) {
    const a = planes[i]
    for (let j = i + 1; j < planes.length; j++) {
      const b = planes[j]
      for (let k = j + 1; k < planes.length; k++) {
        const c = planes[k]
        const cross = b.normal.clone().cross(c.normal)
        const determinant = a.normal.dot(cross)
        if (Math.abs(determinant) < .00001) continue
        const point = cross.multiplyScalar(-a.constant)
          .addScaledVector(c.normal.clone().cross(a.normal), -b.constant)
          .addScaledVector(a.normal.clone().cross(b.normal), -c.constant)
          .divideScalar(determinant)
        if (planes.some(candidate => candidate.distanceToPoint(point) > .00001)) continue
        for (const index of [i, j, k]) {
          if (!faces[index].some(vertex => vertex.distanceToSquared(point) < 1e-9)) faces[index].push(point)
        }
      }
    }
  }
  const positions = []
  const normals = []
  for (const [index, face] of faces.entries()) {
    if (face.length < 3) continue
    const normal = planes[index].normal
    const center = face.reduce((sum, point) => sum.add(point), new THREE.Vector3()).divideScalar(face.length)
    const right = face[0].clone().sub(center).normalize()
    const up = normal.clone().cross(right)
    const angle = point => Math.atan2(point.clone().sub(center).dot(up), point.clone().sub(center).dot(right))
    face.sort((a, b) => angle(a) - angle(b))
    for (let i = 1; i < face.length - 1; i++) {
      for (const vertex of [face[0], face[i], face[i + 1]]) {
        positions.push(vertex.x, vertex.y, vertex.z)
        normals.push(normal.x, normal.y, normal.z)
      }
    }
  }
  return {
    depth, planes, vertices: [...new Set(faces.flat())],
    geometry: new THREE.BufferGeometry()
      .setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      .setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3)),
  }
}

function addPane(stage, polygon, side, layer, seal, random, whole, drift = null) {
  const center = polygon.reduce((sum, point) => sum.add(point), new THREE.Vector2()).divideScalar(polygon.length)
  const local = polygon.map(point => new THREE.Vector2((point.x - center.x) * side, point.y - center.y))
  const radius = Math.sqrt(local.reduce((r, point) => Math.max(r, point.lengthSq()), 0))
  const depth = whole ? (layer === 0 ? .102 : .052) : Math.min(lerp(.024, .056, random()), radius * .41)
  const slope = new THREE.Vector2(lerp(.18, .35, random()) * side, (random() - .5) * .36)
  const drop = Math.max(.001, ...local.map(point => -point.dot(slope)))
  slope.multiplyScalar(Math.min(1, depth * 1.12 / drop))
  const bounds = local.map((point, index) => {
    const edge = local[(index + 1) % local.length].clone().sub(point)
    const normal = new THREE.Vector2(edge.y, -edge.x).normalize()
    if (normal.dot(point) < 0) normal.negate()
    return { normal, limit: normal.dot(point) }
  })
  const volume = makeVolume(bounds, depth, slope.x, slope.y)
  const planes = Array.from({ length: planeLimit }, (_, i) => {
    const face = volume.planes[i]
    return face ? new THREE.Vector4(...face.normal, -face.constant) : new THREE.Vector4()
  })
  const uniforms = {
    ...stage.shared,
    uPlanes: { value: planes },
    uPlaneCount: { value: volume.planes.length },
    uEye: { value: new THREE.Vector3() },
    uKey: { value: new THREE.Vector3() },
    uMerge: { value: 0 },
  }
  const mesh = new THREE.Mesh(volume.geometry, new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: vertex, fragmentShader: fragment, uniforms,
  }))
  stage.scene.add(mesh)
  stage.shards.push({
    mesh, side, layer, center, volume, bounds, radius, uniforms, whole, seal, drift, weight: 0,
    inverse: new THREE.Quaternion(),
    rotated: volume.vertices.map(() => new THREE.Vector3()),
    start: new THREE.Vector3((random() - .5) * .54, (random() - .5) * .67, (random() - .5) * .58),
    spin: new THREE.Vector3((random() - .5) * 1.86, (random() - .5) * 1.88, (random() - .5) * 1.70),
    settle: lerp(.06, .22, random()) + (1 - center.x / 2) * .11,
  })
}

export function createGlassStage() {
  const camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(fieldOfView / 4)), 1, .1, 20)
  camera.position.copy(cameraPosition)
  const stage = {
    scene: new THREE.Scene(), camera, shards: [],
    shared: {
      uRes: { value: new THREE.Vector2() },
      uTexA: { value: null },
      uTexB: { value: null },
      uMix: { value: 0 },
      uDark: { value: 0 },
      uFloorY: { value: 0 },
      uA: { value: 0 },
      uB: { value: dispersion },
      uN: { value: 1.53 },
      uS: { value: 1 },
      uAbs: { value: new THREE.Vector3(.043, .022, .018) },
    },
  }
  const random = randomFrom(718197)
  const seals = [[.982, .39, .55, .69, .81], [1, .64, .73, .86, .92]]
  for (const [wing, side] of [-1, 1].entries()) {
    for (const [layer, outline] of outlines.entries()) {
      const polygon = outline.map(([x, y]) => new THREE.Vector2(x, y))
      const seal = seals[wing][layer]
      addPane(stage, polygon, side, layer, seal, random, true)
      const chips = layer === 0 ? leadingChips(polygon, side, random)
        : fracture(polygon, fractureDepths[layer], random).map(cell => ({ cell }))
      for (const { cell, drift } of chips) {
        addPane(stage, cell, side, layer, seal, random, false, drift)
      }
    }
  }
  return stage
}

export function poseGlass(stage, { x, y, size, growth, open, compact, width, height, floor, continuous = false }) {
  stage.camera.aspect = width / height
  stage.camera.updateProjectionMatrix()
  stage.shared.uFloorY.value = floor
  const turn = new THREE.Quaternion()
  const tilt = new THREE.Quaternion()
  const bladeTurn = new THREE.Quaternion()
  const bladePivot = new THREE.Vector3()
  const angles = new THREE.Euler(0, 0, 0, 'ZYX')
  const release = 1 - smoothstep(growth, .01, .62)
  const expandX = 1 + release * (compact ? .62 : .92)
  const expandY = 1 + release * (compact ? .57 : .81)
  for (const shard of stage.shards) {
    const { mesh, center, side, layer, start, spin, inverse, uniforms, bounds, volume, rotated, whole, seal, drift } = shard
    const merge = smoothstep(growth, seal - .036, seal)
    shard.weight = whole ? merge : 1 - merge
    mesh.visible = shard.weight > 0
    if (!mesh.visible) continue
    uniforms.uMerge.value = whole ? merge : -merge

    const settleStart = continuous ? Math.min(seal - .14, shard.settle + .075) : shard.settle
    const spread = whole ? 0 : 1 - smoothstep(growth, settleStart, seal - .032)
    // The missing leading edges remain outside their cuts until the final repair.
    const breakAway = continuous ? 1 - smoothstep(growth, .20, .49) : smoothstep(growth, .26, .60)
    const separation = drift ? breakAway * (1 - smoothstep(growth, side < 0 ? .89 : .915, seal - .02)) : 0
    const sweep = side < 0 ? 1 : .80
    turn.setFromEuler(angles.set(
      lerp(.40, .21, open),
      -side * lerp(.58, .15, open),
      side * lerp(.015, .22, open),
    ))
    tilt.setFromEuler(angles.set(spin.x * spread, spin.y * spread, spin.z * spread))
    const spacingX = continuous ? 1 + spread * 1.04 : whole ? 1 : lerp(expandX, 1, merge)
    const spacingY = continuous ? 1 + spread * .75 : whole ? 1 : lerp(expandY, 1, merge)
    let scale = 1
    let movement = 0
    if (!whole) {
      // Constrain each moving fragment to its own cell while it rotates.
      for (const [index, vertex] of volume.vertices.entries()) rotated[index].copy(vertex).applyQuaternion(tilt)
      scale = lerp(1, continuous ? .52 : .38, spread)
      movement = spread
      for (const { normal, limit } of bounds) {
        const nx = normal.x / (continuous ? spacingX : expandX)
        const ny = normal.y / (continuous ? spacingY : expandY)
        const outward = rotated.reduce((maximum, vertex) => Math.max(maximum, vertex.x * nx + vertex.y * ny), .0001)
        scale = Math.min(scale, limit / outward)
        const wind = start.x * nx + start.y * ny
        if (wind > 0) movement = Math.min(movement, Math.max(0, (limit - outward * scale) / wind))
      }
    }
    // Intact panes and their fragments agree on position and share one optical mask during closure.
    mesh.position.set(
      side * center.x * spacingX + start.x * movement,
      center.y * spacingY + start.y * movement,
      layer * -.022 + start.z * spread,
    )
    if (drift) mesh.position.addScaledVector(drift, separation * (compact ? .94 : 1))
    if (continuous) {
      const pivot = bladeCenters[layer]
      const [pitch, yaw, roll] = bladeTilts[layer]
      bladeTurn.setFromEuler(angles.set(pitch, yaw * side, roll * side))
      bladePivot.set(pivot.x * side, pivot.y, layer * -.022)
      mesh.position.sub(bladePivot).applyQuaternion(bladeTurn).add(bladePivot)
    }
    mesh.position.applyQuaternion(turn).multiplyScalar(size * sweep)
    mesh.position.x += x + side * size * lerp(.032, .078, open)
    mesh.position.y += y + (side > 0 ? .06 : 0) * size
    mesh.scale.setScalar(size * sweep * scale)
    mesh.quaternion.copy(turn)
    if (continuous) mesh.quaternion.multiply(bladeTurn)
    mesh.quaternion.multiply(tilt)
    inverse.copy(mesh.quaternion).invert()
    uniforms.uEye.value.copy(cameraPosition).sub(mesh.position).applyQuaternion(inverse).divideScalar(mesh.scale.x)
    uniforms.uKey.value.copy(light).negate().applyQuaternion(inverse)
  }
}

function bend(direction, normal, eta) {
  const cosine = -direction.dot(normal)
  const k = 1 - eta * eta * (1 - cosine * cosine)
  return k > 0 ? direction.clone().multiplyScalar(eta).addScaledVector(normal, eta * cosine - Math.sqrt(k)) : null
}

function traceLight(shard, incident, index) {
  const { mesh, volume, inverse } = shard
  const front = volume.planes[0]
  const entry = new THREE.Vector3(0, 0, volume.depth)
  const inside = bend(incident, front.normal, 1 / index)
  if (!inside) return null
  let distance = Infinity
  let exit = null
  for (const plane of volume.planes) {
    const facing = plane.normal.dot(inside)
    if (facing <= .00001) continue
    const travel = -plane.distanceToPoint(entry) / facing
    if (travel >= 0 && travel < distance) {
      distance = travel
      exit = plane
    }
  }
  if (!exit) return null
  const bent = bend(inside, exit.normal.clone().negate(), index)
  if (!bent) return null
  return {
    origin: entry.addScaledVector(inside, distance).multiplyScalar(mesh.scale.x).applyQuaternion(mesh.quaternion).add(mesh.position),
    direction: bent.applyQuaternion(mesh.quaternion),
  }
}

function lightOnPlate(shard, incident, index, width, height, floorY) {
  const ray = traceLight(shard, incident, index)
  if (!ray || ray.direction.z > -.035) return null
  const { origin, direction } = ray
  const wall = (receiverZ - origin.z) / direction.z
  const floor = (floorY - origin.y) / direction.y
  return project(origin.addScaledVector(direction, floor > 0 ? Math.min(wall, floor) : wall), width, height)
}

export function paintGlassLight(context, stage, width, height, dark) {
  const spectrum = [[.69, '255,169,151'], [.55, '215,194,255'], [.43, '116,172,255']]
  const { uA, uFloorY } = stage.shared
  context.save()
  context.globalCompositeOperation = 'screen'
  for (const shard of stage.shards) {
    if (!shard.mesh.visible) continue
    const incident = light.clone().applyQuaternion(shard.inverse)
    const spots = []
    for (const [wavelength, rgb] of spectrum) {
      const index = uA.value + dispersion / (wavelength * wavelength)
      const point = lightOnPlate(shard, incident, index, width, height, uFloorY.value)
      if (point) spots.push({ point, rgb })
    }
    if (!spots.length) continue
    const [firstX, firstY] = spots[0].point
    const [lastX, lastY] = spots.at(-1).point
    const spread = Math.hypot(lastX - firstX, lastY - firstY)
    const angle = spread > .2 ? Math.atan2(lastY - firstY, lastX - firstX) + Math.PI * .5 : .91
    const radius = height * shard.mesh.scale.x * shard.radius * .29
    const strength = shard.weight * Math.min(1, radius / 11) * (dark ? .74 : .44)
    const breadth = .9 + Math.min(radius * .12, spread * .34)
    for (const { point, rgb } of spots) {
      const glow = context.createRadialGradient(0, 0, 0, 0, 0, 1)
      glow.addColorStop(0, `rgba(${rgb},${strength})`)
      glow.addColorStop(.21, `rgba(${rgb},${strength * .82})`)
      glow.addColorStop(1, `rgba(${rgb},0)`)
      context.save()
      context.translate(...point)
      context.rotate(angle)
      context.scale(2 + radius * 1.02, breadth)
      context.fillStyle = glow
      context.fillRect(-1, -1, 2, 2)
      context.restore()
    }
  }
  context.restore()
}

export function setGlassLight({ shared }, texture, width, height, dark) {
  shared.uRes.value.set(width, height)
  shared.uTexA.value = texture
  shared.uTexB.value = texture
  shared.uDark.value = dark ? .43 : .24
  shared.uA.value = shared.uN.value - shared.uB.value / (.5876 * .5876)
}
