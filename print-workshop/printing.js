const size = 640
const cells = 48
const step = size / cells
export const inks = {
  soot: { label:'徽墨', color:'#292a26' },
  red: { label:'朱红', color:'#bc3929' },
  blue: { label:'花青', color:'#264c72' }
}
export const papers = {
  xuan:{ label:'宣纸', tone:'#fff8e5', fiber:'#b7916030', length:7, opacity:.95 },
  bamboo:{ label:'毛边纸', tone:'#edcf96', fiber:'#87663650', length:14, opacity:.86 },
  mulberry:{ label:'楮皮纸', tone:'#e9dcc4', fiber:'#9176515a', length:26, opacity:.8 }
}

export function makeCanvas() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  return canvas
}

export function patternMask(paths, mirrored = false, artwork) {
  const mask = makeCanvas()
  const ctx = mask.getContext('2d')
  if (mirrored) { ctx.translate(size,0); ctx.scale(-1,1) }
  if (artwork) {
    const scale = 566 / Math.max(artwork.width,artwork.height)
    const width = artwork.width*scale, height = artwork.height*scale
    ctx.drawImage(artwork,(size-width)/2,(size-height)/2,width,height)
    return mask
  }
  ctx.lineWidth = 13
  ctx.lineJoin = ctx.lineCap = 'round'
  ctx.strokeStyle = '#fff'
  for (const path of paths) {
    if (path.length < 2) continue
    ctx.beginPath()
    ctx.moveTo(...path[0])
    for (let i=1;i<path.length;i++) ctx.lineTo(...path[i])
    ctx.stroke()
  }
  return mask
}

export const paperImages = new Map()

export function paperSurface(ctx, paperId) {
  const paper = papers[paperId]
  ctx.fillStyle = paper.tone
  ctx.fillRect(0,0,size,size)
  const texture = paperImages.get(paperId)
  if (texture) {
    ctx.drawImage(texture,0,0,size,size)
    return
  }
  let seed = 91
  const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32)
  ctx.strokeStyle = paper.fiber
  ctx.lineWidth = paperId === 'mulberry' ? 1.4 : .8
  ctx.beginPath()
  for (let i=0;i<1900;i++) {
    const x = random()*size, y = random()*size
    const length = 1+random()*paper.length
    const angle = (random()-.5)*(paperId==='bamboo' ? .6 : Math.PI*2)
    ctx.moveTo(x,y)
    ctx.quadraticCurveTo(x+length*.5,y+2,x+Math.cos(angle)*length,y+Math.sin(angle)*length)
  }
  ctx.stroke()
}

export function tintedMask(mask,color,coverage) {
  const layer = makeCanvas()
  const ctx = layer.getContext('2d')
  ctx.fillStyle = color
  if (coverage) {
    const boxes = coverage.marks()
    for (const [x,y] of boxes) ctx.fillRect(x,y,step+.15,step+.15)
  } else ctx.fillRect(0,0,size,size)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(mask,0,0)
  return layer
}

export function stamp(canvas, mask, inkId, paperId) {
  const ctx = canvas.getContext('2d')
  paperSurface(ctx,paperId)
  ctx.globalAlpha = papers[paperId].opacity
  ctx.drawImage(tintedMask(mask,inks[inkId].color),0,0)
  ctx.globalAlpha = 1
}

export function rubbedImpression(mask, inkId, inked, rubbed) {
  const impression = tintedMask(mask,inks[inkId].color,inked)
  const pressLayer = makeCanvas()
  const pressContext = pressLayer.getContext('2d')
  pressContext.fillStyle = '#fff'
  for (const [x,y] of rubbed.marks()) pressContext.fillRect(x,y,step+.15,step+.15)
  const layer = impression.getContext('2d')
  layer.globalCompositeOperation = 'destination-in'
  layer.drawImage(pressLayer,0,0)
  return impression
}

export function transferPrint(canvas, mask, inkId, paperId, progress) {
  const inked = createCoverage(mask,'ink',progress.ink)
  const rubbed = createCoverage(mask,'press',progress.press)
  const impression = rubbedImpression(mask,inkId,inked,rubbed)
  const ctx = canvas.getContext('2d')
  paperSurface(ctx,paperId)
  ctx.save()
  ctx.translate(size,0)
  ctx.scale(-1,1)
  ctx.globalAlpha=papers[paperId].opacity
  ctx.drawImage(impression,0,0)
  ctx.restore()
}

export function createCoverage(mask, phase, initial = []) {
  const data = mask.getContext('2d').getImageData(0,0,size,size).data
  const targets = new Set()
  for (let y=0;y<cells;y++) for (let x=0;x<cells;x++) {
    const px=Math.floor((x+.5)*step), py=Math.floor((y+.5)*step)
    const onMotif=data[(py*size+px)*4+3]>96
    const key=y*cells+x
    if (phase==='carve') {
      // Count only recessed areas adjacent to the raised ink-bearing lines.
      if (onMotif) continue
      const neighbors=[[px+16,py],[px-16,py],[px,py+16],[px,py-16]]
      if (neighbors.some(([xx,yy])=>xx>=0 && xx<size && yy>=0 && yy<size && data[(yy*size+xx)*4+3]>96)) targets.add(key)
    } else if (phase==='ink' ? onMotif : true) targets.add(key)
  }
  const visited = new Set(initial.filter(key=>targets.has(key)))
  const position = key => [(key%cells)*step,Math.floor(key/cells)*step]
  const targetPositions = [...targets].map(position)
  return {
    get percent() { return Math.floor(100*visited.size/Math.max(1,targets.size)) },
    get values() { return [...visited] },
    clear() { visited.clear() },
    targetPositions,
    marks() { return [...visited].map(position) },
    mark(point,radius) {
      const [px,py]=point
      if (phase==='carve') {
        const x=Math.floor(px/step), y=Math.floor(py/step)
        if (x<0 || x>=cells || y<0 || y>=cells || !targets.has(y*cells+x)) return
      }
      const height=phase==='press' ? radius*.66 : radius
      const r2=radius*radius
      for (let y=Math.max(0,Math.floor((py-height)/step));y<Math.min(cells,(py+height)/step);y++) {
        for (let x=Math.max(0,Math.floor((px-radius)/step));x<Math.min(cells,(px+radius)/step);x++) {
          const key=y*cells+x
          if (!targets.has(key)) continue
          const dx=(x+.5)*step-px, dy=(y+.5)*step-py
          if (phase==='press' ? Math.abs(dx)<=radius && Math.abs(dy)<=height : dx*dx+dy*dy<=r2) visited.add(key)
        }
      }
    }
  }
}
