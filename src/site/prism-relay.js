const joins = {
  hero: [.76, .93],
  hackathon: [.89, .95],
  courses: [.87, .93],
  interlude: [.86, .92],
  calendar: [.86, .94],
  faq: [.89, .95],
}
const routeOrder = ['hero', 'courses', 'interlude', 'hackathon', 'calendar', 'faq', 'footer']
const white = ['158,128,226', '246,239,255']
const blue = ['126,150,230', '220,239,255']
const rose = ['191,122,181', '255,218,231']

const clamp = value => Math.max(0, Math.min(1, value))

function pointAt(start, end, amount) {
  return [start[0] + (end[0] - start[0]) * amount, start[1] + (end[1] - start[1]) * amount]
}

export function makeRelayPaths(name, width, height, compact, primary, peer, phase) {
  const route = routeOrder.indexOf(name)
  const joinX = key => joins[key][compact ? 1 : 0] * width
  const exit = name === 'footer' ? null : [joinX(name), height]
  const phaseLight = .70 + .30 * phase
  const beam = (points, colors, power = 1, contact = 0) => ({ points, colors, power: power * phaseLight, contact })

  if (name === 'hero') return [beam([primary, exit], white, .78)]

  const entry = [joinX(routeOrder[route - 1]), 0]

  if (name === 'footer') {
    const echo = [Math.max(width * .35, primary[0] - width * .16), primary[1] + height * .26]
    const approach = clamp(phase / .42)
    const fold = clamp((phase - .26) / .43)
    return [
      beam([entry, pointAt(entry, peer, approach)], blue, 1, approach === 1 ? 1 : 0),
      beam([peer, pointAt(peer, primary, fold)], rose, 1, fold === 1 ? 1 : 0),
      beam([primary, pointAt(primary, echo, clamp((phase - .69) / .22))], white, .75),
    ]
  }

  const handoff = peer ? [primary, peer, exit] : [primary, exit]
  const received = clamp((phase - .12) / .42)
  const forwarded = clamp((phase - .27) / .43)
  const paths = [
    beam([entry, primary], name === 'hackathon' ? white : blue, .62 + .38 * received, 1),
    beam(handoff, blue, .45 + .55 * forwarded, peer ? 1 : 0),
  ]
  if (name === 'courses' || name === 'interlude') {
    const start = peer ?? primary
    const flare = [Math.min(width * .994, start[0] + width * .17), start[1] + height * .11]
    paths.push(beam([start, flare], rose, .32 + .56 * forwarded))
  }
  if (name === 'calendar') {
    const flare = [Math.min(width * .996, primary[0] + width * .14), primary[1] + height * .09]
    paths.push(beam([flare, primary], rose, .74, 1))
  }
  return paths
}

function lightFalloff(context, x, y, angle, length, spread, rgb, peak) {
  context.save()
  context.translate(x, y)
  context.rotate(angle)
  context.scale(length, spread)
  const glow = context.createRadialGradient(0, 0, 0, 0, 0, 1)
  glow.addColorStop(0, `rgba(${rgb},${peak})`)
  glow.addColorStop(.28, `rgba(${rgb},${peak * .75})`)
  glow.addColorStop(.63, `rgba(${rgb},${peak * .23})`)
  glow.addColorStop(1, `rgba(${rgb},0)`)
  context.fillStyle = glow
  context.fillRect(-1, -1, 2, 2)
  context.restore()
}

export function drawRelay(context, paths, compact, strength) {
  context.save()
  context.globalCompositeOperation = 'screen'
  for (const { points, colors, power, contact } of paths) {
    const [tint, light] = colors
    for (let i = 1; i < points.length; i++) {
      const from = points[i - 1]
      const to = points[i]
      const dx = to[0] - from[0]
      const dy = to[1] - from[1]
      const distance = Math.hypot(dx, dy)
      if (distance < 2) continue
      const angle = Math.atan2(dy, dx)
      const lightPower = power * strength
      const width = Math.min(87, Math.max(21, distance * .14)) * (compact ? .68 : 1)
      const [x, y] = pointAt(from, to, .56)
      const [coreX, coreY] = pointAt(from, to, .46)
      lightFalloff(context, x, y, angle, distance * .66, width, tint, lightPower * .45)
      lightFalloff(context, coreX, coreY, angle, distance * .46, width * .31, light, lightPower * .37)

      if (i === contact) {
        const spill = Math.min(1, 220 / distance)
        lightFalloff(context, to[0], to[1], angle, width * 1.18, width * .73,
          light, lightPower * spill * .30)
      }
    }
  }
  context.restore()
}
