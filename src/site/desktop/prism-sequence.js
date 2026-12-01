const poses = [
  { growth: 1, open: 1, x: .71, y: .44, scale: .96, light: 1 },
  { growth: .025, open: .34, x: .65, y: .45, scale: .60, light: .90 },
  { growth: .17, open: .43, x: .67, y: .47, scale: .65, light: .90 },
  { growth: .33, open: .53, x: .69, y: .46, scale: .71, light: .83 },
  { growth: .59, open: .69, x: .71, y: .49, scale: .85, light: .72 },
  { growth: .84, open: .85, x: .70, y: .53, scale: .91, light: .68 },
  { growth: 1, open: 1, x: .71, y: .61, scale: .96, light: .90 },
]

export function prismStops(sectionTops, viewportHeight, maxScroll) {
  const readingLine = Math.min(viewportHeight * .60, 610)
  const last = sectionTops.length - 1
  let previous = 0
  return sectionTops.map((top, index) => {
    if (!index) return 0
    if (index === last) return maxScroll
    const minStop = Math.min(maxScroll, previous + 1)
    const maxStop = Math.max(minStop, maxScroll - (last - index) * 2)
    previous = Math.max(minStop, Math.min(maxStop, top - readingLine))
    return previous
  })
}

export function samplePrismSequence(stops, scroll) {
  if (scroll <= stops[0]) return poses[0]
  if (scroll >= stops.at(-1)) return poses.at(-1)

  const end = stops.findIndex(stop => stop >= scroll)
  const start = end - 1
  const phase = (scroll - stops[start]) / (stops[end] - stops[start])
  const t = phase * phase * (3 - 2 * phase)
  const from = poses[start]
  const to = poses[end]
  return {
    growth: from.growth + (to.growth - from.growth) * t,
    open: from.open + (to.open - from.open) * t,
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    scale: from.scale + (to.scale - from.scale) * t,
    light: from.light + (to.light - from.light) * t,
  }
}
