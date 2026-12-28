import { pineConsent, enablePineUpload, recognizePine } from './pine-diary/recognition.js?v=pine-vision'
import { readStops } from './journey-data.js'
import { stages, createObservationRound } from './pine-diary/observation.js?v=one-question'
import { famousPines, openCamera, stopCamera, capturePhoto, readPhoto } from './pine-diary/camera.js?v=on-device'
import { listPatrolRecords, savePatrolRecord } from './pine-diary/records.js?v=one-question'

const game = document.querySelector('#patrol')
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
  document.documentElement.style.setProperty('--patrol-height', useScreen ? full + 'px' : '100dvh')
  document.documentElement.style.setProperty('--patrol-extra', useScreen ? gap + 'px' : '0px')
}
window.addEventListener('resize',fitStage)
window.addEventListener('pageshow',fitStage)
viewport?.addEventListener('resize',fitStage)
standalone.addEventListener('change',fitStage)
fitStage()

const dateLabel = new Intl.DateTimeFormat('zh-CN', { dateStyle:'long', timeZone:'Asia/Shanghai' })
const cardDateLabel = new Intl.DateTimeFormat('zh-CN', { month:'numeric', day:'numeric', timeZone:'Asia/Shanghai' })
const byId = id => document.getElementById(id)
const artRoot = './assets/pine-diary/'
const art = (name, alt) => `<img src="${artRoot}${name}.webp" alt="${alt}">`
const buttonArt = new Set(['start','history','map','healthy','abnormal','save'])
const button = (label, id, style='') => `<button type="button" id="${id}" class="${style}${buttonArt.has(id) ? ' painted-button' : ''}">${buttonArt.has(id) ? art('btn-'+id,label) : label}</button>`
const titleArt = { '守松日记':'diary', '松针观察':'needles', '树枝观察':'branches', '树皮观察':'bark', '名松地图':'map' }
const wire = (id, fn) => byId(id).addEventListener('click', fn)
let pineRequest
let stream, cameraEpoch = 0, facing = 'environment', pendingPhoto, draft, round, feedbackTimer

function releaseCamera() {
  cameraEpoch++
  stopCamera(stream)
  stream = null
}
function screen(name, title, body, back = cover) {
  pineRequest?.abort()
  pineRequest=null
  releaseCamera()
  clearTimeout(feedbackTimer)
  game.dataset.screen = name
  game.innerHTML = `<header><button type="button" id="back" aria-label="返回">${art('clean-back','')}</button><h1 tabindex="-1">${name === 'cover' || titleArt[title] ? art('title-' + (name === 'cover' ? 'cover' : titleArt[title]),title) : title}</h1></header>${body}`
  game.scrollTop = 0
  wire('back', back)
  game.querySelector('h1').focus({ preventScroll:true })
}
function cover() {
  draft = pendingPhoto = round = null
  screen('cover','守松日记',`<div class="cover-xiaobu">${art('xiaobu-diary','小布')}</div><div class="cover-actions">${button('开始巡护','start','primary')}
    <div class="row">${button('守松日记','history')}${button('名松图鉴','map')}</div></div>`,
    () => location.assign('./#route'))
  const unlocked = Boolean(readStops()['greeting-pine']?.time)
  byId('start').disabled = !unlocked
  if (!unlocked) byId('start').title = '迎客松打卡后解锁'
  wire('start', camera)
  wire('history', history)
  wire('map', map)
}

async function startPreview() {
  releaseCamera()
  const epoch = cameraEpoch
  const video = byId('camera-video')
  byId('shutter').disabled = true
  byId('camera-status').textContent = ''
  try {
    const next = await openCamera(facing)
    if (epoch !== cameraEpoch) return stopCamera(next)
    stream = next
    video.srcObject = next
    await video.play()
    if (epoch === cameraEpoch) byId('shutter').disabled = false
  } catch {
    if (epoch === cameraEpoch) {
      releaseCamera()
      byId('camera-status').textContent = '相机暂不可用，可以从相册上传照片。'
    }
  }
}
function camera() {
  pendingPhoto = null
  screen('camera','拍摄名松',`<video id="camera-video" autoplay muted playsinline></video>
    <div class="camera-shade" aria-hidden="true"></div><div class="finder" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <div class="camera-actions">
      <p class="camera-hint">将名松完整收入取景框</p><p id="camera-status" role="status"></p>
      <div class="row"><button type="button" id="album" aria-label="相册"><svg viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="5" width="26" height="22" rx="4"/><circle cx="22" cy="12" r="2"/><path d="m4 24 8-8 5 5 4-4 7 7"/></svg></button>
      <button type="button" id="shutter" class="shutter" aria-label="拍摄"></button>
      <button type="button" id="flip" aria-label="切换镜头"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 11a3 3 0 0 1 3-3h4l2-3h8l2 3h4a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3Z"/><path d="M11 16a6 6 0 0 1 10-2l2 2m0-4v4h-4m2 3a6 6 0 0 1-10 2l-2-2m0 4v-4h4"/></svg></button></div>
      <input id="file" type="file" accept="image/*" hidden>
    </div>
    <dialog id="recognition" aria-labelledby="recognition-title"></dialog>`)
  wire('album', () => byId('file').click())
  wire('shutter', () => {
    try { void confirmPhoto(capturePhoto(byId('camera-video'))) }
    catch { byId('camera-status').textContent = '相机还没准备好，请稍后重试。' }
  })
  wire('flip', () => {
    facing = facing === 'environment' ? 'user' : 'environment'
    void startPreview()
  })
  byId('file').addEventListener('change', async event => {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    const screenInput = event.target
    try {
      const photo = await readPhoto(file)
      if (screenInput.isConnected) await confirmPhoto(photo)
    } catch {
      if (screenInput.isConnected) byId('camera-status').textContent = '这张照片无法读取，请换一张。'
    }
  })
  void startPreview()
}

function confirmPhoto(photo) {
  const dialog = byId('recognition')
  if (!dialog || dialog.open || pendingPhoto) return
  pendingPhoto = photo
  releaseCamera()
  const request=new AbortController()
  pineRequest=request
  dialog.innerHTML = `<h2 id="recognition-title">本轮巡护对象</h2>
    <img class="photo" alt="本轮拍摄的照片"><p id="recognition-status" role="status"></p>
    <p id="confirm-error" role="status"></p>${pineConsent()}
    ${button('开始检查','inspect','primary')}${button('重新拍摄','retake','text')}`
  dialog.querySelector('img').src = photo
  byId('inspect').hidden = true
  wire('retake', () => dialog.close())
  dialog.addEventListener('close', () => {
    request.abort()
    pendingPhoto = null
    if(dialog.isConnected) camera()
  }, { once:true })
  dialog.showModal()
  enablePineUpload(dialog,async ()=>{
    const status=byId('recognition-status')
    status.textContent='正在寻找松树特征并匹配名松……'
    const stationId=['greeting-pine','black-tiger','linked-pines']
      .filter(id=>readStops()[id]?.time).sort((a,b)=>new Date(readStops()[b].time)-new Date(readStops()[a].time))[0]??null
    try {
      const result=await recognizePine(photo,{game:'patrol',stationId,signal:request.signal})
      if(request.signal.aborted)return
      if(result.classification!=='famous_pine') {
        status.textContent=result.classification==='ordinary_pine'
          ? '已识别到松树，但暂未匹配黄山名松，请根据名松地图寻找巡护对象。':result.message
        return
      }
      status.textContent=result.treeName+' · 待你确认'
      byId('inspect').hidden=false
      wire('inspect',async ()=>{
        const inspect=byId('inspect')
        if(inspect.disabled)return
        inspect.disabled=true
        try {
          const response=await fetch('./pine-diary/questions.json',{signal:request.signal})
          if(!response.ok)throw new Error('无法加载题库。')
          const nextRound=createObservationRound(await response.json())
          if(request.signal.aborted || !dialog.isConnected)return
          draft={id:crypto.randomUUID(),pineId:result.treeId,pineName:result.treeName,stationId,
            recognitionSource:'ai',recognition:result,identityConfirmed:true,photo,patrolledAt:new Date().toISOString()}
          round=nextRound
          observe()
        } catch(error) {
          if(!request.signal.aborted) {
            byId('confirm-error').textContent=error.message
            inspect.disabled=false
          }
        }
      })
    } catch(error) {
      if(!request.signal.aborted)status.textContent=error.message
    }
  })
}

function observe() {
  const question = round.current
  const stageIndex = stages.findIndex(stage => stage.id === question.category)
  const stage = stages[stageIndex]
  screen('observe', stage.label + '观察', `<ol class="steps">
      ${stages.map((item, i) => `<li ${i === stageIndex ? 'aria-current="step"' : ''}><span>${art('icon-'+item.id,'')}</span><b>${item.label}</b></li>`).join('')}
    </ol>
    <div class="prompt">${art('xiaobu-diary','小布')}<p>${stage.prompt}</p></div>
    <figure class="specimen"><img alt="待判断的观察样本"><figcaption>观察 ${round.number}/3</figcaption></figure>
    <p id="feedback" role="status"></p>
    <div class="row">${button('健康','healthy','primary')}${button('需关注','abnormal')}</div>`)
  game.querySelector('.specimen img').src = question.image
  for (const choice of ['healthy','abnormal']) wire(choice, () => {
    const result = round.submit(choice)
    if (!result) return
    for (const id of ['healthy','abnormal']) byId(id).disabled = true
    byId('feedback').textContent = (result.correct ? '判断正确。' : '这次判断有偏差。') + question.explanation
    feedbackTimer = setTimeout(() => {
      round.advance()
      if (!round.complete) return observe()
      Object.assign(draft, round.summary())
      writeDiary()
    }, 2400)
  })
}

function recordMarkup() {
  return `<img class="photo" id="record-photo" alt="本轮巡护的名松">
    <div class="record-label">
      <h2 id="record-name"></h2>
      <div class="record-date-pill"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v5m10-5v5M3 10h18m-14 4h1m3 0h1m3 0h1m-9 3h1m3 0h1m3 0h1"/></svg><time id="record-date"></time></div>
    </div>
    <section class="card scores-card"><h2 class="painted-label">${art('label-scores','本轮观察记录')}</h2><ul id="scores"></ul></section>`
}
function populateRecord(record) {
  byId('record-photo').src = record.photo
  const name = byId('record-name')
  if (record.pineId === 'greeting-pine' && record.pineName === '迎客松') name.innerHTML = art('name-greeting',record.pineName)
  else name.textContent = record.pineName
  const date = new Date(record.patrolledAt)
  const time = byId('record-date')
  time.dateTime = record.patrolledAt
  const { month, day } = Object.fromEntries(cardDateLabel.formatToParts(date)
    .filter(part => part.type === 'month' || part.type === 'day')
    .map(part => [part.type,part.value]))
  time.textContent = month + '月' + day + '日'
  time.setAttribute('aria-label',dateLabel.format(date))
  for (const stage of stages) {
    const item = document.createElement('li')
    const samples = record.answers.filter(answer => answer.category === stage.id)
    const stars = samples.length ? (samples.filter(answer => answer.correctAnswer === 'healthy').length * 2 >= samples.length ? 3 : 1) : 0
    const status = stars === 3 ? '健康' : stars === 1 ? '需关注' : '无样本'
    item.innerHTML = `${art('icon-'+stage.id,'')}<span>${stage.label} <small>${status}</small></span><span class="stars" aria-label="${status}，${stars}星">${'★'.repeat(stars)}${'☆'.repeat(3-stars)}</span>`
    byId('scores').append(item)
  }
}
function writeDiary() {
  screen('write','守松日记',`<div class="notebook">${recordMarkup()}
    <span class="writer">${art('xiaobu-diary','小布')}</span>
    <label class="painted-label" for="diary-note">${art('label-note','我的守松日记')}</label>
    <p class="print-hint">观察成绩来自科普题库模拟练习。</p>
    <textarea id="diary-note" maxlength="2000" placeholder="今天在山间发现了什么？"></textarea>
    <p id="save-status" role="status"></p>${button('完成记录','save','primary')}</div>
    <dialog id="success" aria-labelledby="success-title"><h2 id="success-title">✓ 巡护完成！</h2>
    <p>本次守松日记已保存</p>${button('查看日记','view','primary')}${button('返回首页','home','text')}</dialog>`)
  populateRecord(draft)
  const save = byId('save')
  wire('save', async () => {
    if (save.disabled) return
    save.disabled = true
    byId('back').disabled = true
    try {
      const record = { ...draft, userId:localUserId(), note:byId('diary-note').value.trim(), completed:true }
      await savePatrolRecord(record)
      wire('view', () => detail(record, history))
      wire('home', cover)
      byId('success').addEventListener('cancel', event => event.preventDefault())
      byId('success').showModal()
    } catch {
      byId('save-status').textContent = '日记暂未保存，请重试。'
      save.disabled = false
      byId('back').disabled = false
    }
  })
}
function localUserId() {
  const key = 'huishan-patrol-local-user'
  let id = localStorage.getItem(key)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(key,id)
  }
  return id
}
async function loadRecords(target) {
  try { return await listPatrolRecords(localUserId()) }
  catch {
    if (target.isConnected) target.textContent = '暂时无法读取日记，请稍后重试。'
    return null
  }
}
async function history() {
  screen('history','守松日记','<p id="count" role="status"></p><ul id="records"></ul>')
  const count = byId('count')
  const records = await loadRecords(count)
  if (!records || !count.isConnected) return
  count.textContent = '已记录 ' + records.length + ' 篇'
  for (const record of records) {
    const item = document.createElement('li')
    const control = document.createElement('button')
    control.innerHTML = '<img alt=""><span></span><time></time><b aria-hidden="true">›</b>'
    control.querySelector('img').src = record.photo
    control.querySelector('span').textContent = record.pineName
    control.querySelector('time').textContent = dateLabel.format(new Date(record.patrolledAt))
    control.addEventListener('click', () => detail(record, history))
    item.append(control)
    byId('records').append(item)
  }
}
function detail(record, back) {
  screen('detail','守松日记',`${recordMarkup()}<section class="card"><h2>我的守松日记</h2><p id="note"></p></section>`,back)
  populateRecord(record)
  byId('note').textContent = record.note
  byId('note').tabIndex = 0
}
async function map() {
  screen('map','名松地图','<div id="map-nodes"></div><p id="map-status" role="status"></p><section id="pine-info" class="card" hidden></section>')
  const status = byId('map-status')
  const records = await loadRecords(status)
  if (!records || !status.isConnected) return
  const positions = [[26,29],[33,55],[67,36],[68,67]]
  for (const [i, pine] of famousPines.entries()) {
    const record = records.find(item => item.pineId === pine.id)
    const node = document.createElement('button')
    node.className = record ? 'visited' : 'locked'
    const [x, y] = positions[i]
    node.style.setProperty('--x', x + '%')
    node.style.setProperty('--y', y + '%')
    node.textContent = (record ? '✓ ' : '🔒 ') + pine.name
    node.setAttribute('aria-label', pine.name + '，' + (record ? '已巡护' : '待探索'))
    node.addEventListener('click', () => {
      const info = byId('pine-info')
      info.hidden = false
      info.innerHTML = `<h2>${pine.name}</h2><p>${record ? '已巡护' : '待探索'}</p>`
      if (record) {
        info.insertAdjacentHTML('beforeend', button('查看日记','map-view','primary'))
        wire('map-view', () => detail(record, map))
      }
    })
    byId('map-nodes').append(node)
  }
}
window.addEventListener('pagehide',()=>{pineRequest?.abort();releaseCamera()})
window.addEventListener('pageshow', event => {
  if (event.persisted && game.dataset.screen === 'camera') camera()
})
cover()
