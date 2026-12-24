const directory = new URL('./pattern-library/',import.meta.url)
const runtimeUrl = new URL('../tea/model/ort.wasm.min.mjs',import.meta.url)
const dimension = 1152
let loading

async function checked(url) {
  const response=await fetch(url)
  if(!response.ok) throw new Error('纹样库暂不可用')
  return response
}

async function load() {
  const manifest=await (await checked(new URL('manifest.json',directory))).json()
  if(manifest.dimension!==dimension || !manifest.rows?.length) throw new Error('纹样库格式不符合预期')
  const [runtime,bytes,model]=await Promise.all([
    import(runtimeUrl.href),
    checked(new URL('vectors.bin',directory)).then(r=>r.arrayBuffer()),
    checked(new URL('encoder.onnx',directory)).then(r=>r.arrayBuffer())
  ])
  const vectors=new Float32Array(bytes)
  if(vectors.length!==manifest.rows.length*dimension) throw new Error('纹样库数据不完整')
  runtime.env.wasm.wasmPaths=new URL('.',runtimeUrl).href
  runtime.env.wasm.numThreads=1
  const session=await runtime.InferenceSession.create(model,{executionProviders:['wasm']})
  return {runtime,session,vectors,manifest}
}

function views(image) {
  const canvas=Object.assign(document.createElement('canvas'),{width:224,height:224})
  const context=canvas.getContext('2d')
  const scale=208/Math.max(image.width,image.height)
  const w=Math.round(image.width*scale),h=Math.round(image.height*scale)
  context.fillStyle='#fff'
  context.fillRect(0,0,224,224)
  context.drawImage(image,Math.floor((224-w)/2),Math.floor((224-h)/2),w,h)
  const pixels=context.getImageData(0,0,224,224).data
  const plane=224*224
  const gray=new Uint8Array(plane), hist=new Uint32Array(256)
  for(let i=0;i<plane;i++) {
    gray[i]=Math.round(.299*pixels[i*4]+.587*pixels[i*4+1]+.114*pixels[i*4+2])
    hist[gray[i]]++
  }
  let low=0,high=255
  for(let count=plane*.01;low<255 && hist[low]<=count;low++)count-=hist[low]
  for(let count=plane*.01;high>0 && hist[high]<=count;high--)count-=hist[high]
  const output=new Float32Array(plane*6)
  const mean=[.485,.456,.406], sd=[.229,.224,.225]
  for(let c=0;c<3;c++) for(let i=0;i<plane;i++) {
    const tone=high>low ? Math.max(0,Math.min(255,(gray[i]-low)*255/(high-low))) : gray[i]
    output[c*plane+i]=(pixels[i*4+c]/255-mean[c])/sd[c]
    output[(c+3)*plane+i]=(tone/255-mean[c])/sd[c]
  }
  return output
}

const profiles={
  '花卉纹':'organic','卷草纹':'organic','云纹族':'organic','如意纹':'organic',
  '回纹':'geometric','几何纹':'geometric'
}

export async function retrievePattern(image) {
  loading ??= load().catch(error=>{ loading=null; throw error })
  const {session,runtime,vectors,manifest}=await loading
  const {embedding}=await session.run({views:new runtime.Tensor('float32',views(image),[2,3,224,224])})
  const ranked=manifest.rows.map((row,i)=>{
    let score=0
    for(let j=0;j<dimension;j++) score+=embedding.data[j]*vectors[i*dimension+j]
    return {...row,score}
  }).sort((a,b)=>b.score-a.score)
  const references=ranked.slice(0,5)
  const votes=new Map()
  for(const row of references) for(const tag of row.tags) {
    if(!profiles[tag] || row.score<.62)continue
    const vote=votes.get(tag) ?? {count:0,weight:0}
    vote.count++
    vote.weight+=row.score-.5
    votes.set(tag,vote)
  }
  const strong=(tag,vote)=>vote.count>=2 || (references[0].score>=.92 && references[0].tags.includes(tag))
  const eligible=[...votes].filter(([tag,vote])=>strong(tag,vote))
  // Broad geometry labels co-occur with specific motifs such as meanders.
  const specific=eligible.filter(([tag])=>tag!=='几何纹')
  const [best,next]=(specific.length?specific:eligible).sort((a,b)=>b[1].weight-a[1].weight)
  const tag=best && best[1].weight>(next?.[1].weight??0)*1.18 ? best[0] : null
  return {tag,profile:profiles[tag],references,attribution:manifest.attribution}
}
