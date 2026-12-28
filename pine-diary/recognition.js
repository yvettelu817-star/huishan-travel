const primary='https://huangshan-hui-print.latterpuffin16.chatgpt.site'
const endpoint=new URL('/api/pine/recognize',location.hostname==='yvettelu817-star.github.io'?primary:location.origin)

export function pineConsent() {
  return `<p><label><input type="checkbox" id="pine-upload-consent" autocomplete="off">
    我同意将本次松树照片发送到 OpenAI 视觉识别 API，仅用于本次识别。</label></p>
    <button class="pill primary" id="pine-upload" type="button" disabled>上传并识别</button>`
}

export function enablePineUpload(dialog, callback) {
  const consent=dialog.querySelector('#pine-upload-consent')
  const upload=dialog.querySelector('#pine-upload')
  consent.checked=false
  consent.addEventListener('change',()=>{upload.disabled=!consent.checked})
  upload.addEventListener('click',async ()=>{
    if(!consent.checked || upload.disabled)return
    consent.disabled=true
    upload.disabled=true
    await callback()
  })
}

export async function recognizePine(photo,{game,stationId,signal}) {
  const response=await fetch(endpoint,{method:'POST',credentials:'include',signal,
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({photo,game,stationId,consent:'pine-openai-v1'})
  })
  const result=await response.json().catch(()=>null)
  if(!response.ok)throw new Error(result?.message??'识别服务暂不可用，请稍后重试。')
  if(!['famous_pine','ordinary_pine','non_pine','uncertain'].includes(result?.classification) ||
    (result.classification==='famous_pine' && (result.confidenceLevel!=='high' || !result.treeId || !result.treeName))) {
    throw new Error('没有收到有效识别结果，请重新拍摄。')
  }
  return result
}
