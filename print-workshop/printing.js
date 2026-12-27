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
    if (paths == null) {
      ctx.drawImage(artwork,0,0,size,size)
      return mask
    }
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
  ctx.fillRect(0,0,size,size)
  if (coverage) {
    ctx.globalCompositeOperation = 'destination-in'
    ctx.drawImage(coverage.surface,0,0)
  }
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
  const layer = impression.getContext('2d')
  layer.globalCompositeOperation = 'destination-in'
  layer.drawImage(rubbed.surface,0,0)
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

const tools = {
  carve: {radius:29},
  ink: {radius:48},
  press: {radius:52, height:34.32, corner:12}
}

function carveGuide(mask, distance=16) {
  const guide = makeCanvas()
  const ctx = guide.getContext('2d')
  for (let offset=0; offset<32; offset++) {
    const angle=offset*Math.PI/16
    ctx.drawImage(mask,Math.cos(angle)*distance,Math.sin(angle)*distance)
  }
  ctx.globalCompositeOperation = 'destination-out'
  ctx.drawImage(mask,0,0)
  return guide
}

export function createCoverage(mask, phase, initial, assisted=false) {
  const traceCarving = assisted && phase==='carve'
  const guide = phase==='carve' ? carveGuide(mask,traceCarving?4:16) : null
  const measurePixels = phase !== 'carve' || traceCarving
  const data = (guide ?? mask).getContext('2d').getImageData(0,0,size,size).data
  const alphaAt = (x,y) => x>=0 && x<size && y>=0 && y<size ? data[(y*size+x)*4+3] : 0
  const targets = new Set()
  for (let y=0;y<cells;y++) for (let x=0;x<cells;x++) {
    if (!measurePixels && alphaAt(Math.floor((x+.5)*step),Math.floor((y+.5)*step))>96) targets.add(y*cells+x)
  }

  const legacy = Array.isArray(initial) ? initial : initial?.legacy ?? []
  const points = [...(initial?.points ?? [])]
  const visited = new Set((Array.isArray(initial) ? initial : initial?.cells ?? []).filter(key=>targets.has(key)))
  const surface = makeCanvas()
  const ctx = surface.getContext('2d', {willReadFrequently:measurePixels})
  const measured = measurePixels ? new Uint8Array(size*size) : null
  let covered = 0, total = 0, dirty = null
  if (measurePixels) for(let i=3;i<data.length;i+=4) total+=Number(data[i]>=128)
  function measure() {
    if (!dirty) return
    const {left,top,right,bottom}=dirty
    dirty=null
    const width=right-left
    const pixels=ctx.getImageData(left,top,width,bottom-top).data
    for(let y=top;y<bottom;y++) for(let x=left;x<right;x++) {
      const key=y*size+x
      if (!measured[key] && data[key*4+3]>=128 && pixels[((y-top)*width+x-left)*4+3]>=128) {
        measured[key]=1
        covered++
      }
    }
  }
  const tool=tools[phase]
  const radius=traceCarving ? 17 : tool.radius
  const {height=radius,corner}=tool

  function dab(x,y) {
    ctx.beginPath()
    if (corner) ctx.roundRect(x-radius,y-height,2*radius,2*height,corner)
    else ctx.arc(x,y,radius,0,2*Math.PI)
    ctx.fill()
    if (measurePixels) {
      const left=Math.max(0,Math.floor(x-radius-1)), top=Math.max(0,Math.floor(y-height-1))
      const right=Math.min(size,Math.ceil(x+radius+1)), bottom=Math.min(size,Math.ceil(y+height+1))
      dirty=dirty ? {left:Math.min(left,dirty.left),top:Math.min(top,dirty.top),
        right:Math.max(right,dirty.right),bottom:Math.max(bottom,dirty.bottom)} : {left,top,right,bottom}
    }
  }

  if (legacy.length) {
    // Preserve the extent of earlier drafts while softening their old cell boundaries.
    const layer = makeCanvas()
    const old = layer.getContext('2d')
    for (const key of legacy) {
      if (key>=0 && key<cells*cells) old.fillRect((key%cells)*step,Math.floor(key/cells)*step,step+.2,step+.2)
    }
    ctx.filter = 'blur(4px)'
    ctx.drawImage(layer,0,0)
    ctx.filter = 'none'
  }
  if (measurePixels && legacy.length) dirty={left:0,top:0,right:size,bottom:size}
  for (let i=0;i<points.length;i+=2) dab(points[i]/2,points[i+1]/2)

  function contains(dx,dy) {
    if (!corner) return dx*dx+dy*dy<=radius*radius
    const x=Math.max(0,Math.abs(dx)-radius+corner)
    const y=Math.max(0,Math.abs(dy)-height+corner)
    return x*x+y*y<=corner*corner
  }

  return {
    guide, surface,
    get percent() {
      if (!measurePixels) return Math.floor(100*visited.size/Math.max(1,targets.size))
      measure()
      return Math.floor(100*covered/Math.max(1,total))
    },
    get values() { return {cells:[...visited], points, legacy} },
    clear() {
      visited.clear()
      measured?.fill(0)
      covered=0
      dirty=null
      points.length=0
      legacy.length=0
      ctx.clearRect(0,0,size,size)
    },
    mark([x,y]) {
      if (x<0 || x>=size || y<0 || y>=size) return
      if (guide && alphaAt(Math.floor(x),Math.floor(y))<=96) {
        if(!assisted) return
        const near=[[-8,0],[8,0],[0,-8],[0,8]].some(([dx,dy])=>alphaAt(Math.floor(x+dx),Math.floor(y+dy))>96)
        if(!near)return
      }
      const px=Math.floor(x*2), py=Math.floor(y*2)
      if (points.at(-2)===px && points.at(-1)===py) return
      points.push(px,py)
      dab(px/2,py/2)
      if (measurePixels) return
      for (let y=Math.max(0,Math.floor((py/2-height)/step));y<Math.min(cells,(py/2+height)/step);y++) {
        for (let x=Math.max(0,Math.floor((px/2-radius)/step));x<Math.min(cells,(px/2+radius)/step);x++) {
          const key=y*cells+x
          if (targets.has(key) && contains((x+.5)*step-px/2,(y+.5)*step-py/2)) visited.add(key)
        }
      }
    }
  }
}
