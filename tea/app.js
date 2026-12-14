import { createPickingWindow, createTeaCamera, createTeaRecognizer, simulateTeaPicking } from './camera.js'
import { createFixation, createRolling, createRoasting, fixationRange, gradeBatch } from './processing.js'
import { openTeaRecords, saveTeaBatch } from './records.js'

const view = document.querySelector('#tea-view')
const title = document.querySelector('#tea-title')
const back = document.querySelector('#tea-back')
const buttons = (label, action, extra = '') => `<button type="button" class="tea-button" data-action="${action}" ${extra}>${label}</button>`
const asset = name => '../assets/' + name

const props = {
  pan: asset('tea/tools/fixation-wok.webp'),
  board: asset('tea/tools/rolling-bamboo-board.webp'),
  basket: asset('tea/tools/roasting-basket.webp')
}
const stageLeaves = {
  fixation: './play/fresh-leaves.webp',
  rolling: './play/rolling-shoots.webp',
  roasting: asset('tea/leaves/rolling-loose.webp')
}
const rollingLeaves = {
  loose: stageLeaves.rolling,
  curled: './play/curled-leaves.webp',
  formed: './play/formed-leaves.webp'
}
const stages = [
  { title: '采摘鲜叶', description: '走进茶园，采下鲜嫩芽叶', art: 'picking' },
  { title: '杀青炒制', description: '高温翻炒，锁住茶叶的清香', art: 'fixation' },
  { title: '揉捻成形', description: '轻柔揉捻，让茶叶初步成形', art: 'rolling' },
  { title: '烘焙提香', description: '慢火烘焙，激发馥郁茶香', art: 'roasting' },
  { title: '获得茶包', description: '专属黄山毛峰制作完成！', art: 'reward' }
]
const stateNames = { under:'不足', ready:'适宜', over:'过度', loose:'松散', curled:'初步卷曲', formed:'紧细成形' }
const development = new URLSearchParams(location.search).get('mode') === 'development'
const recognizer = createTeaRecognizer({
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
  title.textContent = heading
  document.body.dataset.screen = id
  view.innerHTML = html
  view.scrollTop = 0
  if (id !== 'home') title.focus({ preventScroll:true })
}

function home() {
  page('home','黄山采茶记',`<figure class="game-cover">
    <img src="../assets/station-postcards/maofeng.webp?v=soft-watercolor" width="1200" height="533" alt="小布在富溪茶田采摘嫩叶">
    <figcaption>跟着小布采摘新叶，做一包黄山毛峰。</figcaption>
    </figure>
    <div class="tea-actions tea-home-start">${buttons('开始采茶','journey')}</div>
    <nav class="tea-actions tea-home-tools" aria-label="茶园收藏">${buttons('茶园图鉴','guide')}${buttons('我的茶叶','bags')}</nav>`)
}
function journey() {
  page('journey', '采茶旅程', `<ol class="tea-journey">
    ${stages.map(({ title, description, art }, index) => {
      const content = `<img class="tea-step-art" src="./journey/${art}.webp" alt="">
        <span class="tea-step-copy"><strong><span class="tea-step-number" aria-hidden="true">${index + 1}</span>${title}</strong>
        <span class="tea-step-description">${description}</span></span>`
      const stage = index === 0
        ? `<button type="button" class="tea-step-card" data-action="capture" aria-label="${title}">${content}</button>`
        : `<div class="tea-step-card">${content}</div>`
      return `<li>${stage}</li>`
    }).join('')}
  </ol>`)
}
function progressRail(active) {
  return `<ol class="tea-progress-rail" aria-label="制茶进度">${['采摘','杀青','揉捻','烘焙','茶包'].map((label, index) =>
    `<li ${index === active ? 'aria-current="step"' : ''} ${index < active ? 'class="tea-step-done"' : ''}>
      <div class="tea-step-cloud"><strong>${index + 1}</strong><span>${label}</span></div>
      ${index < active ? '<span class="tea-step-check"><span class="tea-step-check-label">已完成</span><b aria-hidden="true">✓</b></span>' : ''}
      ${index === active ? '<span class="tea-step-rays" aria-hidden="true"><i></i><i></i><i></i></span>' : ''}</li>`).join('')}</ol>`
}
function gameIntro(heading, instruction, mascot = '') {
  return `<section class="tea-game-intro">${mascot ? `<img src="${mascot}" alt="">` : ''}
    <div class="tea-game-cloud"><h2>${heading}</h2><p>${instruction}</p></div></section>`
}
function capturePage() {
  const window = createPickingWindow({ durationMs: 30 * 60 * 1000 })
  const simulated = recognizer.mode === 'unconfigured'
  const developmentNote = development ? '<p class="tea-tag">开发测试 · 使用样例标签，结果不计入正式收藏</p>' : ''
  page('capture','采茶旅程', `${progressRail(0)}
    ${gameIntro('第1步 · 采摘鲜叶','在茶园中寻找嫩绿的一芽一叶，拍摄采摘吧！','./play/camera.webp')}
    <div class="tea-camera"><video muted playsinline></video>
      <img class="tea-camera-art" src="${asset('craft/leaf.webp')}" alt="">
      <div class="tea-viewfinder" aria-hidden="true"><i></i><i></i><i></i><i></i><b>+</b></div>
    </div>
    <div class="tea-capture-status"><p class="tea-tag">采摘窗口 <strong id="tea-clock"></strong></p>
      <p role="status" id="tea-status"></p></div>${developmentNote}
    <div class="tea-actions tea-capture-actions">
      ${buttons('相册','album')}${buttons('<span class="tea-camera-icon" aria-hidden="true"></span>','shot','aria-label="开启相机"')}
      ${buttons('采摘指引','picking-help')}
    </div>
    <input type="file" accept="image/*" id="tea-album" hidden>
    ${simulated ? buttons('模拟采摘','simulate') : development ? buttons('使用开发样例','fixture') : ''}
    <dialog class="tea-picking-help" aria-labelledby="tea-picking-help-title"><form method="dialog">
      <h2 id="tea-picking-help-title">采摘指引</h2><p>找一颗芽头和刚展开的第一片嫩叶，对准取景框后拍照。</p>
      <button type="submit" class="tea-button">知道了</button>
    </form></dialog>`)
  const camera = createTeaCamera(view.querySelector('video'))
  const clock = view.querySelector('#tea-clock')
  const status = view.querySelector('#tea-status')
  const shutter = view.querySelector('[data-action="shot"]')
  const controller = new AbortController()
  const album = view.querySelector('#tea-album')
  const cameraFrame = view.querySelector('.tea-camera')
  const help = view.querySelector('.tea-picking-help')
  let busy = false
  let ready = false
  if (simulated) status.textContent = '模拟采摘 · 按快门随机抽取一种茶芽。'
  const updateWindow = () => {
    const { remainingMs, open } = window.read()
    const seconds = Math.ceil(remainingMs / 1000)
    clock.textContent = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
    shutter.disabled = !open || busy
    if (!open) status.textContent = '本次采摘窗口已结束。'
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
    clearInterval(timer)
    camera.close()
    view.removeEventListener('click', captureAction)
    album.removeEventListener('change', selectPhoto)
    document.removeEventListener('visibilitychange', onVisibility)
  }
  function captureAction(event) {
    const action = event.target.closest('button')?.dataset.action
    if (action === 'picking-help') { help.showModal(); return }
    if (action === 'album' && !busy && window.read().open) { album.click(); return }
    if (['shot','fixture','simulate'].includes(action)) void collect(action)
  }
  function selectPhoto() {
    const photo = album.files?.[0]
    album.value = ''
    if (photo) void collect('album', photo)
  }
  async function collect(action, selectedPhoto) {
    if (busy || !window.read().open || (action === 'fixture' && !development)) return
    busy = true
    updateWindow()
    try {
      if (action === 'shot' && !ready) {
        status.textContent = '正在开启相机…'
        ready = await camera.open()
        if (ready && !controller.signal.aborted) {
          cameraFrame.classList.add('camera-live')
          shutter.setAttribute('aria-label', simulated ? '拍照模拟采摘' : '拍照识别')
          status.textContent = simulated ? '相机已就绪 · 叶型由游戏随机抽取。' : '相机已就绪。'
        }
        return
      }
      const photo = selectedPhoto ?? (action === 'shot' ? await camera.capture() : new Blob(['tea-development-fixture']))
      if (simulated) {
        if (!controller.signal.aborted) showPicking(simulateTeaPicking())
        return
      }
      status.textContent = development ? '正在运行开发测试…' : '正在识别芽叶…'
      const recognition = await recognizer.recognize(photo, { signal:controller.signal })
      if (!controller.signal.aborted) showPicking(recognition)
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = error.code ? error.message
        : error.name === 'NotAllowedError' ? '没有相机权限，可在系统设置中允许。' : '相机或识别暂时不可用，请重试。'
    } finally {
      busy = false
      if (!controller.signal.aborted) updateWindow()
    }
  }
  view.addEventListener('click', captureAction)
  album.addEventListener('change', selectPhoto)
}
function showPicking(recognition) {
  run = { id:crypto.randomUUID(), recognition }
  page('picking-result',recognition.mode === 'simulation' ? '采摘结果' : '识别结果',`<div class="tea-result">
    <img src="${asset('craft/leaf.webp')}" alt=""><h2>${recognition.label}</h2>
    <p>${recognition.grade}茶青 ×${recognition.freshLeaves}</p>
    ${recognition.mode === 'simulation' ? '<p class="tea-tag">模拟采摘 · 随机叶型</p>' : development ? '<p class="tea-tag">开发测试标签</p>' : ''}
    </div><div class="tea-actions">${buttons('收入茶篓','fixation')}</div>`)
}
function workPage(id, heading, instruction, prop, controls) {
  const tool = `<div class="tea-tool" id="tea-tool"><img src="${(id === 'fixation' ? './play/fixation-stove.webp' : props[prop])}" alt="">
    <img class="tea-leaves" id="tea-leaves" src="${stageLeaves[id]}" alt=""></div>`
  const meters = '<div class="tea-meter-group" id="tea-meters"></div>'
  const status = '<p id="tea-readout" role="status"></p>'
  const updated = id !== 'roasting'
  const intro = id === 'fixation'
    ? gameIntro('第2步 · 杀青','先等锅温进入绿区，再下锅翻炒。')
    : gameIntro('第3步 · 揉捻','跟着箭头轻轻揉捻，让茶叶慢慢成形。')
  page(id, updated ? '采茶旅程' : heading, `${updated ? progressRail(id === 'fixation' ? 1 : 2) + intro : ''}
    <div class="tea-playfield">${updated
      ? `<div class="tea-game-scene">${tool}</div>${status}${meters}${id === 'rolling' ? '<div class="tea-milestones" aria-hidden="true"><span>0%</span><span>33%</span><span>66%</span><span>100%</span></div>' : ''}`
      : `<p class="tea-note">${instruction}</p>${meters}${tool}${status}`}</div>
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
  workPage('fixation','杀青 · 翻炒','','pan',
    buttons('下锅','load','disabled') + buttons('完成杀青','finish','disabled'))
  const pan = createFixation(performance.now())
  const load = view.querySelector('[data-action="load"]')
  const finish = view.querySelector('[data-action="finish"]')
  const tea = view.querySelector('#tea-leaves')
  tea.hidden = true
  let loaded = false
  let pourTimer
  let lastX
  const surface = view.querySelector('#tea-tool')
  const level = temperature => Math.max(0, Math.min(100, (temperature - 160) / 140 * 100))
  surface.insertAdjacentHTML('beforebegin', `<aside class="tea-heat">
    <span class="tea-phase-label" id="tea-fixation-phase">控制温度</span>
    <div class="tea-heat-scale">
      <div class="tea-thermometer" aria-hidden="true" style="--safe-min:${level(fixationRange.min)}%;--safe-max:${level(fixationRange.max)}%"><i></i><b></b></div>
      <div class="tea-heat-ticks" aria-hidden="true">${[300,280,260,240,220,200,180,160].map(value => `<span class="${value === fixationRange.min ? 'tea-heat-target' : ''}">${value}°C</span>`).join('')}</div>
    </div><small>${fixationRange.min}–${fixationRange.max}°C</small><output id="tea-temperature" aria-label="当前锅温"></output></aside>`)
  surface.insertAdjacentHTML('afterend', `<div class="tea-fixation-guide">
    <p id="tea-fixation-tip">锅温到 <strong>${fixationRange.min}–${fixationRange.max}°C</strong><br>就可以下锅啦！</p>
    <img src="./play/fan.webp" alt=""></div>`)
  surface.insertAdjacentHTML('beforeend', `<div class="tea-motion" aria-hidden="true" hidden><span>↺</span><span>↻</span></div>
    <img class="tea-fixation-pose tea-fixation-pour" src="./play/pour.webp" alt="" hidden>
    <img class="tea-fixation-pose tea-fixation-stir" src="./play/stir.webp" alt="" hidden>
    <div class="tea-falling-leaves" aria-hidden="true" hidden>
      ${Array.from({length:8},(_,index) => `<i style="--leaf:${index}"></i>`).join('')}
    </div>`)
  const cue = surface.querySelector('.tea-motion')
  const pourPose = surface.querySelector('.tea-fixation-pour')
  const stirPose = surface.querySelector('.tea-fixation-stir')
  const fallingLeaves = surface.querySelector('.tea-falling-leaves')
  const fanPose = view.querySelector('.tea-fixation-guide img')
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const track = view.querySelector('.tea-thermometer')
  const phaseLabel = view.querySelector('#tea-fixation-phase')
  const instruction = view.querySelector('.tea-game-cloud p')
  const temperature = view.querySelector('#tea-temperature')
  const meters = view.querySelector('#tea-meters')
  const tip = view.querySelector('#tea-fixation-tip')
  meters.hidden = true
  function tick() {
    const current = pan.advance(performance.now())
    track.style.setProperty('--heat', level(current.temperature) + '%')
    phaseLabel.textContent = loaded ? '左右翻炒' : '控制温度'
    track.closest('.tea-heat').classList.toggle('is-ready', current.canLoad)
    temperature.textContent = current.temperature + '°C'
    load.disabled = loaded || pourTimer !== undefined || !current.canLoad
    cue.hidden = !loaded
    cue.classList.toggle('is-beat', current.beatOpen)
    load.hidden = loaded
    finish.hidden = !loaded
    finish.disabled = !loaded
    meterRows([['杀青程度',current.progress]])
    readout(loaded ? (current.beatOpen ? '现在！左右翻炒' : '箭头亮起时左右滑') : pourTimer !== undefined ? '茶叶正在入锅…' : current.canLoad ? '现在下锅！' : '等锅温进入绿区')
  }
  let moved = false
  function stir(x,t,strength) {
    if (pan.stir(t,strength)) {
      const direction = x < 0 ? -1 : 1
      tuckLeaves(direction * 12)
      if (!reducedMotion.matches) {
        stirPose.getAnimations().forEach(animation => animation.cancel())
        stirPose.animate([
          { transform:'translate(0,0) rotate(0)' },
          { transform:`translate(${direction * 10}px,3px) rotate(${direction * 11}deg)` },
          { transform:'translate(0,0) rotate(0)' }
        ], { duration:380, easing:'ease-in-out' })
      }
      tick()
    }
  }
  setTrack((x,y,t,type) => {
    if (!loaded) return
    if (type === 'pointerdown') {
      lastX = x
      moved = false
    } else if (type === 'pointermove' && Math.abs(x-lastX) > 22) {
      stir(x-lastX,t,Math.min(1,Math.abs(x-lastX) / 32))
      moved = true
      lastX = x
    } else if (type === 'pointerup' && !moved) stir(x,t,1)
  })
  function finishPour() {
    pourTimer = undefined
    pourPose.hidden = true
    fallingLeaves.hidden = true
    stirPose.hidden = false
    loaded = true
    tea.hidden = false
    instruction.textContent = '高温翻炒，锁住茶叶的清香。'
    tip.textContent = '茶叶已入锅！箭头亮起时，左右滑动翻炒。'
    meters.hidden = false
    tick()
  }
  onActions(action => {
    if (action === 'load' && pan.load(performance.now())) {
      fanPose.hidden = true
      if (reducedMotion.matches) finishPour()
      else {
        pourPose.hidden = false
        fallingLeaves.hidden = false
        pourTimer = setTimeout(finishPour, 820)
        tick()
      }
    }
    if (action === 'finish' && loaded) {
      const current = pan.advance(performance.now())
      run.fixation = current.quality
      page('fixation-result','杀青完成',`<div class="tea-result"><img src="${props.pan}" alt=""><h2>杀青${stateNames[current.phase]}</h2><p>品质 ${current.quality} 分</p></div><div class="tea-actions">${buttons('继续揉捻','rolling')}</div>`)
    }
  },tick)
  const stopTick = cleanup
  cleanup = () => {
    clearTimeout(pourTimer)
    stopTick()
  }
  tick()
}
function rolling() {
  workPage('rolling','揉捻成形','','board',buttons('完成揉捻','finish','disabled'))
  view.querySelector('.tea-game-scene').insertAdjacentHTML('beforeend', '<img class="tea-scene-mascot" src="./play/fan.webp" alt="">')
  const surface = view.querySelector('#tea-tool')
  const radius = Math.max(1, Math.min(surface.clientWidth, surface.clientHeight) * .33)
  const pipe = createRolling(radius)
  const leaf = view.querySelector('#tea-leaves')
  const finish = view.querySelector('[data-action="finish"]')
  surface.insertAdjacentHTML('beforeend', `<div class="tea-motion" aria-hidden="true"><span>❮</span><i></i><span>❯</span></div>
    <div class="tea-orbit" aria-hidden="true" style="--orbit-diameter:${radius * 2}px"><span>➤</span><span>➤</span></div>`)
  const roundMs = 4600
  let started
  let round = 0
  let roundStart = 0
  let followed = false
  let quickResponses = 0
  let usedCircle = false

  function tick(now = performance.now()) {
    const nextRound = started === undefined ? 0 : Math.floor((now - started) / roundMs)
    if (nextRound !== round) {
      round = nextRound
      followed = false
      roundStart = pipe.read().useful
      pipe.release()
    }
    surface.dataset.gesture = round % 2 === 0 ? 'sweep' : 'circle'
    surface.classList.toggle('tea-motion-hit', followed)
    readout((followed ? '跟上了 · ' : '') + (round % 2 === 0 ? '左右来回' : '沿箭头绕圈'))
  }
  function show(result) {
    const image = rollingLeaves[result.phase]
    if (leaf.getAttribute('src') !== image) leaf.src = image
    leaf.dataset.phase = result.phase
    meterRows([['揉捻成形',result.progress]])
    finish.disabled = round === 0
  }
  setTrack((x,y,t,type) => {
    if (type === 'pointercancel' || type === 'pointerup' || type === 'lostpointercapture') { pipe.release(); return }
    if (started === undefined) started = t
    tick(t)
    const circle = round % 2 === 1
    const result = circle ? pipe.move(x,y,t) : pipe.sweep(x,y,t)
    if (!followed && result.useful - roundStart >= .7) {
      followed = true
      usedCircle ||= circle
      if (t - started - round * roundMs <= 1850) quickResponses++
      tick(t)
    }
    show(result)
  })
  onActions(action => {
    if (action === 'finish' && !finish.disabled) {
      const response = usedCircle ? quickResponses / (round + 1) : 0
      run.rolling = Math.round(pipe.read().quality * (.8 + .2 * response))
      roasting()
    }
  }, () => { tick(); show(pipe.read()) })
  tick()
  show(pipe.read())
}
function roasting() {
  workPage('roasting','烘焙 · 提香','先加火升温，再翻叶提香。','basket',
    '<div class="tea-fire-control"><button type="button" data-action="lower" aria-label="减小火候">−</button><label class="tea-fire">火候<input id="tea-fire" aria-label="火候" type="range" min="0" max="100" value="20"><small>低火 · 适温区 · 高火</small></label><button type="button" data-action="raise" aria-label="提高火候">+</button></div>'
    + buttons('翻动茶叶','turn','disabled') + buttons('出笼','finish','disabled'))
  const fire = view.querySelector('#tea-fire')
  const turn = view.querySelector('[data-action="turn"]')
  const finish = view.querySelector('[data-action="finish"]')
  const guide = view.querySelector('.tea-note')
  const oven = createRoasting(performance.now())
  function updateFire(value) {
    fire.value = value
    oven.setFire(Number(fire.value) / 100, performance.now())
    tick()
  }
  function tick() {
    const current = oven.advance(performance.now())
    const ended = current.progress >= 1
    const canTurn = !ended && current.needsTurn && current.heat === 'ideal'
    meterRows([['干燥',current.dryness],['香气',current.aroma],['烘焙进度',current.progress]])
    turn.disabled = !canTurn
    turn.classList.toggle('tea-turn-due', canTurn)
    finish.disabled = !ended && current.phase === 'under'
    fire.disabled = ended
    view.querySelector('[data-action="lower"]').disabled = ended || Number(fire.value) === 0
    view.querySelector('[data-action="raise"]').disabled = ended || Number(fire.value) === 100
    const hint = current.phase === 'over' ? '烘焙过度，立即出笼'
      : current.phase === 'ready' ? '干燥达标，可以出笼'
      : ended ? '时间到，出笼查看品质'
      : current.heat === 'high' ? '火候偏高，点 − 减火'
      : current.heat === 'low' ? '火候偏低，点 + 加火'
      : current.heat === 'warming' ? '正在升温，等锅温到 63°C'
      : canTurn ? '温度合适！现在翻叶'
      : current.aromaRising ? '香气正在上升，保持火候'
      : '保持火候，茶叶正在干燥'
    guide.textContent = current.phase !== 'under' || ended ? '出笼 · 查看本批品质'
      : current.heat === 'ideal' ? '提香 · 按钮亮起时翻叶' : '调火 · 目标温度 63–98°C'
    readout(current.temperature + '°C · ' + hint)
  }
  fire.addEventListener('input', () => updateFire(fire.value))
  onActions(action => {
    if (action === 'lower' || action === 'raise') updateFire(Number(fire.value) + (action === 'raise' ? 12 : -12))
    if (action === 'turn' && !turn.disabled) { oven.turn(performance.now()); tuckLeaves(9); tick() }
    if (action === 'finish' && !finish.disabled) { run.roasting = oven.advance(performance.now()).quality; result() }
  }, tick)
  updateFire(fire.value)
}
function result() {
  currentBatch = gradeBatch({ ...run, picking:run.recognition.score })
  const entries = Object.values(currentBatch.metrics)
  page('result','制茶完成',`<div class="tea-result"><img src="${asset('craft/tea.webp')}" alt="">
    <h2>${currentBatch.grade ? currentBatch.grade + ' · 黄山毛峰' : '本批未达到入藏标准'}</h2>
    <p>综合 ${currentBatch.total} 分</p><dl>${['采摘','杀青','揉捻','烘焙'].map((label,i)=>`<div><dt>${label}</dt><dd>${entries[i]}</dd></div>`).join('')}</dl>
    ${!run.recognition.canSaveReward ? '<p class="tea-tag">体验记录 · 本批不计入正式收藏</p>' : ''}</div>
    <p id="tea-status" role="status"></p><div class="tea-actions">${run.recognition.canSaveReward ? buttons('记录本次制茶','save') : ''}${buttons('返回首页','home')}</div>`)
}
const guideEntries = [
  ['single-bud', '单芽', '只采一个嫩芽，芽头肥壮，滋味鲜爽。'],
  ['bud-one-opening-leaf', '一芽一叶初展', '第一片叶刚刚展开，鲜嫩含香。'],
  ['bud-one-leaf', '一芽一叶展开', '第一片叶已完全展开，香气更足。'],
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
    const unlocked = new Set((await readTeaBatches()).map(row => row.shape))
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
    <summary><img src="${collectionArt('bag')}" alt=""><span class="tea-bag-label"><strong>黄山毛峰</strong><time></time><em></em></span>
    <b class="tea-bag-score"></b><b class="tea-bag-chevron" aria-hidden="true"></b></summary>
    <div class="tea-bag-metrics">${teaMetrics.map(([key,label,art]) => `<div data-metric="${key}"><img src="${art}" alt="">
      <span>${label}</span><strong></strong><progress max="100" aria-label="${label}评分"></progress></div>`).join('')}</div>
  </details>`
  const details = item.querySelector('details')
  details.open = expanded
  const date = new Date(row.finishedAt)
  item.querySelector('time').textContent = Number.isFinite(date.getTime()) ? date.toLocaleDateString('zh-CN') : '日期未知'
  item.querySelector('em').textContent = row.grade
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
      empty.innerHTML = `<img src="${collectionArt('bag')}" alt=""><p>还没有收藏的茶叶。</p>${buttons('开始采茶','journey')}`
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
  if (action==='journey') journey()
  if (action==='capture') capturePage()
  if (action==='fixation' && screen==='picking-result' && run) fixation()
  if (action==='rolling') rolling()
  if (action==='bags'||action==='journal') void library(action)
  if (action==='guide') void teaGuide()
  if (action==='save') {
    button.disabled=true
    try { await saveTeaBatch(run); if(button.isConnected) void library('journal') }
    catch { if(button.isConnected){view.querySelector('#tea-status').textContent='保存失败，请重试。';button.disabled=false} }
  }
})
back.addEventListener('click',()=>{
  if(screen==='home') location.href='../#route'
  else if(['capture','picking-result','fixation'].includes(screen)) journey()
  else home()
})
window.addEventListener('pagehide', () => cleanup())
home()
