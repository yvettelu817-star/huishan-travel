import { teaClasses } from './tea-classes.js?v=tea-four-shapes'

const means=[.485,.456,.406]
const deviations=[.229,.224,.225]

function gameUrl(path) {
  const url=new URL(path,location.href)
  if (url.origin!==location.origin) throw new Error('Tea model files must be hosted with the game')
  return url.href
}

export function createLocalTeaModel(metadataUrl) {
  let loading
  const load=()=>loading ??= (async()=>{
    const response=await fetch(gameUrl(metadataUrl))
    if (!response.ok) throw new Error('Tea model metadata unavailable')
    const metadata=await response.json()
    if (metadata.classes?.join(',')!==Object.keys(teaClasses).join(',') ||
      !(metadata.threshold>=0 && metadata.threshold<=1.01) || !(metadata.temperature>=.1 && metadata.temperature<=10) || metadata.size!==224) {
      throw new Error('Invalid tea model metadata')
    }
    const runtimeUrl=gameUrl(metadata.runtime)
    const runtime=await import(runtimeUrl)
    runtime.env.wasm.wasmPaths=new URL('.',runtimeUrl).href
    runtime.env.wasm.numThreads=1
    const session=await runtime.InferenceSession.create(gameUrl(metadata.model),{executionProviders:['wasm']})
    return {metadata,runtime,session}
  })().catch(error=>{loading=undefined;throw error})
  return async (photo,{signal}={})=>{
    const {metadata,runtime,session}=await load()
    signal?.throwIfAborted()
    const image=await createImageBitmap(photo)
    const size=metadata.size
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=size
    const context=canvas.getContext('2d',{willReadFrequently:true})
    try {
      const scale=size/Math.max(image.width,image.height)
      const width=Math.round(image.width*scale),height=Math.round(image.height*scale)
      context.fillStyle='rgb(124,116,104)'
      context.fillRect(0,0,size,size)
      context.drawImage(image,Math.floor((size-width)/2),Math.floor((size-height)/2),width,height)
    } finally { image.close() }
    const pixels=context.getImageData(0,0,size,size).data
    const plane=size*size
    const tensor=new Float32Array(plane*3)
    for (let c=0;c<3;c++) {
      for (let i=0;i<plane;i++) tensor[c*plane+i]=(pixels[i*4+c]/255-means[c])/deviations[c]
    }
    const output=await session.run({image:new runtime.Tensor('float32',tensor,[1,3,size,size])})
    signal?.throwIfAborted()
    const logits=Array.from(output.logits.data)
    if (logits.length!==Object.keys(teaClasses).length || !logits.every(Number.isFinite)) throw new Error('Invalid classifier output')
    const largest=Math.max(...logits)
    const index=logits.indexOf(largest)
    const confidence=1/logits.reduce((sum,logit)=>sum+Math.exp((logit-largest)/(metadata.temperature ?? 1)),0)
    return {shape:metadata.classes[index],confidence,threshold:metadata.threshold}
  }
}
