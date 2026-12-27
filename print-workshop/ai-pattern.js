const primary='https://huangshan-hui-print.latterpuffin16.chatgpt.site'
const backup='https://yvettelu817-star.github.io'
const endpoint = new URL('/api/workshop-pattern', location.origin===backup?primary:location.origin)
const size=640

function canvas(width=size,height=size) {
  return Object.assign(document.createElement('canvas'),{width,height})
}

export async function editPattern(cropped,signal) {
  const photo=await new Promise(resolve=>cropped.toBlob(resolve,'image/jpeg',.9))
  if(!photo) throw new Error('无法读取裁剪后的照片。')
  const response=await fetch(endpoint,{method:'POST',credentials:'include',headers:{'X-Pattern-Upload-Consent':'crop-openai-edit-v1'},body:photo,signal})
  if(!response.ok) {
    const error=await response.json().catch(()=>null)
    throw new Error(error?.message??'图像编辑服务暂不可用，请稍后重试。')
  }
  if(!response.headers.get('Content-Type')?.startsWith('image/png')) throw new Error('没有收到可用的线稿图片。')
  const url=URL.createObjectURL(await response.blob())
  try {
    const image=new Image()
    image.src=url
    await image.decode()
    return makePatternMask(image)
  } finally { URL.revokeObjectURL(url) }
}

export function makePatternMask(image) {
  const scale=Math.min(1,1600/Math.max(image.width,image.height))
  const sample=canvas(Math.max(1,Math.round(image.width*scale)),Math.max(1,Math.round(image.height*scale)))
  const {width,height}=sample
  const ctx=sample.getContext('2d',{willReadFrequently:true})
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,width,height)
  ctx.drawImage(image,0,0,width,height)
  const rgba=ctx.getImageData(0,0,width,height).data
  let left=width, top=height, right=-1, bottom=-1, ink=0
  const dark=Uint8Array.from({length:width*height},(_,i)=>{
    const p=i*4
    return .299*rgba[p]+.587*rgba[p+1]+.114*rgba[p+2]<188?1:0
  })
  for(let i=0;i<dark.length;i++) {
    if(!dark[i]) continue
    const x=i%width,y=Math.floor(i/width)
    left=Math.min(left,x);right=Math.max(right,x)
    top=Math.min(top,y);bottom=Math.max(bottom,y)
    ink++
  }
  if(ink<32 || ink>dark.length*.58 || right-left<8 || bottom-top<8) {
    throw new Error('这次转译未得到清晰的黑白线稿，请重新裁剪或拍摄。')
  }
  const w=right-left+1,h=bottom-top+1
  const pixels=ctx.createImageData(width,height)
  for(let i=0;i<dark.length;i++) if(dark[i]) pixels.data[i*4+3]=255
  ctx.putImageData(pixels,0,0)
  const mask=canvas(), output=mask.getContext('2d')
  const fit=584/Math.max(w,h), dw=w*fit, dh=h*fit
  output.drawImage(sample,left,top,w,h,(size-dw)/2,(size-dh)/2,dw,dh)
  const binary=output.getImageData(0,0,size,size)
  const core=new Uint8Array(size*size)
  for(let i=0;i<core.length;i++) core[i]=Number(binary.data[i*4+3]>=52)
  // Broaden the strokes in board coordinates. Dense reliefs get less expansion
  // so the white spaces between petals, needles and veins remain readable.
  const density=ink/(w*h)
  const radius=density>.30 ? 1 : density>.15 ? 2 : 3
  const offsets=[]
  for(let dy=-radius;dy<=radius;dy++) for(let dx=-radius;dx<=radius;dx++) {
    if(dx*dx+dy*dy<=radius*radius) offsets.push([dx,dy])
  }
  for(let i=0;i<core.length;i++) {
    if(!core[i])continue
    const x=i%size,y=Math.floor(i/size)
    for(const [dx,dy] of offsets) {
      const xx=x+dx,yy=y+dy
      if(xx>=0 && xx<size && yy>=0 && yy<size) binary.data[(yy*size+xx)*4+3]=255
    }
  }
  for(let i=3;i<binary.data.length;i+=4) binary.data[i]=binary.data[i]===255 ?255:0
  output.putImageData(binary,0,0)
  const paper=canvas(), lines=paper.getContext('2d')
  lines.fillStyle='#fff'
  lines.fillRect(0,0,size,size)
  lines.drawImage(mask,0,0)
  return {mask:mask.toDataURL('image/png'),linework:paper.toDataURL('image/png')}
}
