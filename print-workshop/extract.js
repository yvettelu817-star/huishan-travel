const GRID = 48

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

// Segment coherent tonal structures at two scales after compensating for lighting.
function canvas(width, height) {
  return Object.assign(document.createElement('canvas'), {width, height})
}

function blurred(source, radius) {
  const layer = canvas(source.width, source.height)
  const ctx = layer.getContext('2d')
  ctx.filter = `blur(${radius}px)`
  ctx.drawImage(source,0,0)
  return ctx.getImageData(0,0,layer.width,layer.height).data
}

function components(mask,w,h,minArea) {
  const seen = new Uint8Array(mask.length)
  const queue = new Int32Array(mask.length)
  let count = 0, area = 0, left = w, right = -1, top = h, bottom = -1
  for (let start=0;start<mask.length;start++) {
    if (!mask[start] || seen[start]) continue
    let length=1, x0=w, x1=0, y0=h, y1=0
    queue[0]=start
    seen[start]=1
    for (let i=0;i<length;i++) {
      const p=queue[i], x=p%w, y=Math.floor(p/w)
      x0=Math.min(x0,x); x1=Math.max(x1,x)
      y0=Math.min(y0,y); y1=Math.max(y1,y)
      for (const q of [x>0?p-1:-1,x<w-1?p+1:-1,p-w,p+w]) {
        if (!mask[q] || seen[q]) continue
        seen[q]=1
        queue[length++]=q
      }
    }
    const extent=Math.max(x1-x0,y1-y0)
    const border=(x0<=4)+(y0<=4)+(x1>=w-5)+(y1>=h-5)
    if (length<minArea || extent<11 || (border>=2 && length>mask.length*.34)) {
      for (let i=0;i<length;i++) mask[queue[i]]=0
      continue
    }
    count++
    area+=length
    left=Math.min(left,x0); right=Math.max(right,x1)
    top=Math.min(top,y0); bottom=Math.max(bottom,y1)
  }
  return {mask,count,area,left,top,width:right-left+1,height:bottom-top+1}
}

export function signature(image) {
  const target=canvas(GRID,GRID)
  const ctx=target.getContext('2d')
  ctx.drawImage(image,0,0,GRID,GRID)
  const pixels=ctx.getImageData(0,0,GRID,GRID).data
  return Uint8Array.from({length:GRID*GRID},(_,i)=>Number(pixels[i*4+3]>84))
}

// Encode contiguous ink runs as vector paths. This preserves mask holes exactly.
function maskSvg(binary) {
  const {width,height,data}=binary
  const runs=[]
  for(let y=0;y<height;y++) {
    let start=-1
    for(let x=0;x<=width;x++) {
      const ink=x<width && data[(y*width+x)*4+3]
      if(ink && start<0) start=x
      if(ink || start<0) continue
      runs.push(`M${start} ${y+.5}h${x-start}`)
      start=-1
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><path fill="none" stroke="black" d="${runs.join('')}"/></svg>`
}

export function extractPattern(image, simplification=0) {
  const scale=300/Math.max(image.width,image.height)
  const w=Math.round(image.width*scale), h=Math.round(image.height*scale)
  if (Math.min(w,h)<24) return null
  const input=canvas(w,h)
  const ctx=input.getContext('2d')
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,w,h)
  ctx.drawImage(image,0,0,w,h)
  const fine=blurred(input,1.3+simplification*.65)
  const structure=blurred(input,3+simplification*.8)
  const lighting=blurred(input,15)
  const luma=(rgb,i)=>.2126*rgb[i]+.7152*rgb[i+1]+.0722*rgb[i+2]
  const score=(i,sign)=>sign*(luma(structure,i)-luma(lighting,i))
  const candidates=[1,-1].map(sign=>{
    const mask=new Uint8Array(w*h)
    for (let y=4;y<h-4;y++) for (let x=4;x<w-4;x++) {
      const i=y*w+x, p=i*4
      if (score(p,sign)>5+simplification*1.7 &&
          sign*(luma(fine,p)-luma(lighting,p))>8+simplification*2) mask[i]=1
    }
    return components(mask,w,h,Math.max(28,Math.round(w*h*(.00055+simplification*.00065))))
  }).filter(c=>c.area>w*h*.009 && c.width>22 && c.height>22 && c.area<w*h*.43)
  candidates.sort((a,b)=>b.area/(1+b.count*.11)-a.area/(1+a.count*.11))
  const best=candidates[0]
  if (!best) return null
  // A border, seam or row of carving fragments can dominate the contrast.
  // Ask for a tighter crop when the extracted ink is mostly long straight bars.
  const rows=new Uint16Array(h), columns=new Uint16Array(w)
  best.mask.forEach((on,i)=>{
    if (!on) return
    rows[Math.floor(i/w)]++
    columns[i%w]++
  })
  const barInk=best.mask.reduce((sum,on,i)=>sum+(on &&
    (rows[Math.floor(i/w)]>best.width*.65 || columns[i%w]>best.height*.65) ? 1 : 0),0)
  const needsCrop=Math.max(best.width,best.height)/Math.min(best.width,best.height)>3.4 ||
    (barInk/best.area>.44 && best.area/(best.width*best.height)<.25)
  if (needsCrop) return null
  const raw=canvas(w,h)
  const pixels=raw.getContext('2d').createImageData(w,h)
  best.mask.forEach((on,i)=>{if(on) pixels.data[i*4+3]=255})
  raw.getContext('2d').putImageData(pixels,0,0)
  const mask=canvas(640,640)
  const output=mask.getContext('2d')
  const ratio=550/Math.max(best.width,best.height)
  output.filter='blur(1.4px)'
  output.drawImage(raw,(640-best.width*ratio)/2-best.left*ratio,(640-best.height*ratio)/2-best.top*ratio,w*ratio,h*ratio)
  output.filter='none'
  const binary=output.getImageData(0,0,640,640)
  for(let i=3;i<binary.data.length;i+=4) binary.data[i]=binary.data[i]>=105 ? 255 : 0
  output.putImageData(binary,0,0)
  const linework=canvas(640,640)
  const lines=linework.getContext('2d')
  lines.fillStyle='#fff'
  lines.fillRect(0,0,640,640)
  lines.drawImage(mask,0,0)
  const density=best.area/(best.width*best.height)
  const complexity=best.count>16 || density>.58 ? 'complex' : best.count>6 || density>.36 ? 'medium' : 'simple'
  return {mask:mask.toDataURL('image/png'),linework:linework.toDataURL('image/png'),signature:signature(mask),svg:maskSvg(binary),complexity}
}
