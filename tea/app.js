import { confirmTeaShape, createPickingWindow, createTeaCamera, createTeaRecognizer } from './camera.js?v=tea-four-shapes'
import { createFixation, createFreeRolling, createRoasting, fixationRange, gradeBatch } from './processing.js?v=tea-vision'
import { openTeaRecords, saveTeaBatch, teaDiscoveries } from './records.js?v=tea-vision'
import { teaRewardShapes, primaryTeaShape } from './tea-classes.js?v=tea-four-shapes'
import { createLocalTeaModel } from './tea-inference.js?v=tea-four-shapes'


const viewport=window.visualViewport
const standalone=matchMedia('(display-mode: standalone)')
function fitTeaStage() {
  const screenHeight=window.screen.height
  const visible=Math.min(innerHeight,viewport?.height ?? innerHeight)
  const gap=screenHeight-visible
  const installed=standalone.matches || navigator.standalone===true
  const extend=installed && screenHeight>window.screen.width && Math.abs(window.screen.width-innerWidth)<=2
    && (viewport?.scale ?? 1)===1 && gap>=0 && gap<=100
  document.documentElement.style.setProperty('--tea-fit-height',extend ? screenHeight+'px' : '100dvh')
}
window.addEventListener('resize',fitTeaStage)
window.addEventListener('pageshow',fitTeaStage)
viewport?.addEventListener('resize',fitTeaStage)
standalone.addEventListener('change',fitTeaStage)
fitTeaStage()

const view = document.querySelector('#tea-view')
const title = document.querySelector('#tea-title')
const back = document.querySelector('#tea-back')
const buttons = (label, action, extra = '') => `<button type="button" class="tea-button" data-action="${action}" ${extra}>${label}</button>`
const asset = name => '../assets/' + name

const teaArt = (name,alt='',className='') => `<img class="${className}" src="./art/${name}.webp${(name.startsWith("titles/") || name.startsWith("leaves/")) ? "?v=tea-vision" : ""}" alt="${alt}">`
const props = { pan:'props/reference_wok', board:'props/kneading_tray', basket:'props/roasting-stand' }
const leafLayout = [
  [15,25,-25],[36,17,13],[59,24,-18],[81,31,15],
  [20,49,16],[42,40,-21],[62,51,9],[81,59,-16],
  [32,70,-26],[55,77,17],[71,75,-7],[13,66,26],
  [27,20,29],[48,26,-32],[70,16,24],[88,43,30],
  [10,37,-9],[29,57,-38],[53,54,31],[70,36,-33],
  [23,77,7],[43,66,11],[62,69,-24],[80,77,23]
]
function leafCluster(twisted) {
  return `<div class="tea-leaf-cluster" aria-hidden="true">${leafLayout.map(([x,y,angle],i)=>
    `<span style="--leaf-x:${x}%;--leaf-y:${y}%;--leaf-angle:${angle}deg;--leaf-i:${i}">${teaArt('leaves/'+(twisted ? 'twisted-leaf' : 'single_leaf'))}</span>`
  ).join('')}</div>`
}

const packages = { '特级':'special', '一级':'first', '二级':'second' }
const artTitles = { home:'home', fixation:'heat', rolling:'rolling', roasting:'roasting', result:'result' }
const development = new URLSearchParams(location.search).get('mode') === 'development'
const modelMetadata = development ? undefined : document.querySelector('meta[name="tea-model"]')?.content
const recognizer = createTeaRecognizer({
  predictor: modelMetadata ? createLocalTeaModel(modelMetadata) : undefined,
  endpoint: development ? undefined : document.querySelector('meta[name="tea-recognition"]')?.content,
  developmentFixture: development ? async () => ({ shape:'bud-one-leaf', confidence:.9 }) : undefined
})
let screen = 'home'
let cleanup = () => {}
let run
let currentBatch

function page(id, heading, html) {
  cleanup()
  cleanup = () => {}
  screen = id
  document.body.dataset.phase = ''
  if (artTitles[id]) title.innerHTML = teaArt('titles/'+artTitles[id],heading)
  else title.textContent = heading
  document.body.dataset.screen = id
  view.innerHTML = html
  view.scrollTop = 0
  if (id !== 'home') title.focus({ preventScroll:true })
}

function home() {
  page('home','黄山采茶记',`<div class="tea-actions tea-home-start">${buttons('开始采茶','capture')}</div>
    <nav class="tea-actions tea-home-tools" aria-label="茶园收藏">${buttons('<span aria-hidden="true">▤</span> 茶园图鉴','guide')}${buttons('<span aria-hidden="true">♧</span> 我的茶叶','bags')}</nav>`)
}
function capturePage() {
  const window = createPickingWindow({ durationMs: 30 * 60 * 1000 })
  const unconfigured = recognizer.mode === 'unconfigured'
  const developmentNote = development ? '<p class="tea-tag">开发测试 · 使用样例标签，结果不计入正式收藏</p>' : ''
  page('capture','采集茶青',`<div class="tea-camera"><video muted playsinline></video>
      <img class="tea-camera-snapshot" alt="本次采集照片" hidden>
      <div class="tea-viewfinder" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    </div>
    <div class="tea-capture-status"><p class="tea-camera-hint">将茶树嫩芽置于取景框内</p>
      <span id="tea-clock" hidden></span><p role="status" id="tea-status"></p></div>${developmentNote}
    <div class="tea-actions tea-capture-actions">
      ${buttons('<span aria-hidden="true">▧</span>','album','aria-label="相册"')}
      ${buttons('<span class="tea-camera-icon" aria-hidden="true"></span>','shot','aria-label="开启相机"')}
      ${buttons('<span aria-hidden="true">↻</span>','switch-camera','aria-label="切换镜头"')}
    </div>
    <input type="file" accept="image/*" id="tea-album" hidden>
    ${development ? buttons('使用开发样例','fixture') : ''}`)
  const camera = createTeaCamera(view.querySelector('video'))
  const clock = view.querySelector('#tea-clock')
  const status = view.querySelector('#tea-status')
  const shutter = view.querySelector('[data-action="shot"]')
  const controller = new AbortController()
  const album = view.querySelector('#tea-album')
  const cameraFrame = view.querySelector('.tea-camera')
  const snapshot = cameraFrame.querySelector('.tea-camera-snapshot')
  const hint = view.querySelector('.tea-camera-hint')
  const controls = view.querySelector('.tea-capture-actions')
  let busy = false
  let opening = false
  let ready = false
  let facing = 'environment'
  let photoUrl
  let confirmation
  if (unconfigured) status.textContent = '示意画面 · 可开启相机或从相册上传。'
  const updateWindow = () => {
    const { remainingMs, open } = window.read()
    const seconds = Math.ceil(remainingMs / 1000)
    clock.textContent = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
    shutter.disabled = !open || busy || opening
    if (!open && !photoUrl) status.textContent = '本次采摘窗口已结束。'
  }
  updateWindow()
  const timer = setInterval(updateWindow, 500)
  const onVisibility = () => {
    if (document.hidden) {
      ready = false
      cameraFrame.classList.remove('camera-live')
      shutter.setAttribute('aria-label', '开启相机')
      camera.close()
      updateWindow()
    }
  }
  document.addEventListener('visibilitychange', onVisibility)
  cleanup = () => {
    controller.abort()
    if (photoUrl) URL.revokeObjectURL(photoUrl)
    clearInterval(timer)
    camera.close()
    view.removeEventListener('click', captureAction)
    album.removeEventListener('change', selectPhoto)
    document.removeEventListener('visibilitychange', onVisibility)
  }
  function freezePhoto(photo) {
    if (photoUrl) URL.revokeObjectURL(photoUrl)
    photoUrl=URL.createObjectURL(photo)
    snapshot.src=photoUrl
    snapshot.hidden=false
    cameraFrame.classList.add('camera-frozen')
    cameraFrame.classList.remove('camera-live')
    controls.hidden=true
    hint.textContent='照片已就绪，可以放下手机'
    ready=false
    camera.close()
  }
  function resumePreview() {
    if (controller.signal.aborted) return
    if (photoUrl) URL.revokeObjectURL(photoUrl)
    photoUrl=undefined
    snapshot.removeAttribute('src')
    snapshot.hidden=true
    cameraFrame.classList.remove('camera-frozen')
    controls.hidden=false
    hint.textContent='将茶树嫩芽置于取景框内'
    void openPreview()
  }
  function captureAction(event) {
    const action = event.target.closest('button')?.dataset.action
    if (action === 'switch-camera' && !busy && !opening && window.read().open) {
      facing=facing==='environment'?'user':'environment'
      void openPreview()
      return
    }
    if (action === 'album' && !busy && window.read().open) { album.click(); return }
    if (['shot','fixture'].includes(action)) void collect(action)
  }
  function selectPhoto() {
    const photo = album.files?.[0]
    album.value = ''
    if (photo) void collect('album', photo)
  }
  async function openPreview() {
    if (opening || !window.read().open) return
    opening = true
    ready = false
    cameraFrame.classList.remove('camera-live')
    shutter.setAttribute('aria-label','开启相机')
    status.textContent='正在开启相机…'
    updateWindow()
    try {
      ready = await camera.open(facing)
      if (!ready || controller.signal.aborted) return
      cameraFrame.classList.add('camera-live')
      shutter.setAttribute('aria-label', unconfigured ? '拍照确认芽叶' : '拍照识别')
      status.textContent = unconfigured ? '相机已就绪 · 拍照后确认芽叶形态。' : '相机已就绪。'
    } catch (error) {
      if (!controller.signal.aborted && !busy) status.textContent = error.name==='NotAllowedError'
        ? '没有相机权限，可在系统设置中允许，或从相册上传。'
        : '相机暂不可用，可重试或从相册上传。'
    } finally {
      opening = false
      if (!controller.signal.aborted) updateWindow()
    }
  }
  async function collect(action, selectedPhoto) {
    if (busy || !window.read().open || (action === 'fixture' && !development)) return
    if (action === 'shot' && !ready) { await openPreview(); return }
    busy = true
    updateWindow()
    let photo
    try {
      photo = selectedPhoto ?? (action === 'shot' ? await camera.capture(cameraFrame.querySelector('.tea-viewfinder')) : new Blob(['tea-development-fixture']))
      if (controller.signal.aborted) return
      if (action!=='fixture') freezePhoto(photo)
      if (unconfigured) {
        showPicking(null,photo)
        return
      }
      status.textContent = development ? '正在运行开发测试…' : '正在识别茶青……'
      const recognition = await recognizer.recognize(photo, { signal:controller.signal })
      if (!controller.signal.aborted) showPicking(recognition, action==='fixture' ? null : photo)
    } catch (error) {
      if (!controller.signal.aborted) {
        const reason=error.code ? error.message : error.name==='NotAllowedError'
          ? '没有相机权限，可在系统设置中允许。' : '相机或识别暂时不可用，请重试。'
        status.textContent=reason
        if (photo && action!=='fixture') {
          if (error.code==='uncertain') showPicking({outcome:'retry',label:'暂未确认芽叶形态',reason},photo)
          else showPicking(null,photo,reason)
        }
      }
    } finally {
      busy = false
      if (!controller.signal.aborted) updateWindow()
    }
  }
  view.addEventListener('click', captureAction)
  album.addEventListener('change', selectPhoto)
  void openPreview()
  function showPicking(recognition, photo, reason='自动识别暂未配置，请对照照片确认。') {
    confirmation?.remove()
    const manual = recognition === null
    const discovery=recognition?.outcome==='guide'
    const rejected=['reject','retry'].includes(recognition?.outcome)
    const options = teaRewardShapes.map(shape=>{
      const choice=confirmTeaShape(shape)
      return `<option value="${shape}">${choice.label}</option>`
    }).join('')
    confirmation = document.createElement('dialog')
    confirmation.className = 'tea-picking-help tea-picking-result'
    confirmation.setAttribute('aria-labelledby','tea-picking-result-title')
    confirmation.innerHTML = `<h2 id="tea-picking-result-title">${manual ? '确认芽叶形态' : rejected ? '请重新采集' : '发现茶青！'}</h2>
      <img src="${photoUrl ?? './art/demo/tea_shoot_demo.webp'}" alt="${photo ? '本次采集照片' : '虚拟茶青'}">
      ${manual ? `<p class="tea-recognition-reason"></p><label>芽叶形态 <select required><option value="">请选择</option>${options}</select></label>`
      : `<p>${recognition.label}</p>${development ? '<p class="tea-tag">开发测试标签</p>' : ''}`}
      ${discovery || rejected ? `<p class="tea-recognition-retry">${discovery ? '单芽可解锁茶园图鉴。' : recognition.outcome==='retry' ? '请重新采集一芽一叶或一芽二叶的茶梢。' : '无法确认茶芽，请对准完整嫩芽重新拍摄。'}</p>`
      : `<div class="tea-claim-grade">${teaArt('leaves/fresh')}<p class="tea-picking-grade">${recognition?.grade ? recognition.grade + '茶青 ×' + recognition.freshLeaves : ''}</p></div>`}
      <div class="tea-actions">${rejected ? '' : `<button type="button" class="tea-button" id="tea-collect-leaves" ${manual ? 'disabled' : ''}>${discovery ? '解锁图鉴' : '领取茶青'}</button>`}
      <button type="button" class="tea-button" id="tea-retake">重新采集</button></div>`
    if (recognition?.reason) confirmation.querySelector('.tea-recognition-retry').textContent=recognition.reason
    if (manual) confirmation.querySelector('.tea-recognition-reason').textContent=reason
    if (recognition?.mode==='live' && !manual) {
      const confidence=document.createElement('p')
      confidence.textContent='识别置信度 '+Math.round(recognition.confidence*100)+'%'
      confirmation.querySelector('#tea-picking-result-title').after(confidence)
    }
    view.append(confirmation)
    const select = confirmation.querySelector('select')
    const claim = confirmation.querySelector('#tea-collect-leaves')
    let selected = recognition
    const image = confirmation.querySelector('img')
    image.addEventListener('error',()=>{
      if (!photo) return
      if (select) select.disabled=true
      if (claim) claim.disabled=true
      status.textContent='无法读取这张照片，请重新采集。'
    })
    select?.addEventListener('change',()=>{
      selected = select.value ? confirmTeaShape(select.value) : null
      claim.disabled = !selected
      confirmation.querySelector('.tea-picking-grade').textContent = selected ? selected.grade + '茶青 ×' + selected.freshLeaves : ''
    })
    claim?.addEventListener('click',async ()=>{
      if (!selected) return
      if (discovery) {
        claim.disabled=true
        try {
          await teaDiscoveries(selected.shape)
          if (claim.isConnected) void teaGuide()
        } catch {
          if (claim.isConnected) { claim.disabled=false;claim.textContent='保存失败，重试解锁' }
        }
        return
      }
      run = { id:crypto.randomUUID(), recognition:selected }
      fixation()
    })
    confirmation.querySelector('#tea-retake').addEventListener('click',()=>confirmation.close())
    confirmation.addEventListener('close',resumePreview,{once:true})
    confirmation.showModal()
  }
}
function workPage(id, heading, instruction, prop, controls) {
  page(id,heading,`<p class="tea-stage-hint">${instruction}</p>
    <div class="tea-tool" id="tea-tool">${teaArt(props[prop])}
      ${id==='fixation' ? '<img id="tea-leaves" class="tea-leaves" src="./art/leaves/fresh.webp" alt="">' :
        id==='rolling' ? leafCluster(false) :
          `<div class="tea-roasting-sieve">${teaArt('props/roasting-sieve')}${leafCluster(true)}</div><span class="tea-swipe-arrow" aria-hidden="true">⟷</span>`}
    </div>
    <div class="tea-stage-panel">
      <div class="tea-meter-group" id="tea-meters"></div>
      <p id="tea-readout" role="status"></p>
      ${id==='rolling' ? `<div class="tea-leaf-comparison">${teaArt('leaves/rolling-reference')}<span aria-hidden="true">→</span>${teaArt('leaves/rolled-reference')}</div>` : ''}
    </div>
    <div class="tea-actions tea-dock">${controls}</div>`)
}
function meterRows(values) {
  const group = view.querySelector('#tea-meters')
  if (!group.firstElementChild) {
    group.innerHTML = values.map(([label]) => `<label>${label}<progress max="1" value="0"></progress><span aria-hidden="true"></span></label>`).join('')
  }
  group.querySelectorAll('progress').forEach((bar,i) => {
    bar.value = values[i][1]
    bar.nextElementSibling.textContent = Math.round(bar.value * 100) + '%'
  })
}
function setTrack(handler) {
  const surface = view.querySelector('#tea-tool')
  let pointer
  function handle(e) {
    const bounds = surface.getBoundingClientRect()
    handler(e.clientX - (bounds.left + bounds.width / 2), e.clientY - (bounds.top + bounds.height / 2), performance.now(), e.type)
  }
  surface.addEventListener('pointerdown', e => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return
    pointer = e.pointerId
    surface.setPointerCapture(pointer)
    handle(e)
  })
  surface.addEventListener('pointermove', e => { if (e.pointerId === pointer) handle(e) })
  for (const type of ['pointerup','pointercancel','lostpointercapture']) surface.addEventListener(type, e => {
    if (e.pointerId !== pointer) return
    pointer = undefined
    handle(e)
  })
}
function onActions(handler, tick) {
  const handle = e => handler(e.target.closest('[data-action]')?.dataset.action, e)
  view.addEventListener('click', handle)
  const timer = tick ? setInterval(tick, 120) : undefined
  cleanup = () => {
    view.removeEventListener('click', handle)
    if (timer !== undefined) clearInterval(timer)
  }
}
function readout(text) {
  const status = view.querySelector('#tea-readout')
  if (status.textContent !== text) status.textContent = text
}
function tuckLeaves(flip) {
  const tea = view.querySelector('#tea-leaves')
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) tea.animate(
    [{ transform:'translateY(0) rotate(0)' }, { transform:`translateY(-12px) rotate(${flip}deg)` }, { transform:'translateY(0) rotate(0)' }], { duration:310 }
  )
}
function fixation() {
  workPage('fixation','杀青·控温','锅温自动上升，进入绿色区间时投入茶青。','pan',
    buttons('投入茶青','load') + buttons('继续揉捻','finish','hidden disabled'))
  const pan=createFixation(performance.now(),{timing:true})
  const surface=view.querySelector('#tea-tool')
  const leaf=view.querySelector('#tea-leaves')
  const panel=view.querySelector('.tea-stage-panel')
  const meters=view.querySelector('#tea-meters')
  const load=view.querySelector('[data-action="load"]')
  const finish=view.querySelector('[data-action="finish"]')
  const hint=view.querySelector('.tea-stage-hint')
  leaf.hidden=true
  meters.hidden=true
  panel.insertAdjacentHTML('afterbegin',`<div class="tea-pan-temperature"><b>当前锅温</b><output id="tea-temperature"></output></div>
    <div class="tea-heat-gauge"><small>适宜区间 ${fixationRange.min}–${fixationRange.max}°C</small>
      <div class="tea-temperature-track"><meter aria-label="当前锅温" min="180" max="300" value="180"></meter><i aria-hidden="true"></i></div>
      <span><b>180°C</b><b>300°C</b></span></div>`)
  const gauge=panel.querySelector('meter')
  const display=panel.querySelector('output')
  panel.insertAdjacentHTML('afterend',`<div class="tea-fresh-basket">${teaArt('props/kneading_tray')}${teaArt('leaves/fresh')}<strong>${run.recognition.grade}茶青 ×${run.recognition.freshLeaves}</strong></div>`)
  const fresh=view.querySelector('.tea-fresh-basket')
  surface.insertAdjacentHTML('beforeend',`<span class="tea-swipe-arrow" aria-hidden="true" hidden>⟷</span>
    <div class="tea-spatula" hidden>${teaArt('props/spatula','木锅铲')}</div>
    <div class="tea-pour" hidden>${Array.from({length:6},(_,i)=>teaArt('leaves/single_leaf','','tea-pour-leaf').replace('<img ',`<img style="--i:${i}" `)).join('')}</div>`)
  const cue=surface.querySelector('.tea-swipe-arrow')
  const pour=surface.querySelector('.tea-pour')
  const spatula=surface.querySelector('.tea-spatula')
  let loaded=false
  let pouring
  let loadMessage=''
  function tick() {
    const current=pan.advance(performance.now())
    display.value=current.temperature+'°C'
    gauge.value=current.temperature
    gauge.parentElement.style.setProperty('--heat-position', ((gauge.value-180)/120*100)+'%')
    load.disabled=loaded || pouring!==undefined
    load.classList.toggle('tea-at-temperature',current.canLoad)
    finish.disabled=!loaded || (current.progress<.84 && !current.done)
    cue.classList.toggle('is-beat',current.beatOpen)
    if (loaded) meterRows([['翻炒进度',current.progress]])
    readout(loaded ? (current.beatOpen ? '节奏正好，左右滑动！' : loadMessage)
      : pouring!==undefined ? loadMessage : '')
  }
  function beginStirring() {
    pouring=undefined
    loaded=true
    document.body.dataset.phase='stir'
    title.innerHTML=teaArt('titles/wok','杀青·翻炒')
    hint.textContent='拖动锅铲左右翻炒，保持节奏。'
    gauge.closest('.tea-heat-gauge').hidden=true
    leaf.hidden=cue.hidden=meters.hidden=finish.hidden=spatula.hidden=false
    pour.hidden=load.hidden=fresh.hidden=true
    tick()
  }
  let stirPoint
  setTrack((x,y,t,type)=>{
    if (!loaded) return
    const width=surface.clientWidth
    const height=surface.clientHeight
    if (type==='pointerdown') {
      if (y<=height*.13) stirPoint=x
      return
    }
    if (type!=='pointermove') {
      stirPoint=undefined
      spatula.style.removeProperty('--spatula-x')
      spatula.style.removeProperty('--spatula-y')
      return
    }
    if (stirPoint===undefined) return
    const delta=x-stirPoint
    spatula.style.setProperty('--spatula-x',Math.max(-width*.37,Math.min(width*.25,x))+'px')
    spatula.style.setProperty('--spatula-y',Math.max(-height*.24,Math.min(height*.19,y))+'px')
    if (Math.abs(delta)<24 || Math.abs(x)>width*.48 || y>height*.18) return
    stirPoint=x
    pan.stir(t,Math.min(1,Math.abs(delta)/32))
    tuckLeaves(Math.sign(delta)*13)
    tick()
  })
  onActions(action=>{
    if (action==='load' && !load.disabled) {
      const temperature=pan.load(performance.now())
      if (temperature===false) return
      const timing=temperature<fixationRange.min ? '投茶偏早' : temperature>fixationRange.max ? '投茶偏晚' : '适温投茶'
      loadMessage=temperature+'°C · '+timing
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) beginStirring()
      else { pour.hidden=false; pouring=setTimeout(beginStirring,480);tick() }
    }
    if (action==='finish' && !finish.disabled) {
      run.fixation=pan.advance(performance.now()).quality
      rolling()
    }
  },tick)
  const stop=cleanup
  cleanup=()=>{clearTimeout(pouring);stop()}
  tick()
}
function rolling() {
  workPage('rolling','揉捻成形','在茶叶上自由滑动，轻轻揉捻。','board',buttons('完成揉捻','finish','disabled'))
  const surface = view.querySelector('#tea-tool')
  const pipe = createFreeRolling(Math.max(675, surface.clientWidth * 5.25))
  const leaf = surface.querySelector('.tea-leaf-cluster')
  const sprouts = [...leaf.querySelectorAll('img')]
  const finish = view.querySelector('[data-action="finish"]')
  const twisted = new Image()
  const twistedSource = './art/leaves/twisted-leaf.webp?v=tea-vision'
  twisted.src = twistedSource
  let formed = 0
  function show(current) {
    const count = Math.floor(current.progress * sprouts.length)
    while (formed < count) {
      sprouts[formed].src = twistedSource
      sprouts[formed].parentElement.classList.add('tea-twisted-leaf')
      formed++
    }
    meterRows([['揉捻成形',current.progress]])
    readout(current.progress===1 ? '茶叶已成形' : '揉捻进行中！')
    finish.disabled = current.progress < 1
  }
  setTrack((x,y,t,type) => {
    if (type !== 'pointermove' && type !== 'pointerdown') { pipe.release(); return }
    show(pipe.move(x,y,t))
    if (type === 'pointermove') {
      leaf.style.setProperty('--roll-x', Math.max(-22,Math.min(22,x*.12))+'px')
      leaf.style.setProperty('--roll-y', Math.max(-18,Math.min(18,y*.12))+'px')
    }
  })
  onActions(action => {
    if (action !== 'finish' || finish.disabled) return
    run.rolling = pipe.read().quality
    roasting()
  })
  show(pipe.read())
}

function roasting() {
  workPage('roasting','烘焙提香','滑动颠一下簸箕，让茶叶均匀受热。','basket',buttons('出笼','finish','disabled'))
  const finish = view.querySelector('[data-action="finish"]')
  const surface=view.querySelector('.tea-tool')
  surface.insertAdjacentHTML('beforeend','<div class="tea-coal-glow" aria-hidden="true"></div><output class="tea-basket-temperature" aria-label="当前温度"></output>')
  const sieve=surface.querySelector('.tea-roasting-sieve')
  const leaf=sieve.querySelector('.tea-leaf-cluster')
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
  const temperature=view.querySelector('.tea-basket-temperature')
  const oven = createRoasting(performance.now(), {automatic:true})
  function tick() {
    const current = oven.advance(performance.now())
    meterRows([['烘焙进度',current.progress]])
    temperature.value='当前温度 '+current.temperature+'°C'
    const dry = current.dryness
    leaf.style.setProperty('--dryness',dry.toFixed(2))
    leaf.dataset.dry = dry>=.84 ? 'dried' : dry>=.35 ? 'half-dried' : 'fresh'
    surface.style.setProperty('--roast-heat',current.heatGlow)
    surface.classList.toggle('tea-overheated',current.overheated)
    finish.disabled=current.progress<1
    readout(current.progress>=1 ? '茶香渐浓，可以出笼！' : current.overheated ? '茶叶底部发红，快颠一下簸箕！' : current.needsTurn ? '滑动颠一下簸箕' : '正在均匀烘焙')
  }
  let origin
  setTrack((x,y,t,type)=>{
    if (type==='pointerdown') { origin={x,y}; return }
    if (type!=='pointermove') { origin=undefined; return }
    if (!origin) return
    const dx=x-origin.x
    const dy=y-origin.y
    if (Math.max(Math.abs(dx),-dy)<32) return
    origin={x,y}
    if (!oven.turn(t)) return
    const direction=Math.sign(dx) || 1
    if (!reducedMotion.matches) {
      sieve.animate([{transform:'none'},{transform:`translateY(-8px) rotate(${direction*6}deg)`},{transform:'none'}],{duration:330,easing:'ease-out'})
      leaf.animate([{transform:'none'},{transform:'translateY(-8px) scale(1.07)'},{transform:'none'}],{duration:300,easing:'ease-out'})
    }
    tick()
  })
  onActions(action => {
    if (action !== 'finish' || finish.disabled) return
    run.roasting = oven.advance(performance.now()).quality
    result()
  }, tick)
  tick()
}
function result() {
  currentBatch=gradeBatch({...run,picking:run.recognition.score})
  const {grade,total,metrics}=currentBatch
  page('result','制茶完成！',`<div class="tea-finished-art">
    ${grade ? teaArt('bags/'+packages[grade],grade+'黄山毛峰','tea-result-package') : ''}
    ${teaArt('props/cup_and_plate','','tea-result-cup')}
    ${teaArt('leaves/finished','','tea-result-leaf')}</div>
    <section class="tea-score-card">
      <h2>${grade ? grade+'黄山毛峰' : '本批未达到入藏标准'}</h2>
      <strong>${total}</strong><p>综合评分</p>
      <dl>${[['fixation','杀青'],['rolling','揉捻'],['roasting','烘焙']].map(([key,label])=>`<div><dt>${label}</dt><dd>${metrics[key]}</dd></div>`).join('')}</dl>
    </section>
    <p id="tea-status" role="status"></p>
    <div class="tea-actions tea-dock">${run.recognition.canSaveReward && grade ? buttons('收下茶叶','save','aria-label="记录本次制茶"') : buttons('返回首页','home')}</div>`)
}
const guideEntries = [
  ['single-bud', '单芽', '只采一个嫩芽，芽头肥壮，滋味鲜爽。'],
  ['bud-one-leaf', '一芽一叶', '一个嫩芽带一片嫩叶。'],
  ['bud-two-leaves', '一芽二叶', '一芽带两片嫩叶，滋味更醇厚。'],
  ['bud-three-leaves', '一芽三叶', '一芽带三片嫩叶，叶质更饱满。']
]
const teaMetrics = [
  ['picking', '采摘', './play/fresh-leaves.webp'],
  ['fixation', '杀青', './journey/fixation.webp'],
  ['rolling', '揉捻', './journey/rolling.webp'],
  ['roasting', '烘焙', './journey/roasting.webp']
]
const collectionArt = name => './collection/' + name + '.webp'

async function readTeaBatches() {
  const database = await openTeaRecords()
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction('batches','readonly').objectStore('batches').getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally { database.close() }
}

function collectionGuideRows(unlocked) {
  return guideEntries.map(([id,label,description]) => `<li class="tea-guide-card">
    <img src="${collectionArt(id)}" alt=""><div><h2>${label}</h2><p>${description}</p></div>
    <span class="tea-guide-icon" data-unlocked="${unlocked.has(id)}" aria-label="${unlocked.has(id) ? '已解锁' : '未解锁'}"></span>
  </li>`).join('')
}
async function teaGuide() {
  page('guide','茶园图鉴', `<div class="tea-collection-summary" role="status"><strong id="tea-guide-status">正在读取图鉴…</strong>
    <progress id="tea-guide-progress" aria-label="图鉴解锁进度" value="0" max="${guideEntries.length}"></progress></div>
    <ol class="tea-guide-list">${collectionGuideRows(new Set())}</ol>`)
  const status = view.querySelector('#tea-guide-status')
  try {
    const [batches,discoveries]=await Promise.all([readTeaBatches(),teaDiscoveries()])
    const unlocked=new Set([...batches.map(row=>primaryTeaShape(row.shape)),...discoveries])
    if (!status.isConnected) return
    const count = guideEntries.filter(([id]) => unlocked.has(id)).length
    status.textContent = `已解锁 ${count} / ${guideEntries.length}`
    view.querySelector('#tea-guide-progress').value = count
    view.querySelector('.tea-guide-list').innerHTML = collectionGuideRows(unlocked)
  } catch { if (status.isConnected) status.textContent = '本机图鉴暂不可读。' }
}

function teaBagCard(row, expanded) {
  const item = document.createElement('li')
  item.innerHTML = `<details class="tea-bag-card">
    <summary><img src="${(packages[row.grade] ? './art/bags/'+packages[row.grade]+'.webp' : collectionArt('bag'))}" alt=""><span class="tea-bag-label"><strong>黄山毛峰</strong><time></time><em></em></span>
    <b class="tea-bag-score"></b><b class="tea-bag-chevron" aria-hidden="true"></b></summary>
    <div class="tea-bag-metrics">${teaMetrics.map(([key,label,art]) => `<div data-metric="${key}"><img src="${art}" alt="">
      <span>${label}</span><strong></strong><progress max="100" aria-label="${label}评分"></progress></div>`).join('')}</div>
  </details>`
  const details = item.querySelector('details')
  details.open = expanded
  const date = new Date(row.finishedAt)
  item.querySelector('time').textContent = Number.isFinite(date.getTime()) ? date.toLocaleDateString('zh-CN') : '日期未知'
  item.querySelector('em').textContent = row.grade + (row.recognitionMode === 'manual' ? ' · 手动确认茶青' : '')
  const score = item.querySelector('.tea-bag-score')
  score.textContent = Number.isFinite(row.total) ? row.total : '—'
  score.setAttribute('aria-label', '综合评分 ' + score.textContent)
  for (const [key] of teaMetrics) {
    const metric = item.querySelector(`[data-metric="${key}"]`)
    const value = row.metrics?.[key]
    const bar = metric.querySelector('progress')
    bar.hidden = !Number.isFinite(value)
    if (!bar.hidden) bar.value = value
    metric.querySelector('strong').textContent = bar.hidden ? '—' : value
  }
  details.addEventListener('toggle', () => {
    if (details.open) details.closest('ul')?.querySelectorAll('details[open]').forEach(card => {
      if (card !== details) card.open = false
    })
  })
  return item
}
async function library(kind) {
  const header = kind === 'bags' ? '我的茶叶' : '制茶手账'
  page(kind,header,`<p ${kind === 'bags' ? 'class="tea-collection-summary"' : ''} role="status" id="tea-status">正在读取本机记录…</p>
    <ul id="tea-library"></ul><div class="tea-bag-empty" hidden></div><nav class="tea-library-pages" aria-label="收藏分页" hidden>
    ${buttons('上一页','library-prev')}<span aria-live="polite"></span>${buttons('下一页','library-next')}</nav>`)
  const status = view.querySelector('#tea-status')
  try {
    const rows = await readTeaBatches()
    if (!status.isConnected) return
    const visible = rows.filter(row => kind !== 'bags' || row.grade).sort((a,b)=>b.finishedAt-a.finishedAt)
    const list = view.querySelector('#tea-library')
    const pagination = view.querySelector('.tea-library-pages')
    const previous = pagination.querySelector('[data-action="library-prev"]')
    const next = pagination.querySelector('[data-action="library-next"]')
    const indicator = pagination.querySelector('span')
    const pageSize = kind === 'bags' ? (view.clientHeight >= 600 ? 3 : 2) : 4
    const pageCount = Math.ceil(visible.length / pageSize)
    let index = 0
    status.textContent = kind === 'bags' ? `已制作 ${visible.length} 份` : visible.length ? '制茶记录' : '还没有记录。'
    if (kind === 'bags' && !visible.length) {
      const empty = view.querySelector('.tea-bag-empty')
      empty.innerHTML = `<img src="${collectionArt('bag')}" alt=""><p>还没有收藏的茶叶。</p>${buttons('开始采茶','capture')}`
      empty.hidden = false
    }
    pagination.hidden = pageCount < 2
    function renderPage() {
      const items = visible.slice(index * pageSize, (index + 1) * pageSize).map((row, position) => {
        if (kind === 'bags') return teaBagCard(row, position === 0)
        const item = document.createElement('li')
        item.textContent = `${row.grade || '未评级'} · ${row.total} 分 · ${new Date(row.finishedAt).toLocaleDateString('zh-CN')}`
        return item
      })
      list.replaceChildren(...items)
      previous.disabled = index === 0
      next.disabled = index >= pageCount - 1
      indicator.textContent = `${index + 1} / ${pageCount}`
    }
    previous.addEventListener('click', () => { index -= 1; renderPage() })
    next.addEventListener('click', () => { index += 1; renderPage() })
    renderPage()
  } catch { if(status.isConnected) status.textContent='本机存档暂不可读。' }
}
view.addEventListener('click',async e=>{
  const button=e.target.closest('[data-action]')
  const action=button?.dataset.action
  if (action==='home') home()
  if (action==='capture') { run=undefined; capturePage() }
  if (action==='bags'||action==='journal') void library(action)
  if (action==='guide') void teaGuide()
  if (action==='save') {
    button.disabled=true
    try { await saveTeaBatch(run); if(button.isConnected) void library('bags') }
    catch { if(button.isConnected){view.querySelector('#tea-status').textContent='保存失败，请重试。';button.disabled=false} }
  }
})
back.addEventListener('click',()=>{
  if(screen==='home') location.href='../#route'
  else if(screen==='fixation') capturePage()
  else home()
})
window.addEventListener('pagehide', () => cleanup())
window.addEventListener('pageshow', event=>{ if(event.persisted) home() })
home()
