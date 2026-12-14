const GRID = 48

export function signature(image) {
  const scale = 250 / Math.max(image.width, image.height)
  const canvas = document.createElement('canvas')
  const w = canvas.width = Math.max(1, Math.round(image.width * scale))
  const h = canvas.height = Math.max(1, Math.round(image.height * scale))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(image, 0, 0, w, h)
  const data = ctx.getImageData(0, 0, w, h).data
  const hist = new Uint32Array(256)
  const gray = new Uint8Array(w * h)
  for (let i = 0; i < gray.length; i++) {
    const p = i * 4
    const value = Math.round(.299 * data[p] + .587 * data[p + 1] + .114 * data[p + 2])
    gray[i] = value
    hist[value]++
  }
  function quantile(q) {
    let seen = 0
    for (let value = 0; value < hist.length; value++) {
      seen += hist[value]
      if (seen >= gray.length * q) return value
    }
    return 255
  }
  const low = quantile(.04)
  const high = quantile(.82)
  if (high - low < 42) return null
  const threshold = low + (high - low) * .52
  let left = w, right = 0, top = h, bottom = 0, total = 0
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      if (gray[y * w + x] >= threshold) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
      total++
    }
  }
  const width = right - left + 1, height = bottom - top + 1
  if (width < 20 || height < 20 || total < 80 || total > width * height * .62) return null
  const grid = new Uint8Array(GRID * GRID)
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      if (gray[y * w + x] >= threshold) continue
      const tx = Math.floor((x - left) * GRID / width)
      const ty = Math.floor((y - top) * GRID / height)
      grid[ty * GRID + tx] = 1
    }
  }
  return grid
}

function coverage(mask, target, angle) {
  let hit = 0, total = 0
  const center = (GRID - 1) / 2
  const sin = Math.sin(angle), cos = Math.cos(angle)
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    total++
    const x = i % GRID - center, y = Math.floor(i / GRID) - center
    const tx = Math.round(center + x * cos - y * sin)
    const ty = Math.round(center + x * sin + y * cos)
    let distance = 3
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const xx = tx + dx, yy = ty + dy
        if (xx >= 0 && xx < GRID && yy >= 0 && yy < GRID && target[yy * GRID + xx]) {
          distance = Math.min(distance, Math.hypot(dx, dy))
        }
      }
    }
    hit += Math.max(0, 1 - distance / 3)
  }
  return total ? hit / total : 0
}

export function identify(photo, references) {
  if (!photo) return null
  const ranked = references.map(reference => {
    let best = 0
    for (const degrees of [-6, 0, 6, 84, 90, 96, 174, 180, 186, 264, 270, 276]) {
      const angle = degrees * Math.PI / 180
      const score = (coverage(photo, reference.mask, angle) + coverage(reference.mask, photo, -angle)) / 2
      best = Math.max(best, score)
    }
    return { id: reference.id, score: best }
  }).sort((a, b) => b.score - a.score)
  return ranked[0]?.score >= .63 && ranked[0].score - (ranked[1]?.score ?? 0) >= .07 ? ranked[0].id : null
}

export function extractPattern(mask) {
  if (!mask) return null
  const paths = []
  const step = 10
  const margin = (640 - GRID * step) / 2
  const filled = (x,y) => x>=0 && x<GRID && y>=0 && y<GRID && Boolean(mask[y*GRID+x])
  const point = (x,y) => [margin+x*step,margin+y*step]
  // Trace the boundaries of tonal regions so dark window openings do not
  // become solid rectangles in the finished relief.
  for (let y=0;y<GRID;y++) for(let x=0;x<GRID;x++) {
    if (!filled(x,y)) continue
    if (!filled(x-1,y)) paths.push([point(x,y),point(x,y+1)])
    if (!filled(x+1,y)) paths.push([point(x+1,y),point(x+1,y+1)])
    if (!filled(x,y-1)) paths.push([point(x,y),point(x+1,y)])
    if (!filled(x,y+1)) paths.push([point(x,y+1),point(x+1,y+1)])
  }
  return paths.length ? paths : null
}
