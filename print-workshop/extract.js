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
  return ranked[0]?.score >= .76 && ranked[0].score - (ranked[1]?.score ?? 0) >= .1 ? ranked[0].id : null
}

// Segment coherent tonal structures at two scales after compensating for lighting.
function canvas(width, height) {
  return Object.assign(document.createElement('canvas'), {width, height})
}

// Separable box average on luminance, including on browsers without canvas filters.
function blurred(source,w,h,radius) {
  const integral=new Float64Array((w+1)*(h+1))
  const stride=w+1
  for(let y=0;y<h;y++) {
    let sum=0
    for(let x=0;x<w;x++) {
      sum+=source[y*w+x]
      integral[(y+1)*stride+x+1]=sum+integral[y*stride+x+1]
    }
  }
  return Float32Array.from(source,(_,i)=>{
    const x=i%w,y=Math.floor(i/w)
    const l=Math.max(0,x-radius),r=Math.min(w,x+radius+1)
    const t=Math.max(0,y-radius),b=Math.min(h,y+radius+1)
    return (integral[b*stride+r]-integral[b*stride+l]-integral[t*stride+r]+integral[t*stride+l])/((r-l)*(b-t))
  })
}

function components(mask,w,h,minArea,centered,apertures=false) {
  const labels=new Int32Array(mask.length)
  const queue=new Int32Array(mask.length)
  const groups=[]
  for(let start=0;start<mask.length;start++) {
    if(!mask[start] || labels[start]) continue
    const id=groups.length+1
    let length=1, left=w, right=0, top=h, bottom=0
    queue[0]=start
    labels[start]=id
    for(let i=0;i<length;i++) {
      const p=queue[i],x=p%w,y=Math.floor(p/w)
      left=Math.min(left,x); right=Math.max(right,x)
      top=Math.min(top,y); bottom=Math.max(bottom,y)
      for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
        const xx=x+dx, yy=y+dy, q=yy*w+xx
        if(xx<0 || xx>=w || !mask[q] || labels[q]) continue
        labels[q]=id
        queue[length++]=q
      }
    }
    const width=right-left+1,height=bottom-top+1
    const touches=left<=3 || right>=w-4 || top<=3 || bottom>=h-4
    const seam=Math.min(width,height)<.14*Math.max(width,height)
    const valid=length>=minArea && Math.max(width,height)>=8 && length<mask.length*.34 &&
      !(touches && (centered || seam)) && !(centered && seam && length<width*height*.48)
    groups.push({id,length,left,right,top,bottom,width,height,valid:valid && (!apertures || (!touches && !seam && length>=width*height*.34 && length<mask.length*.09))})
  }
  let selected=groups.filter(group=>group.valid)
  if(centered && selected.length) {
    const distance=g=>Math.hypot((g.left+g.right-w)/w,(g.top+g.bottom-h)/h)
    const anchor=selected.reduce((a,b)=>a.length/(.18+distance(a))>b.length/(.18+distance(b))?a:b)
    const pad=Math.max(5,Math.min(w,h)*.045)
    selected=selected.filter(g=>g.left>=anchor.left-pad && g.right<=anchor.right+pad &&
      g.top>=anchor.top-pad && g.bottom<=anchor.bottom+pad)
  }
  if(!selected.length) return null
  const keep=new Set(selected.map(g=>g.id))
  const left=Math.min(...selected.map(g=>g.left)),top=Math.min(...selected.map(g=>g.top))
  const right=Math.max(...selected.map(g=>g.right)),bottom=Math.max(...selected.map(g=>g.bottom))
  return {mask:Uint8Array.from(labels,id=>Number(keep.has(id))),count:selected.length,
    area:selected.reduce((sum,g)=>sum+g.length,0),left,top,width:right-left+1,height:bottom-top+1}
}

export function signature(image) {
  const target=canvas(GRID,GRID)
  const ctx=target.getContext('2d')
  ctx.drawImage(image,0,0,GRID,GRID)
  const pixels=ctx.getImageData(0,0,GRID,GRID).data
  return Uint8Array.from({length:GRID*GRID},(_,i)=>Number(pixels[i*4+3]>84))
}

// Thin foreground regions to one-pixel ridges while preserving loops and junctions.
function thin(mask,w) {
  const offsets=[-w,-w+1,1,w+1,w,w-1,-1,-w-1]
  const neighbors=i=>offsets.map(n=>mask[i+n] || 0)
  for(let iteration=0;iteration<32;iteration++) {
    let changed=false
    for(const second of [false,true]) {
      const erase=[]
      for(let i=w+1;i<mask.length-w-1;i++) {
        if(!mask[i])continue
        const p=neighbors(i)
        const count=p.reduce((sum,on)=>sum+on,0)
        if(count<2 || count>6)continue
        let transitions=0
        for(let j=0;j<8;j++) if(!p[j] && p[(j+1)%8]) transitions++
        if(transitions!==1)continue
        if(second ? p[0]*p[2]*p[6] || p[0]*p[4]*p[6] : p[0]*p[2]*p[4] || p[2]*p[4]*p[6])continue
        erase.push(i)
      }
      for(const i of erase) mask[i]=0
      changed ||= erase.length>0
    }
    if(!changed)break
  }
  return offsets
}

function trace(mask,w,level) {
  const offsets=thin(mask,w)
  const linked=i=>offsets.flatMap((offset,j)=>{
    // Suppress diagonal shortcuts when an orthogonal edge already joins the pixels.
    if(j%2 && (mask[i+offsets[j-1]] || mask[i+offsets[(j+1)%8]]))return []
    return mask[i+offset]?[i+offset]:[]
  })
  const used=new Set(), paths=[]
  const edge=(i,j)=>Math.min(i,j)*mask.length+Math.max(i,j)
  function walk(start,next) {
    const path=[start]
    let i=start
    while(!used.has(edge(i,next))) {
      used.add(edge(i,next))
      i=next
      path.push(i)
      const adjacent=linked(i)
      if(adjacent.length!==2 || i===start)break
      next=adjacent.find(j=>!used.has(edge(i,j)))
      if(next===undefined)break
    }
    if(path.length<4+level*3 && (linked(start).length<2 || linked(i).length<2))return
    paths.push(path)
  }
  // Open paths first, then any closed loops.
  for(const open of [true,false]) for(let i=0;i<mask.length;i++) {
    if(!mask[i])continue
    const adjacent=linked(i)
    if(open && adjacent.length===2)continue
    for(const next of adjacent) if(!used.has(edge(i,next)))walk(i,next)
  }
  return paths
}

// Look for a cluster of real apertures: broad, dark, enclosed patches surrounded
// by brighter stone. Their area tells us more than the stone's surface gradients.
function openwork(fine,lighting,w,h,level) {
  const dark=new Uint8Array(w*h)
  for(let y=4;y<h-4;y++) for(let x=4;x<w-4;x++) {
    const i=y*w+x
    if(fine[i]<lighting[i]*.65 && lighting[i]-fine[i]>22) dark[i]=1
  }
  const holes=components(dark,w,h,Math.max(48,Math.round(w*h*(.0008+level*.0003))),false,true)
  if(!holes || holes.count<4 || holes.count>24 || holes.width<w*.28 || holes.height<h*.23 ||
    holes.area/(holes.width*holes.height)<.11 || holes.area/(holes.width*holes.height)>.63) return null
  // Close small chips in the apertures and print clean, evenly weighted rims.
  const smoothed=blurred(holes.mask,w,h,2)
  const solid=Uint8Array.from(smoothed,value=>Number(value>=.48))
  const rim=blurred(solid,w,h,1+Math.floor(level/2))
  const raw=canvas(w,h)
  const ctx=raw.getContext('2d')
  const pixels=ctx.createImageData(w,h)
  for(let i=0;i<rim.length;i++) {
    if(rim[i]>.06 && rim[i]<.94) pixels.data[i*4+3]=255
  }
  ctx.putImageData(pixels,0,0)
  const mask=canvas(640,640), output=mask.getContext('2d')
  const ratio=540/Math.max(holes.width,holes.height)
  output.drawImage(raw,(640-holes.width*ratio)/2-holes.left*ratio,
    (640-holes.height*ratio)/2-holes.top*ratio,w*ratio,h*ratio)
  const binary=output.getImageData(0,0,640,640)
  const runs=[]
  for(let y=0;y<640;y++) {
    let start=-1
    for(let x=0;x<=640;x++) {
      const i=(y*640+x)*4+3
      const on=x<640 && binary.data[i]>=128
      if(x<640) binary.data[i]=on?255:0
      if(on && start<0) start=x
      if(!on && start>=0) {
        runs.push(`M${start} ${y+.5}h${x-start}`)
        start=-1
      }
    }
  }
  if(!runs.length) return null
  output.putImageData(binary,0,0)
  const linework=canvas(640,640), lines=linework.getContext('2d')
  lines.fillStyle='#fff'
  lines.fillRect(0,0,640,640)
  lines.drawImage(mask,0,0)
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640"><path fill="none" stroke="black" d="${runs.join('')}"/></svg>`
  return {mask:mask.toDataURL('image/png'),linework:linework.toDataURL('image/png'),signature:signature(mask),svg,complexity:'medium',method:'openwork'}
}

export function extractPattern(image, simplification=0, profile) {
  const organic=profile==='organic'
  const scale=360/Math.max(image.width,image.height)
  const w=Math.round(image.width*scale), h=Math.round(image.height*scale)
  if (Math.min(w,h)<24) return null
  const input=canvas(w,h)
  const ctx=input.getContext('2d')
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,w,h)
  ctx.drawImage(image,0,0,w,h)
  const pixelsIn=ctx.getImageData(0,0,w,h).data
  const gray=Float32Array.from({length:w*h},(_,i)=>.2126*pixelsIn[i*4]+.7152*pixelsIn[i*4+1]+.0722*pixelsIn[i*4+2])
  const fine=blurred(gray,w,h,1+Math.floor(simplification/2))
  const structure=blurred(fine,w,h,2+simplification)
  const lighting=blurred(fine,w,h,Math.max(8,Math.round(Math.min(w,h)*.075)))
  const aperturePattern=openwork(fine,lighting,w,h,simplification)
  if(aperturePattern) return aperturePattern
  const candidates=[]
  for(const mode of ['line','relief']) for(const sign of [-1,1]) {
    if(mode==='line' && sign===1) continue
    const mask=new Uint8Array(w*h)
    const trimX=organic?Math.max(3,Math.round(w*.06)):3
    const trimY=organic?Math.max(3,Math.round(h*.04)):3
    for(let y=trimY;y<h-trimY;y++) for(let x=trimX;x<w-trimX;x++) {
      const i=y*w+x
      const narrow=sign*(fine[i]-lighting[i])
      const broad=sign*(structure[i]-lighting[i])
      if(mode==='line' ? narrow>11+simplification*2 && broad>1.8 : narrow>7+simplification*2 && broad>4+simplification*1.4) mask[i]=1
    }
    for(const centered of [true,false]) {
      const candidate=components(mask,w,h,Math.max(12,Math.round(w*h*(.00022+simplification*.00021))),centered)
      if(!candidate) continue
      const {area,width,height,left,top,count}=candidate
      const density=area/(width*height)
      if(area<Math.max(70,w*h*.0015) || Math.min(width,height)<17 ||
        density>.64 || Math.max(width,height)/Math.min(width,height)>5) continue
      const offset=Math.hypot((left+width/2-w/2)/w,(top+height/2-h/2)/h)
      const profileWeight=organic && mode==='relief' && sign===1 ? 1.36 : 1
      const score=profileWeight*Math.sqrt(area)*(centered?(organic?1.5:1.23):1)/(1+4*offset+.05*count)
      candidates.push({...candidate,score})
    }
  }
  candidates.sort((a,b)=>b.score-a.score)
  const best=candidates[0]
  if (!best) return null
  const paths=trace(best.mask,w,simplification+(organic?1:0)).filter(path=>{
    if(!organic || path[0]===path.at(-1)) return true
    const xs=path.map(i=>i%w),ys=path.map(i=>Math.floor(i/w))
    const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys)
    const horizontal=(right-left)>.55*best.width && bottom-top<.045*best.height
    const vertical=(bottom-top)>.55*best.height && right-left<.045*best.width
    const nearEdgeX=Math.min(left-best.left,best.left+best.width-right)<.18*best.width
    const nearEdgeY=Math.min(top-best.top,best.top+best.height-bottom)<.18*best.height
    return !(horizontal && nearEdgeY || vertical && nearEdgeX)
  })
  if(!paths.length)return null
  const short=paths.filter(path=>path.length<Math.max(best.width,best.height)*.085).length
  if(paths.length>80 && short/paths.length>.86) return null
  const mask=canvas(640,640)
  const output=mask.getContext('2d')
  const ratio=540/Math.max(best.width,best.height)
  const x0=(640-best.width*ratio)/2-best.left*ratio
  const y0=(640-best.height*ratio)/2-best.top*ratio
  const point=i=>[Math.round(x0+(i%w)*ratio),Math.round(y0+Math.floor(i/w)*ratio)]
  const stroke=(organic?8:6)+simplification
  output.lineWidth=stroke
  output.lineCap=output.lineJoin='round'
  const commands=[]
  for(const path of paths) {
    const points=path.map(point)
    output.beginPath()
    output.moveTo(...points[0])
    let d=`M${points[0].join(' ')}`
    for(let i=1;i<points.length-1;i+=2) {
      const [x,y]=points[i], [nx,ny]=points[i+1]
      const end=[(x+nx)/2,(y+ny)/2]
      output.quadraticCurveTo(x,y,...end)
      d+=`Q${x} ${y} ${end.join(' ')}`
    }
    const last=points.at(-1)
    output.lineTo(...last)
    output.stroke()
    commands.push(d+`L${last.join(' ')}`)
  }
  const binary=output.getImageData(0,0,640,640)
  for(let i=3;i<binary.data.length;i+=4) binary.data[i]=binary.data[i]>=110?255:0
  output.putImageData(binary,0,0)
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640"><path fill="none" stroke="black" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" d="${commands.join('')}"/></svg>`
  const linework=canvas(640,640)
  const lines=linework.getContext('2d')
  lines.fillStyle='#fff'
  lines.fillRect(0,0,640,640)
  lines.drawImage(mask,0,0)
  const density=best.area/(best.width*best.height)
  const complexity=best.count>16 || density>.58 ? 'complex' : best.count>6 || density>.36 ? 'medium' : 'simple'
  return {mask:mask.toDataURL('image/png'),linework:linework.toDataURL('image/png'),signature:signature(mask),svg,complexity}
}
