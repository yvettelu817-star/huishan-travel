import { retrievePattern } from './retrieval.js?v=motif-confirm'
import { corners, validCorners, rectify } from './perspective.js?v=trace-outline'
import { readStops, writeStop } from '../journey-data.js'
import { signature, extractPattern, identify } from './extract.js?v=openwork-v2'
import { openCamera, stopCamera, capturePhoto } from '../pine-diary/camera.js'
import { makeCanvas, patternMask, createCoverage, inks, papers, stamp, transferPrint, rubbedImpression, tintedMask, paperSurface, paperImages } from './printing.js?v=pattern-coverage'
import { collection } from './storage.js?v=new-round'

const root = document.querySelector('#workshop')
const viewport = window.visualViewport
const standalone = matchMedia('(display-mode: standalone)')
function fitStage() {
  const visible = Math.min(innerHeight, viewport?.height ?? innerHeight)
  const full = window.screen.height
  const gap = full - visible
  const installed = standalone.matches || navigator.standalone === true
  const useScreen = installed && full > window.screen.width &&
    Math.abs(window.screen.width - innerWidth) <= 2 &&
    (viewport?.scale ?? 1) === 1 && gap >= 0 && gap <= 100
  document.documentElement.style.setProperty('--camera-height', visible + 'px')
  document.documentElement.style.setProperty('--workshop-height', useScreen ? full + 'px' : '100dvh')
  document.documentElement.style.setProperty('--workshop-extra', useScreen ? gap + 'px' : '0px')
}
window.addEventListener('resize',fitStage)
window.addEventListener('pageshow',fitStage)
viewport?.addEventListener('resize',fitStage)
standalone.addEventListener('change',fitStage)
fitStage()

const byId = id => document.getElementById(id)
const button = (id,label,kind='secondary') => `<button type="button" id="${id}" class="${kind}">${label}</button>`
const on = (id,fn) => byId(id).addEventListener('click',fn)
const actions = (...items) => `<div class="print-actions">${items.join('')}</div>`
const imageDir = './assets/workshop/'
const artDir = imageDir + 'new/'
const artworkNames = { window:'window_lattice',gate:'meander',tile:'diamond_flower',fish:'double_fish' }
const paperNames = { xuan:'xuan',bamboo:'maobian',mulberry:'chupi' }
const inkNames = { soot:'black',red:'vermilion',blue:'blue' }
const artwork = new Map()
const asset = name => artDir + name + '.webp'
const img = (name,alt='',className='') => `<img class="${className}" src="${asset(name)}" alt="${alt}">`
function loadArt(name) {
  const image = new Image()
  image.src = asset(name)
  return image.decode().then(()=>image)
}
const photoMasks = new WeakMap()
const maskFor = (card,mirrored=false) => patternMask(card.photoDerived ? null : card.paths,mirrored,
  card.photoDerived ? photoMasks.get(card) : artwork.get(card.id))
const exit = () => location.assign('./#route')
const titles = { carve:'循线刻版', materials:'选纸选墨', ink:'刷色上版', press:'覆纸印制', result:'揭纸成画' }
const unlocked = () => Boolean(readStops().xixinan?.time)
let cards, references, state = null, stream, generation = 0
const captureHint='寻找徽州建筑中的窗棂、木雕、砖雕或石雕，将一个完整纹样收入取景框。'
const detailHint='这个纹样的细节有点丰富，小布建议你选择其中一个完整的小纹样进行拍摄哦！'
let facing = 'environment'

async function loadCards() {
  const response = await fetch('./print-workshop/patterns.json')
  if (!response.ok) throw new Error('纹样图鉴暂未加载，请重试。')
  return response.json()
}
function closeCamera() {
  generation++
  stopCamera(stream)
  stream = null
}
function screen(phase,title,markup,back=cover) {
  closeCamera()
  root.dataset.phase = phase
  root.innerHTML = `<header><button type="button" id="back" aria-label="返回">${img('controls/back')}</button><h1 tabindex="-1">${phase==='cover' ? img('controls/cover-title',title) : phase==='collect' ? img('controls/pickup-title',title) : phase==='result' ? img('controls/result-title',title) : ['carve','materials','ink','press'].includes(phase) ? img('controls/stage-'+phase,title) : title}</h1></header><section class="print-screen">${markup}</section>`
  on('back',back)
  root.querySelector('h1').focus({preventScroll:true})
}
function cover() {
  state = null
  screen('cover','徽州拾纹',`<p class="print-cover-subtitle">寻一方徽州纹样，印一张旅途记忆</p>
    <div class="print-cover-actions">${button('start',unlocked() ? '开始拾纹' : '西溪南打卡后解锁','primary')}
    ${actions(button('catalog',img('controls/cover-catalog')+'纹样图鉴'),button('gallery',img('controls/cover-gallery')+'我的版画'))}</div>`,exit)
  byId('start').disabled = !unlocked()
  on('start',collect)
  on('catalog',catalog)
  on('gallery',gallery)
}
function collect() {
  screen('collect','拾取纹样',`<p class="pickup-intro">选择喜欢的纹样，或寻找实景中的纹样</p>
    <figure class="photo-example" role="img" aria-label="小布举着相机，在徽州院落里寻找窗棂纹样"></figure>
    ${button('photo','<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 11a3 3 0 0 1 3-3h4l2-3h8l2 3h4a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3Z"/><circle cx="16" cy="17" r="5"/></svg>拍照识纹','primary')}
    ${button('pickup-album','从相册选择 ›','pickup-album')}
    <input type="file" accept="image/*" id="file" hidden>
    <p id="camera-status" class="pickup-status" role="status"></p>
    <h2>纹样模板</h2><div class="sample-grid" id="samples"></div>`)
  for (const card of cards) {
    const option=document.createElement('button')
    const preview=makeCanvas()
    preview.getContext('2d').drawImage(tintedMask(maskFor(card),({window:'#cd8129',gate:'#2d669a',tile:'#5f8c40',fish:'#c96650'}[card.id] ?? '#56814c')),0,0)
    preview.setAttribute('aria-hidden','true')
    option.append(preview,document.createTextNode(card.title))
    option.addEventListener('click',()=>{
      start(card,'template')
    })
    byId('samples').append(option)
  }
  on('photo',camera)
  bindPhotoInput('pickup-album')
}
function camera() {
  screen('camera','拍摄纹样',`<div class="print-camera-preview">
      <video id="feed" autoplay muted playsinline></video>
      <div class="viewfinder" aria-hidden="true"></div>
    </div>
    <footer class="print-camera-footer">
      <p id="camera-status" role="status">${captureHint}</p>
      <div class="print-camera-controls">
      <button type="button" id="upload" aria-label="相册"><svg viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="5" width="26" height="22" rx="4"/><path d="m4 24 8-8 5 5 4-4 7 7"/><circle cx="22" cy="12" r="2"/></svg></button>
      <button type="button" id="shutter" aria-label="拍照" disabled>拍照</button>
      <button type="button" id="flip" aria-label="切换镜头"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 11a3 3 0 0 1 3-3h4l2-3h8l2 3h4a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3Z"/><path d="M11 16a6 6 0 0 1 10-2l2 2m0-4v4h-4m2 3a6 6 0 0 1-10 2l-2-2m0 4v-4h4"/></svg></button>
      </div>
    </footer>
    <input type="file" accept="image/*" id="file" hidden>`,collect)
  const token=generation
  void openCamera(facing).then(async candidate=>{
    if (generation!==token) return stopCamera(candidate)
    stream=candidate
    byId('feed').srcObject=stream
    await byId('feed').play()
    if (generation===token) byId('shutter').disabled=false
  }).catch(error=>{
    if (generation!==token) return
    stopCamera(stream)
    stream=null
    byId('camera-status').textContent=!window.isSecureContext
      ? '实时取景需要 HTTPS 或电脑本机地址。也可以从相册上传。'
      : error.name==='NotAllowedError' ? '请在浏览器设置中允许相机权限，或从相册上传。'
      : '当前设备无法开启相机，可以从相册上传。'
  })
  bindPhotoInput('upload')
  on('flip',()=>{ facing=facing==='environment'?'user':'environment';camera() })
  on('shutter',()=>{
    try {
      const feed=byId('feed')
      const bounds=feed.getBoundingClientRect()
      const frame=root.querySelector('.viewfinder').getBoundingClientRect()
      const scale=Math.max(bounds.width/feed.videoWidth,bounds.height/feed.videoHeight)
      const width=feed.videoWidth*scale, height=feed.videoHeight*scale
      const left=bounds.left+(bounds.width-width)/2
      const top=bounds.top+(bounds.height-height)/2
      const trim=fraction=>Math.max(0,Math.min(80,Math.round(fraction*100)))
      void preparePhoto(capturePhoto(feed),token,{
        left:trim((frame.left-left)/width),right:trim((left+width-frame.right)/width),
        top:trim((frame.top-top)/height),bottom:trim((top+height-frame.bottom)/height)
      })
    } catch { byId('camera-status').textContent='相机尚未准备好。' }
  })
}
function bindPhotoInput(trigger) {
  const token = generation
  on(trigger,()=>byId('file').click())
  byId('file').addEventListener('change',async event=>{
    const file=event.target.files[0]
    event.target.value=''
    if (!file) return
    void preparePhoto(file,token)
  })
}

async function preparePhoto(original,token,crop={left:0,right:0,top:0,bottom:0}) {
  const status=byId('camera-status')
  const source=typeof original==='string' ? original : URL.createObjectURL(original)
  stopCamera(stream)
  stream=null
  const shutter=byId('shutter')
  if (shutter) shutter.disabled=true
  try {
    const image=new Image()
    image.src=source
    await image.decode()
    if(generation!==token) return
    editPhoto({original,image,rotation:0,crop})
  } catch {
    if(generation===token) status.textContent='无法读取照片，请从相册重新选取；也可返回后重新拍摄。'
  } finally {
    if(typeof original!=='string') URL.revokeObjectURL(source)
  }
}

function editPhoto(photo) {
  screen('crop','裁剪纹样',`<p class="print-hint">拖动四个角贴合纹样所在平面。只框住一个纹样，裁掉箭头、边框及相邻图案。</p>
    <div class="perspective-preview"><canvas id="crop-preview" aria-label="裁剪预览"></canvas>
      <svg id="crop-guide" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none"><polygon/></svg>
      ${['左上','右上','右下','左下'].map((label,i)=>`<button class="crop-corner" type="button" aria-label="移动${label}角" data-corner="${i}"></button>`).join('')}
    </div>
    <div class="crop-controls">${Object.entries({left:'裁掉左侧',right:'裁掉右侧',top:'裁掉上方',bottom:'裁掉下方'}).map(([edge,label])=>
      `<label>${label}<input id="crop-${edge}" type="range" min="0" max="80" value="${photo.crop[edge]}"></label>`).join('')}</div>
    ${actions(button('rotate','旋转 90°'),button('crop-accept','确认并提取','primary'))}`,camera)
  const preview=byId('crop-preview')
  const {image}=photo
  photo.corners ??= corners.map(point=>[...point])
  const guide=byId('crop-guide')
  const handles=[...root.querySelectorAll('.crop-corner')]
  function drawCorners() {
    guide.querySelector('polygon').setAttribute('points',photo.corners.map(([x,y])=>`${x*100},${y*100}`).join(' '))
    handles.forEach((handle,i)=>{
      handle.style.left=photo.corners[i][0]*100+'%'
      handle.style.top=photo.corners[i][1]*100+'%'
    })
  }
  function moveCorner(i,x,y) {
    const clamp=n=>Math.max(0,Math.min(1,n))
    const updated=photo.corners.map((point,index)=>index===i?[clamp(x),clamp(y)]:point)
    if(validCorners(updated)) { photo.corners=updated; drawCorners() }
  }
  handles.forEach((handle,i)=>{
    handle.addEventListener('pointerdown',event=>handle.setPointerCapture(event.pointerId))
    handle.addEventListener('pointermove',event=>{
      if(!handle.hasPointerCapture(event.pointerId)) return
      const rect=guide.getBoundingClientRect()
      moveCorner(i,(event.clientX-rect.left)/rect.width,(event.clientY-rect.top)/rect.height)
    })
    handle.addEventListener('keydown',event=>{
      const offset={ArrowLeft:[-.01,0],ArrowRight:[.01,0],ArrowUp:[0,-.01],ArrowDown:[0,.01]}[event.key]
      if(!offset)return
      event.preventDefault()
      moveCorner(i,photo.corners[i][0]+offset[0],photo.corners[i][1]+offset[1])
    })
  })
  const rotated=document.createElement('canvas')
  function redraw() {
    const turn=photo.rotation%2
    const scale=Math.min(1,1200/Math.max(image.width,image.height))
    rotated.width=Math.round((turn?image.height:image.width)*scale)
    rotated.height=Math.round((turn?image.width:image.height)*scale)
    const ctx=rotated.getContext('2d')
    ctx.translate(rotated.width/2,rotated.height/2)
    ctx.rotate(photo.rotation*Math.PI/2)
    ctx.drawImage(image,-image.width*scale/2,-image.height*scale/2,image.width*scale,image.height*scale)
    const {left,right,top,bottom}=photo.crop
    preview.width=Math.max(1,Math.round(rotated.width*(100-left-right)/100))
    preview.height=Math.max(1,Math.round(rotated.height*(100-top-bottom)/100))
    preview.style.width=Math.min(root.clientWidth-60,innerHeight*.40*preview.width/preview.height)+'px'
    preview.getContext('2d').drawImage(rotated,rotated.width*left/100,rotated.height*top/100,preview.width,preview.height,0,0,preview.width,preview.height)
  }
  for(const [edge,opposite] of Object.entries({left:'right',right:'left',top:'bottom',bottom:'top'})) {
    const input=byId('crop-'+edge)
    input.addEventListener('input',()=>{
      photo.crop[edge]=Math.min(Number(input.value),85-photo.crop[opposite])
      input.value=photo.crop[edge]
      redraw()
    })
  }
  on('rotate',()=>{
    photo.rotation=(photo.rotation+1)%4
    photo.corners=[photo.corners[3],...photo.corners.slice(0,3)].map(([x,y])=>[1-y,x])
    drawCorners()
    const {left,right,top,bottom}=photo.crop
    photo.crop={left:bottom,right:top,top:left,bottom:right}
    for(const edge of Object.keys(photo.crop)) byId('crop-'+edge).value=photo.crop[edge]
    redraw()
  })
  on('crop-accept',()=>confirmPhoto(photo,rectify(preview,photo.corners),0))
  redraw()
  drawCorners()
}

function confirmPhoto(photo,cropped,level,retrieval) {
  screen('confirm','确认纹样',`<p class="confirm-intro">将实景纹样转化为刻版线稿</p>
    <div class="print-compare"><figure><img id="source-photo" alt="实景原照"><figcaption>实景原照</figcaption></figure><span class="confirm-arrow" aria-hidden="true">→</span>
    <figure><img id="linework" alt="从照片提取的黑白线稿" hidden><figcaption>提取纹样</figcaption></figure></div>
    <div class="confirm-recognition" role="status"><strong id="line-caption">正在提取纹样…</strong><p id="pattern-kind" hidden></p></div>
    <figure id="pattern-preview" hidden><img id="pattern-large" alt="放大的刻版线稿"></figure>
    <p id="pattern-status" class="print-hint" role="status"></p>
    <small id="pattern-credit" hidden></small>
    ${actions(button('recrop','重新裁剪'),button('simplify',level?'进一步简化':'尝试简化'))}
    ${actions(button('retake','重新拍摄'),button('accept','使用此纹样','primary'))}`,()=>editPhoto(photo))
  const source=byId('source-photo')
  if(typeof photo.original==='string') source.src=photo.original
  else {
    const url=URL.createObjectURL(photo.original)
    source.src=url
    void source.decode().catch(()=>{}).finally(()=>URL.revokeObjectURL(url))
  }
  on('retake',camera)
  on('recrop',()=>editPhoto(photo))
  byId('simplify').disabled=true
  byId('accept').disabled=true
  const token=generation
  requestAnimationFrame(()=>requestAnimationFrame(async ()=>{
    if(generation!==token) return
    try {
      byId('line-caption').textContent='正在检索同类纹样…'
      retrieval ??= await retrievePattern(cropped).catch(()=>({tag:null,references:[]}))
      if(generation!==token) return
      const credit=byId('pattern-credit')
      if(retrieval.attribution) {
        credit.hidden=false
        credit.textContent=retrieval.attribution
      }
      on('simplify',()=>confirmPhoto(photo,cropped,level+1,retrieval))
      byId('simplify').disabled=level>=3
      const extracted=extractPattern(cropped,level,retrieval.profile)
      if(!extracted) {
        byId('line-caption').textContent='暂未提取到清晰图案'
        byId('pattern-status').textContent='检测到的边缘不足以形成完整纹样。请重新裁剪，让雕花占满取景框，避开周围墙面。'
        return
      }
      const match=cards.find(card=>card.id===identify(extracted.signature,references))
      const title=extracted.method==='openwork' ? '镂空纹样' : retrieval.tag??match?.title??'自定义纹样'
      const mask=new Image()
      mask.src=extracted.mask
      await mask.decode()
      if(generation!==token) return
      const linework=byId('linework')
      linework.src=extracted.linework
      linework.hidden=false
      byId('line-caption').textContent=title==='自定义纹样'?'线稿已提取':'识别到相似纹样'
      const kind=byId('pattern-kind')
      kind.textContent=title
      kind.hidden=false
      byId('pattern-large').src=extracted.linework
      byId('pattern-preview').hidden=false
      const needsReview=extracted.complexity==='complex' && level===0
      byId('pattern-status').textContent=needsReview ? detailHint : '请核对线稿。可重新裁剪并拖动四角校正透视，黑色线条会印在纸上。'
      const card={id:'photo',title,photoDerived:true,pattern:{
        original:photo.original,cropped:cropped.toDataURL('image/png'),linework:extracted.linework,
        mask:extracted.mask,svg:extracted.svg,complexity:extracted.complexity,status:'extracted',category:retrieval.tag??match?.id??'custom',references:retrieval.references.map(({id,name,source})=>({id,name,source})),attribution:retrieval.attribution
      }}
      photoMasks.set(card,mask)
      byId('accept').disabled=needsReview
      on('accept',()=>start(card,'photo'))
    } catch {
      if(generation!==token) return
      byId('line-caption').textContent='提取失败，请重新裁剪或拍摄。'
    }
  }))
}
function start(card,source) {
  state={ id:crypto.randomUUID(), card, source, ink:'red', paper:'xuan', progress:{} }
  showStage('carve')
}
function showStage(stage) {
  if (!unlocked() || !state) return cover()
  if (stage==='materials') return materials()
  if (stage==='result') return result()
  const props={
    carve:{ hint:'沿浅色区域滑动刻刀，保留深色纹样。', tool:'刻刀', art:'carving_knife', meter:'刻版进度', reset:'重新刻版', next:'选纸选墨', target:'materials', threshold:90 },
    ink:{ hint:'拖动排刷，把印色刷在木版凸起的纹样上。', tool:'排刷', art:'flat_brush', meter:'上色进度', reset:'重新上色', next:'覆纸印制', target:'press', threshold:100 },
    press:{ hint:'滑动棕擦，均匀按压，让印纹逐步显现。', tool:'木柄棕擦', art:'palm_rubbing_tool', meter:'印制进度', reset:'重新印制', next:'揭纸成画', target:'result', threshold:100 }
  }[stage]
  screen(stage,titles[stage],`<p class="print-hint">${props.hint}</p>
    <div class="work-tools">
      ${stage==='carve' ? '' : img('props/ink_'+inkNames[state.ink],'印色','stage-ink')}
      ${img('mascot/stage-'+stage,'小布','bench-mascot')}
    </div>
    <div class="printing-board"><canvas id="board" width="640" height="640" aria-label="${props.hint}"></canvas><span id="tool" class="print-tool" aria-hidden="true" hidden>${img('props/'+props.art)}</span></div>
    <label class="print-meter">${props.meter} <output id="percent"></output><progress id="progress" max="100" value="0"></progress></label>
    ${actions(button('reset',props.reset),button('next',props.next,'primary'))}`,
    stage==='carve' ? collect : ()=>showStage(stage==='ink'?'materials':'ink'))
  const round=state
  const board=byId('board')
  const mask=maskFor(state.card,true)
  const coverage=createCoverage(mask,stage,state.progress[stage])
  const ctx=board.getContext('2d')
  const inked = stage==='press' ? createCoverage(mask,'ink',state.progress.ink) : null
  const grain=makeCanvas()
  const wood=grain.getContext('2d')
  wood.fillStyle='#eab879'
  wood.fillRect(0,0,640,640)
  for(let i=0;i<36;i++){
    wood.strokeStyle=i%3?'#ad703729':'#fff0b75c'
    wood.lineWidth=2+i%4
    wood.beginPath()
    wood.moveTo(0,i*19)
    wood.quadraticCurveTo(290,i*19+18,640,i*19)
    wood.stroke()
  }
  const paper=makeCanvas()
  paperSurface(paper.getContext('2d'),state.paper)
  const relief=tintedMask(mask,stage==='carve'?'#925a32':'#fbe7b5')
  const reliefShadow=tintedMask(mask,'#a3683c')
  const cuts = stage === 'ink' ? createCoverage(mask,'carve',state.progress.carve) : coverage
  const guide = cuts.guide && tintedMask(cuts.guide,'#fff1c5')
  function drawWood() {
    ctx.drawImage(grain,0,0)
    if (stage==='carve') ctx.drawImage(guide,0,0)
    ctx.drawImage(tintedMask(cuts.guide,'#ba7e4d',cuts),0,0)
    ctx.drawImage(reliefShadow,2,4)
    ctx.drawImage(relief,0,0)
  }
  function render() {
    if(stage==='press') {
      ctx.drawImage(paper,0,0)
      ctx.save()
      ctx.globalAlpha = .4 * papers[state.paper].opacity
      ctx.drawImage(rubbedImpression(mask,state.ink,inked,coverage),0,0)
      ctx.restore()
    } else {
      drawWood()
      if(stage==='ink') ctx.drawImage(tintedMask(mask,inks[state.ink].color,coverage),0,0)
    }
    const percentage=coverage.percent
    byId('percent').value=percentage+'%'
    byId('progress').value=percentage
    byId('next').disabled=percentage<props.threshold
  }
  function recordProgress() {
    round.progress[stage]=coverage.values
  }
  let pointer, previous
  function move(event) {
    const rect=board.getBoundingClientRect()
    const point=[(event.clientX-rect.left)*640/rect.width,(event.clientY-rect.top)*640/rect.height]
    const from=previous??point
    if(Math.hypot(point[0]-from[0],point[1]-from[1])<.5) return
    const samples=Math.max(1,Math.ceil(Math.hypot(point[0]-from[0],point[1]-from[1])/3))
    for(let i=1;i<=samples;i++) coverage.mark(from.map((n,j)=>n+(point[j]-n)*i/samples))
    previous=point
    const tool=byId('tool')
    tool.hidden=false
    tool.style.left=(point[0]/6.4)+'%'
    tool.style.top=(point[1]/6.4)+'%'
    render()
  }
  board.addEventListener('pointerdown',event=>{
    if(pointer!==undefined || event.button!==0) return
    pointer=event.pointerId
    board.setPointerCapture(pointer)
    // Contact places the tool; coverage only grows while the hand moves.
    const rect=board.getBoundingClientRect()
    previous=[(event.clientX-rect.left)*640/rect.width,(event.clientY-rect.top)*640/rect.height]
    const tool=byId('tool')
    tool.hidden=false
    tool.style.left=(previous[0]/6.4)+'%'
    tool.style.top=(previous[1]/6.4)+'%'
  })
  board.addEventListener('pointermove',event=>{ if(event.pointerId===pointer) move(event) })
  for(const type of ['pointerup','pointercancel','lostpointercapture']) board.addEventListener(type,event=>{
    if(event.pointerId!==pointer) return
    pointer=previous=undefined
    if (board.isConnected) byId('tool').hidden=true
    recordProgress()
  })
  on('reset',()=>{ coverage.clear();recordProgress();render() })
  on('next',()=>{
    if(coverage.percent<props.threshold)return
    recordProgress()
    if(stage!=='press')return showStage(props.target)
    byId('next').disabled=true
    byId('reset').disabled=true
    byId('back').disabled=true
    board.classList.add('peel')
    setTimeout(()=>{ if(state===round && board.isConnected) showStage('result') },matchMedia('(prefers-reduced-motion: reduce)').matches?0:520)
  })
  render()
}

function materials() {
  const group=(name,label,items)=>`<fieldset><legend>${label}</legend><div class="material-grid">${Object.entries(items).map(([id,value])=>
    `<label><input type="radio" name="${name}" value="${id}" ${state[name]===id?'checked':''}>${img('props/'+(name==='ink'?'ink_'+inkNames[id]:'paper_stack_'+paperNames[id]),'','material-shape')}${value.label}</label>`).join('')}</div></fieldset>`
  screen('materials','选纸选墨',`${group('ink','选择印色',inks)}${group('paper','选择纸张',papers)}
    <canvas id="material-preview" width="640" height="640" aria-label="印色和纸张预览"></canvas>${button('begin-ink','开始刷色','primary')}`,()=>showStage('carve'))
  const mask=maskFor(state.card)
  const preview=()=>stamp(byId('material-preview'),mask,state.ink,state.paper)
  root.querySelectorAll('input').forEach(input=>input.addEventListener('change',()=>{
    state[input.name]=input.value
    if(input.name==='ink') delete state.progress.ink
    delete state.progress.press
    preview()
  }))
  on('begin-ink',()=>showStage('ink'))
  preview()
}

function result() {
  screen('result','揭纸成画',`<p class="result-message">${img('controls/result-message','你的徽州印记完成啦！')}</p>
    ${img('mascot/result-celebration','小布开心跃起','result-mascot')}
    <figure class="print-result">
      <canvas id="work" width="640" height="640" aria-label="完成版画"></canvas>
      ${img('props/result-clip','','result-clip result-clip-left')}
      ${img('props/result-clip','','result-clip result-clip-right')}
    </figure>
    <section class="result-plaque" aria-label="作品信息">
      <h2 id="work-title"></h2>
      <p>${inks[state.ink].label} · ${papers[state.paper].label}</p>
      <p class="result-complete"><span aria-hidden="true">✓</span> 制作完成</p>
    </section>
    <div class="result-actions">${button('save','收藏版画','primary')}${button('another','再做一张')}</div>
    <p id="result-status" class="result-status" role="status"></p>`,cover)
  byId('work-title').textContent=state.card.id==='window' ? '徽州窗棂纹' : state.card.title
  transferPrint(byId('work'),maskFor(state.card,true),state.ink,state.paper,state.progress)
  state.finishedAt ??= new Date().toISOString()
  try { if(unlocked()) writeStop('xixinan',{completed:true}) }
  catch { byId('result-status').textContent='旅程完成记录暂未同步。' }
  on('another',()=>{ state=null;collect() })
  on('save',async ()=>{
    const save=byId('save')
    save.disabled=true
    try {
      const {id,card,ink,paper,source,finishedAt}=state
      const image=byId('work').toDataURL('image/webp',.9)
      await collection('readwrite',store=>store.put({id,title:card.title,patternId:card.id,ink,paper,source,finishedAt,image,...(card.pattern ? {pattern:card.pattern} : {})}))
      if(save.isConnected) save.textContent='已收藏'
    } catch {
      if(save.isConnected) {
        save.disabled=false
        byId('result-status').textContent='收藏失败，请重试。'
      }
    }
  })
}

function catalog() {
  screen('catalog','纹样图鉴','<div class="catalog-list" id="entries"></div>')
  for(const card of cards){
    const section=document.createElement('article')
    const canvas=makeCanvas()
    const title=document.createElement('h2')
    const detail=document.createElement('p')
    canvas.getContext('2d').drawImage(tintedMask(maskFor(card),unlocked()?'#42633e':'#84827b'),0,0)
    title.textContent=card.title
    detail.textContent=(unlocked()?'已解锁 · ':'未解锁 · ')+card.description
    section.append(canvas,title,detail)
    byId('entries').append(section)
  }
}

async function gallery() {
  screen('gallery','我的版画','<div id="entries" class="catalog-list"></div><p id="gallery-status" role="status"></p>')
  const target=byId('entries')
  try {
    const works=await collection('readonly',store=>store.getAll())
    if(!target.isConnected)return
    for(const work of works.sort((a,b)=>b.finishedAt.localeCompare(a.finishedAt))){
      const entry=document.createElement('button')
      const image=new Image()
      image.src=work.image
      image.alt=''
      entry.append(image,document.createTextNode(work.title))
      entry.addEventListener('click',()=>detail(work))
      target.append(entry)
    }
    if(!works.length) byId('gallery-status').textContent='收藏的版画会出现在这里。'
  } catch {
    if(target.isConnected) byId('gallery-status').textContent='暂时无法读取收藏。'
  }
}

function detail(work) {
  screen('detail','版画详情','<img id="collected-print" alt="收藏的版画"><h2 id="collected-name"></h2><p id="collected-info"></p><a class="download" id="download" download="徽州拾纹.webp">下载版画</a>',gallery)
  byId('collected-print').src=work.image
  byId('download').href=work.image
  byId('collected-name').textContent=work.title
  byId('collected-info').textContent=[
    new Intl.DateTimeFormat('zh-CN',{dateStyle:'long',timeZone:'Asia/Shanghai'}).format(new Date(work.finishedAt)),
    work.source==='photo'?'实景照片':'传统纹样模板',papers[work.paper].label,inks[work.ink].label
  ].join(' · ')
}

function openEntry() {
  state = null
  const requested=new URLSearchParams(location.search).get('view')
  if(requested==='catalog') catalog()
  else if(requested==='gallery') void gallery()
  else cover()
}

window.addEventListener('pagehide',closeCamera)
try {
  cards=await loadCards()
  await Promise.all([
    ...Object.entries(artworkNames).map(async ([id,name])=>artwork.set(id,await loadArt('patterns/'+name))),
    ...Object.entries(paperNames).map(async ([id,name])=>paperImages.set(id,await loadArt('props/paper_'+name)))
  ])
  references=cards.map(card=>({ id:card.id, mask:signature(maskFor(card)) }))
    .filter(item=>item.mask)
  openEntry()
  window.addEventListener('pageshow',event=>{ if(event.persisted) openEntry() })
} catch {
  screen('error','徽州拾纹',button('reload','重新加载','primary'),exit)
  on('reload',()=>location.reload())
}
