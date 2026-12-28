import { readPhoto } from '../pine-diary/camera.js'
import { pineConsent, enablePineUpload, recognizePine } from '../pine-diary/recognition.js?v=pine-vision'
import { inkUnlocked, readStops } from '../journey-data.js'
import { inkQuality, readInkCollection, saveInk, claimPineBranch, usePineBranch } from './records.js?v=pine-vision'

const game = document.querySelector('#ink-game')
const standalone = matchMedia('(display-mode: standalone)')
const viewport = window.visualViewport
function fitCoverToScreen() {
  const root = document.documentElement
  const visibleHeight = Math.min(window.innerHeight, viewport?.height ?? window.innerHeight)
  const gap = window.screen.height - visibleHeight
  const installed = standalone.matches || navigator.standalone === true
  const useScreen = installed && window.screen.height > window.screen.width
    && Math.abs(window.screen.width - window.innerWidth) <= 2
    && (viewport?.scale ?? 1) === 1 && gap >= 0 && gap <= 100
  root.style.setProperty('--ink-cover-height', useScreen ? window.screen.height + 'px' : '100dvh')
  root.style.setProperty('--ink-cover-extra', useScreen ? gap + 'px' : '0px')
}
standalone.addEventListener('change',fitCoverToScreen)
window.addEventListener('resize',fitCoverToScreen)
window.addEventListener('pageshow',fitCoverToScreen)
viewport?.addEventListener('resize',fitCoverToScreen)
fitCoverToScreen()

// Lock touch and wheel movement on the illustrated stages without clipping the document's painted canvas.
function keepCoverStill(event) {
  if (game.classList.contains('full-height-stage') && event.cancelable) event.preventDefault()
}
window.addEventListener('touchmove',keepCoverStill,{ passive:false })
window.addEventListener('wheel',keepCoverStill,{ passive:false })
window.addEventListener('scroll',() => {
  if (game.classList.contains('full-height-stage') && window.scrollY !== 0) window.scrollTo(0,0)
})

const titles = {
  cover:'徽墨记', camera:'采集松枝', smoke:'点烟取烟', mix:'和胶拌料',
  hammer:'千锤百炼', press:'压制成型', dry:'自然晾墨', polish:'打磨上色',
  gild:'打磨上色', result:'制墨完成', map:'名松地图', collection:'我的墨谱'
}
const molds = { pine:'迎客松', huizhou:'徽州印', cloud:'云海纹' }
const origins = { profile:'../#profile', station:'../#station/south-gate' }
const origin = origins[new URLSearchParams(location.search).get('from')] ?? '../#route'
const sceneNames = { cover:'cover-full', map:'library', collection:'library', polish:'finish', gild:'finish' }
let current
let lifetime
let attempt
let cameraStream
let sound

const asset = (type, name, extension = type === 'photos' ? 'webp' : 'png') => `./art/${type}/${name}.${extension}`
const image = (name, className = '', alt = '') => `<img draggable="false" class="${className}" src="${asset('props',name)}" alt="${alt}">`
const control = (name, label) => `<img draggable="false" src="${asset('controls',name)}" alt="${label}">`
const button = (label, id, style = '') => `<button type="button" class="pill ${style}" id="${id}">${label}</button>`
const panel = (markup, extra = '') => `<section class="panel ${extra}">${markup}</section>`
const byId = id => document.getElementById(id)
const on = (target, type, handler) => target.addEventListener(type, handler, { signal:lifetime.signal })
const activate = (id, handler) => on(byId(id), 'click', handler)
const progress = (label = '进度') => `<progress max="100" value="0" aria-label="${label}"></progress>`
const material = () => attempt.famous ? '上等松枝' : '下等松枝'

function stopCamera() {
  cameraStream?.getTracks().forEach(track => track.stop())
  cameraStream = null
}

function wait(ms, callback) {
  const timer = setTimeout(callback, ms)
  lifetime.signal.addEventListener('abort', () => clearTimeout(timer), { once:true })
}

function animate(callback) {
  const signal = lifetime.signal
  let id
  const start = performance.now()
  function frame(now) {
    if (!signal.aborted && callback(now - start) !== false) id = requestAnimationFrame(frame)
  }
  id = requestAnimationFrame(frame)
  signal.addEventListener('abort', () => cancelAnimationFrame(id), { once:true })
}

function timed(duration, update, done) {
  update(0)
  animate(elapsed => {
    const fraction = Math.min(1, elapsed / duration)
    update(fraction)
    if (fraction < 1) return true
    done()
    return false
  })
}

function screen(id, markup) {
  lifetime?.abort()
  lifetime = new AbortController()
  if (id !== 'camera') {
    stopCamera()
  }
  current = id
  game.dataset.stage = id
  const scene = sceneNames[id] ?? id
  const library = scene === 'library'
  const extendArt = ['smoke','hammer','press','dry','finish','result'].includes(scene) && id !== 'map' && id !== 'collection'
  game.classList.toggle('full-height-stage', extendArt || id === 'cover' || id === 'mix')
  game.classList.toggle('extended-scene', extendArt)
  if (extendArt) {
    game.style.setProperty('--scene-foot', `url("./art/scenes/${scene}-foot.webp?v=stage-edges")`)
    game.style.setProperty('--scene-art', `url("${asset('scenes',scene)}")`)
  } else {
    game.style.removeProperty('--scene-foot')
    game.style.removeProperty('--scene-art')
  }
  game.innerHTML = `<div class="world"><img class="scene" src="${asset('scenes',scene,library ? 'webp' : 'png')}${id === 'cover' ? '?v=full-bleed' : id === 'mix' ? '?v=ingredient-states' : id === 'press' ? '?v=press-surface' : ''}" alt=""></div>
    ${library ? '' : `<h1 class="${id === 'camera' ? 'screen-title' : 'visually-hidden'}" tabindex="-1">${titles[id]}</h1>`}
    <button class="back art-button" id="back" type="button">${control('back','返回')}</button>${markup}`
  const world = game.querySelector('.world')
  for (const prop of game.querySelectorAll('[data-prop]')) world.append(prop)
  activate('back', () => id === 'cover' ? location.assign(origin) : showCover())
  if (library) {
    game.querySelector('.library').insertAdjacentHTML('afterbegin',
      `<h1 class="library-title" tabindex="-1">${control(id + '-title',titles[id])}</h1>`)
  }
  game.querySelector('h1').focus({ preventScroll:true })
}

function showCover() {
  const unlocked = inkUnlocked()
  screen('cover', `<div class="cover-actions">
    <button type="button" class="art-button" id="start" ${unlocked ? '' : 'disabled'}>${control('start','开始游戏')}</button>
    <div class="cover-secondary">
      <button type="button" class="art-button" id="map">${control('map','名松地图')}</button>
      <button type="button" class="art-button" id="collection">${control('collection','我的墨谱')}</button>
    </div>
    ${unlocked ? '' : '<p class="locked">完成光明顶打卡后解锁</p>'}</div>`)
  activate('start', () => {
    if (!inkUnlocked()) return
    attempt = { id:crypto.randomUUID(), famous:false, hits:0, clicks:0, mold:'pine' }
    showCamera()
  })
  activate('map', showMap)
  activate('collection', showCollection)
}

function showCamera() {
  screen('camera', `<video id="video" autoplay muted playsinline hidden></video>
    <div class="viewfinder"><i></i><i></i><i></i><i></i></div>
    <p class="camera-hint" id="camera-status" role="status">将松树置于取景框内</p>
    <div class="camera-controls">
      <button type="button" id="gallery" class="camera-icon" aria-label="从相册选择"><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 17 5-5 4 4 3-3 6 5"/><circle cx="15.5" cy="8.5" r="1.5"/></svg></button>
      <button type="button" id="shutter" aria-label="拍照"></button>
      <button type="button" id="camera" class="camera-icon" aria-label="打开相机"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h4l2-3h4l2 3h4a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/></svg></button>
    </div>
    <input id="photo" type="file" accept="image/*" hidden>
    <input id="capture" type="file" accept="image/*" capture="environment" hidden>
    <dialog id="recognition" aria-labelledby="recognition-title"></dialog>`)
  const video = byId('video')
  const status = byId('camera-status')
  const file = byId('photo')
  const capture = byId('capture')
  let preparing=false
  const accept = async blob => {
    if (!blob || current !== 'camera' || preparing || byId('recognition').open) return
    preparing=true
    const signal=lifetime.signal
    try {
      const photo=await readPhoto(blob)
      if(!signal.aborted) recognize(photo)
    } catch {
      if(!signal.aborted) status.textContent='照片无法读取，请重新拍摄或选择。'
    } finally { preparing=false }
  }
  for (const input of [file,capture]) on(input, 'change', () => {
    accept(input.files[0])
    input.value = ''
  })
  activate('gallery', () => file.click())
  activate('camera', () => capture.click())
  activate('shutter', () => {
    if (video.readyState < 2 || !video.videoWidth) {
      capture.click()
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d').drawImage(video, 0, 0)
    canvas.toBlob(accept, 'image/jpeg', .85)
  })
  const signal = lifetime.signal
  navigator.mediaDevices?.getUserMedia({ video:{ facingMode:{ ideal:'environment' } }, audio:false }).then(stream => {
    if (signal.aborted || byId('recognition').open) {
      stream.getTracks().forEach(track => track.stop())
      return
    }
    cameraStream = stream
    video.srcObject = stream
    video.hidden = false
  }).catch(() => {
    if (!signal.aborted) status.textContent = '可拍摄或从相册选择松树照片'
  })
}

function recognize(photo) {
  stopCamera()
  const dialog=byId('recognition')
  const request=new AbortController()
  const cancel=()=>request.abort()
  lifetime.signal.addEventListener('abort',cancel,{once:true})
  dialog.addEventListener('close',()=>{
    lifetime.signal.removeEventListener('abort',cancel)
    cancel()
    if(dialog.isConnected && current==='camera') showCamera()
  },{once:true})
  const preview='<img class="photo" alt="本次拍摄的松树">'
  dialog.innerHTML=`<h2 id="recognition-title">确认照片</h2>${preview}
    <p id="pine-result" role="status"></p>${pineConsent()}${button('重新拍摄','retake','dark')}`
  dialog.querySelector('img').src=photo
  activate('retake',()=>dialog.close())
  dialog.showModal()
  enablePineUpload(dialog,async ()=>{
    const status=byId('pine-result')
    status.textContent='正在寻找松树特征并匹配名松……'
    try {
      const result=await recognizePine(photo,{game:'ink',
        stationId:readStops()['greeting-pine']?.time?'greeting-pine':'bright-summit',signal:request.signal})
      if(request.signal.aborted)return
      if(!['famous_pine','ordinary_pine'].includes(result.classification)) {
        status.textContent=result.message
        return
      }
      const famous=result.classification==='famous_pine'
      dialog.innerHTML=`<h2 id="recognition-title">${famous?'发现名松！':'发现松树！'}</h2>
        ${famous?'<div class="stars" aria-hidden="true">★★★</div>':''}
        ${preview}<h3></h3><p id="pine-result" role="status"></p>
        <div class="reward">${image('soot-dish')}<span><strong>${famous?'上等松枝':'下等松枝'} ×1</strong>
        <small>虚拟制墨材料，请勿采折实景松枝</small></span></div>
        ${button('收下材料','collect','dark')}${button('重新拍摄','retake')}`
      dialog.querySelector('img').src=photo
      dialog.querySelector('h3').textContent=result.treeName??'普通松树'
      activate('retake',()=>dialog.close())
      activate('collect',()=>{
        const collect=byId('collect')
        collect.disabled=true
        try {
          const branch=claimPineBranch(attempt.id,result)
          attempt.famous=branch.grade==='high'
          attempt.treeId=branch.treeId
          showSmoke()
        } catch {
          byId('pine-result').textContent='暂时无法保存材料，请重试。'
          collect.disabled=false
        }
      })
    } catch(error) {
      if(!request.signal.aborted)status.textContent=error.message
    }
  })
}

function showSmoke() {
  screen('smoke', `<button class="art-button wick" id="wick" data-prop aria-label="点燃灯芯">${image('lamp')}</button>
    <div class="smoke-effects" data-prop>${image('flame','flame')}${image('smoke','smoke-wisp')}</div>
    ${panel(`<strong id="smoke-hint">点击灯芯，开始点烟</strong><p>集烟进度 <b id="smoke-value">0%</b></p>${progress('集烟进度')}`)}`)
  activate('wick', () => {
    try { usePineBranch(attempt.id) }
    catch { byId('smoke-hint').textContent='暂时无法使用松枝，请重试。'; return }
    byId('wick').disabled = true
    game.classList.add('burning')
    lifetime.signal.addEventListener('abort', () => game.classList.remove('burning'), { once:true })
    byId('smoke-hint').textContent = '正在收集松烟'
    const meter = game.querySelector('progress')
    timed(4200, fraction => {
      meter.value = fraction * 100
      byId('smoke-value').textContent = Math.floor(meter.value) + '%'
    }, showMix)
  })
}

// Coordinates are normalized to the tracked surface, so the same gestures work at any viewport size.
function gesture(surface, handlers) {
  let pointer
  let bounds
  function point(event) {
    return { x:(event.clientX - bounds.left) / bounds.width, y:(event.clientY - bounds.top) / bounds.height }
  }
  on(surface,'pointerdown', event => {
    if (pointer !== undefined || event.button !== 0) return
    bounds = surface.getBoundingClientRect()
    pointer = event.pointerId
    surface.setPointerCapture(pointer)
    handlers.start?.(point(event))
  })
  on(surface,'pointermove', event => {
    if (event.pointerId === pointer) handlers.move?.(point(event))
  })
  for (const type of ['pointerup','pointercancel','lostpointercapture']) on(surface,type,event => {
    if (event.pointerId !== pointer) return
    pointer = undefined
    handlers.end?.(point(event), type === 'pointerup')
  })
}

function showMix() {
  const ingredients = [['soot-dish','松烟'],['glue-dish','胶液'],['spice-dish','辅料']]
  screen('mix', `<div id="bowl" class="bowl" aria-label="搅拌盆" data-prop>
      ${image('empty-bowl','empty-bowl')}
      <canvas id="ink-mixture" aria-hidden="true"></canvas>
      ${image('stick','mix-stick')}
    </div><div class="ingredients" data-prop>${ingredients.map(([art,label], i) =>
      `<button type="button" class="art-button ingredient" id="ingredient-${i}">${image(art)}<span>${label}</span></button>`).join('')}</div>
    ${panel('<strong id="mix-hint" role="status">拖入原料，滑动搅拌</strong>','mix-panel')}`)
  const bowl = byId('bowl')
  const hint = byId('mix-hint')
  const canvas = byId('ink-mixture')
  const ink = canvas.getContext('2d')
  const stick = bowl.querySelector('.mix-stick')
  const textures = Object.fromEntries(['soot-powder','glue-surface','spice-powder','stirred-surface'].map(name => {
    const texture = new Image()
    texture.onload = paint
    texture.src = asset('props', name)
    return [name, texture]
  }))
  let added = 0, stirred = 0, angle = 0, previous, ready = false
  let settling
  const stirDistance = 3.5

  function paint() {
    const { width,height } = canvas.getBoundingClientRect()
    const dpr = devicePixelRatio || 1
    const w = Math.max(1, Math.round(width*dpr)), h = Math.max(1, Math.round(height*dpr))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    ink.setTransform(w,0,0,h,0,0)
    ink.clearRect(0,0,1,1)
    ink.save()
    ink.beginPath()
    ink.ellipse(.5,.287,.429,.24,0,0,Math.PI*2)
    ink.clip()

    function texture(name,x,y,width,height,opacity = 1) {
      const art = textures[name]
      if (!art.complete || !art.naturalWidth || opacity <= 0) return
      ink.globalAlpha = opacity
      ink.drawImage(art,x,y,width,height)
    }
    const mixed = Math.min(1, stirred / stirDistance)
    if (added >= 2) texture('glue-surface',.115,added === 3 ? .323 : .382,.77,added === 3 ? .295 : .225,1-mixed)
    if (added) texture('soot-powder',.345,added === 1 ? .399 : .459,.31,.135,1-mixed)
    if (added === 3) {
      texture('spice-powder',.421,.415,.245,.125,1-mixed)
      // Both paint layers stay in the bowl's perspective; only their opacity changes.
      texture('stirred-surface',.10,.286,.80,.341,.16+.84*mixed)
    }
    if (settling) {
      const { name,x,y,fraction } = settling
      texture(name,x+(.43-x)*fraction,y+(.422-y)*fraction,.14+fraction*.12,.096,1-fraction*.2)
    }
    ink.restore()
  }
  const resize = new ResizeObserver(paint)
  resize.observe(bowl)
  lifetime.signal.addEventListener('abort', () => resize.disconnect(), { once:true })

  ingredients.forEach(([,label], index) => {
    const dish = byId('ingredient-' + index)
    dish.disabled = index !== 0
    const sprite = dish.querySelector('img')
    let width, height, origin
    gesture(dish, {
      start(point) {
        origin = point
        const bounds = dish.getBoundingClientRect()
        width = bounds.width
        height = bounds.height
      },
      move({x,y}) {
        sprite.style.transform = `translate(${(x-origin.x)*width}px,${(y-origin.y)*height}px)`
      },
      end({x,y}, released) {
        const rect = dish.getBoundingClientRect()
        const target = bowl.getBoundingClientRect()
        const dropX = (rect.left + x*rect.width - target.left) / target.width
        const dropY = (rect.top + y*rect.height - target.top) / target.height
        sprite.style.transform = ''
        const atMouth = Math.hypot((dropX-.5)/.44,(dropY-.35)/.27) <= 1
        if (!released || index !== added || !atMouth) return
        dish.disabled = true
        dish.dataset.added = 'true'
        dish.querySelector('span').textContent = label + ' ✓'
        const name = ['soot-powder','glue-surface','spice-powder'][index]
        settling = { name,x:dropX-.07,y:Math.min(.42,dropY)-.11,fraction:0 }
        timed(280, fraction => {
          settling.fraction = fraction
          paint()
        }, () => {
          settling = undefined
          ++added
          bowl.dataset.ingredients = String(added)
          paint()
          const next = byId('ingredient-' + added)
          if (next) next.disabled = false
          hint.textContent = next ? '继续拖入' + ingredients[added][1] : '拖动木棒，均匀搅拌'
          if (!next) positionStick()
        })
      }
    })
  })

  function positionStick() {
    stick.style.left = 50 + 13*Math.sin(angle) + '%'
    stick.style.top = 47 + 3*Math.cos(angle) + '%'
    stick.style.setProperty('--stick-rotation', 24*Math.sin(angle) + 'deg')
  }

  gesture(bowl, {
    start(point) { if (added === ingredients.length && !ready) previous = point },
    move(point) {
      if (!previous || ready) return
      const dx = point.x - previous.x
      const dy = point.y - previous.y
      const distance = Math.hypot(dx,dy)
      if (distance < .009) return
      previous = point
      // Dragging the handle or sweeping across the bowl turns the stick in the ink.
      const motion = Math.min(distance,.14)
      const direction = Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : Math.sign(dy)
      angle += direction * motion * 12
      stirred += motion
      positionStick()
      paint()
      if (stirred >= stirDistance) {
        ready = true
        attempt.mixed = true
        hint.textContent = '墨料已搅拌均匀'
        wait(850,showHammer)
      }
    },
    end() { previous = undefined }
  })
}

function playStrike() {
  if (!sound || sound.state !== 'running') return
  const oscillator = sound.createOscillator()
  const volume = sound.createGain()
  const now = sound.currentTime
  oscillator.type = 'triangle'
  oscillator.frequency.setValueAtTime(185,now)
  oscillator.frequency.exponentialRampToValueAtTime(75,now+.065)
  volume.gain.setValueAtTime(.055,now)
  volume.gain.exponentialRampToValueAtTime(.001,now+.085)
  oscillator.connect(volume).connect(sound.destination)
  oscillator.start(now)
  oscillator.stop(now+.09)
}

function showHammer() {
  screen('hammer', `<div class="hammer-assembly" data-prop>${image('mallet','mallet')}</div>
    <div class="hammer-dough" data-prop>${image('dough')}</div><span id="strike-lines" aria-hidden="true" data-prop></span>
    ${panel(`<strong id="hammer-hint" role="status">光标进入绿色区域时点击</strong>
      <div class="beat" aria-hidden="true"><i id="beat-marker"></i></div>${button('锤墨','hammer')}
      <p>精准捶打 <b id="hits">0/10</b></p>`,'hammer-panel')}`)
  let position = 0
  let striking = false
  const marker = byId('beat-marker')
  const hammer = byId('hammer')
  const tool = game.querySelector('.mallet')
  const dough = game.querySelector('.hammer-dough')
  const lines = byId('strike-lines')
  animate(elapsed => {
    const phase = (elapsed % 2400) / 1200
    position = phase < 1 ? phase : 2 - phase
    marker.style.left = position * 100 + '%'
  })
  activate('hammer', () => {
    if (striking) return
    striking = true
    if (!sound && window.AudioContext) sound = new AudioContext()
    sound?.resume().catch(() => {})
    attempt.clicks++
    const distance = Math.abs(position-.5)
    const perfect = distance <= .065
    byId('hammer-hint').textContent = perfect ? '完美' : distance <= .26 ? '良好' : '偏差，再试试'
    if (perfect) byId('hits').textContent = ++attempt.hits + '/10'
    tool.animate([
      {transform:'rotate(0deg)'},{transform:'rotate(14deg)',offset:.19},
      {transform:'rotate(-108deg)',offset:.55},{transform:'rotate(-103deg)',offset:.64},
      {transform:'rotate(0deg)'}
    ],{duration:430,easing:'ease-in-out'})
    wait(237, () => {
      playStrike()
      dough.animate([{transform:'scale(1,1)'},{transform:'scale(1.035,.88)'},{transform:'scale(1,1)'}],160)
      lines.animate([{opacity:1,transform:'scale(.85)'},{opacity:0,transform:'scale(1.2)'}],180)
    })
    wait(445, () => {
      striking = false
      if (attempt.hits === 10) showPress()
    })
  })
}

function showPress() {
  const lidSource = key => `./art/props/${key}-lid-open.webp`
  for (const key of Object.keys(molds)) new Image().src = lidSource(key)
  screen('press', `<div class="mold-show" id="mold-show" data-prop><img class="mold-dough" src="./art/props/press-dough.webp" alt=""><img class="mold-lid" src="${lidSource(attempt.mold)}" alt="">${image('mold-closed','mold-closed')}${image(attempt.mold+'-pressed','pressed-ink')}</div>
    ${panel(`<div class="tool-options" id="molds">${Object.entries(molds).map(([key,label]) =>
      `<button type="button" class="tool-tile" data-mold="${key}" aria-pressed="${key === attempt.mold}">${image(key+'-mold')}<span>${label}</span></button>`).join('')}</div>
      <p id="press-hint" role="status">选择墨模，长按压制</p>${button('长按压制','press')}`,'press-panel')}`)
  const mold = byId('mold-show')
  const press = byId('press')
  const tiles = [...byId('molds').querySelectorAll('button')]
  let holding = false, finished = false, fraction = 0
  for (const tile of tiles) on(tile,'click',() => {
    if (holding || finished) return
    attempt.mold = tile.dataset.mold
    for (const other of tiles) other.setAttribute('aria-pressed',String(other === tile))
    mold.querySelector('.mold-lid').src = lidSource(attempt.mold)
    mold.querySelector('.pressed-ink').src = asset('props',attempt.mold+'-pressed')
  })
  function renderPress(value) {
    // Ease the lid into its closed pose and keep the surfaces opaque as they move.
    const pose = value*value*(3-2*value)
    mold.style.setProperty('--lid-drop', pose*85 + '%')
    mold.style.setProperty('--lid-slide', pose*11 + '%')
    mold.style.setProperty('--lid-flatten', String(1-pose*.51))
    mold.style.setProperty('--lid-turn', pose*10 + 'deg')
    const closed = value >= .92
    mold.style.setProperty('--closed', closed ? '1' : '0')
    mold.style.setProperty('--open', closed ? '0' : '1')
    if (!finished) {
      mold.style.setProperty('--dough-compression', String(1-pose*.29))
      mold.style.setProperty('--dough',closed ? '0' : '1')
    }
  }
  function cancelHold() {
    holding = false
    press.classList.remove('holding')
  }
  function hold() {
    if (holding || finished) return
    holding = true
    press.classList.add('holding')
  }
  on(press,'pointerdown', event => {
    if (event.button !== 0) return
    press.setPointerCapture(event.pointerId)
    hold()
  })
  for (const event of ['pointerup','pointercancel','lostpointercapture','blur']) on(press,event,cancelHold)
  on(press,'keydown', event => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      hold()
    }
  })
  on(press,'keyup',cancelHold)
  let past
  animate(elapsed => {
    const delta = past === undefined ? 0 : Math.min(50,elapsed-past)
    past = elapsed
    fraction = Math.max(0, Math.min(1,fraction+(holding ? delta/1050 : -delta/270)))
    renderPress(fraction)
    if (fraction < 1) return true
    finished = true
    attempt.pressed = true
    cancelHold()
    press.disabled = true
    for (const tile of tiles) tile.disabled = true
    byId('press-hint').textContent = '压制完成，正在脱模'
    mold.style.setProperty('--dough','0')
    mold.classList.add('revealed')
    wait(220, () => timed(500, value => renderPress(1-value), () => wait(670,showDry)))
    return false
  })
}

function showDry() {
  screen('dry', panel(`<strong>墨锭正在自然晾干…</strong><output id="countdown" aria-label="剩余时间">00:10</output><p>稍等片刻，即可完成晾墨</p>${progress('晾墨进度')}`,'dry-panel'))
  const meter = game.querySelector('progress')
  let last
  timed(10000, fraction => {
    meter.value = fraction * 100
    const remaining = Math.ceil(10 * (1 - fraction))
    if (remaining !== last) byId('countdown').textContent = '00:' + String(remaining).padStart(2,'0')
    last = remaining
  }, () => showFinish(false))
}

function showFinish(gilding) {
  const tool = gilding ? 'brush' : 'stone'
  screen(gilding ? 'gild' : 'polish', `<div class="ink-piece" id="ink-piece" data-prop>${image(attempt.mold+'-plain')}
      ${gilding ? '<canvas id="gilding" aria-hidden="true"></canvas>' : ''}</div>
    <div id="work-area" class="work-area" data-prop aria-label="${gilding ? '沿纹样滑动描金' : '沿墨锭边缘滑动打磨'}">${image(tool,'moving-tool')}</div>
    ${panel(`<div class="tool-options finishing-tools">
      <div class="tool-tile" data-active="${!gilding}">${image('stone')}打磨</div>
      <div class="tool-tile" data-active="${gilding}">${image('brush')}描金</div></div>
      <p>${gilding ? '沿墨锭纹样滑动，描出金色' : '沿墨锭边缘滑动，打磨平整'}</p>`,'finish-panel')}`)
  const area = byId('work-area')
  const sprite = area.querySelector('img')
  const piece = byId('ink-piece')
  const canvas = byId('gilding')
  const layer = canvas?.getContext('2d')
  const mask = document.createElement('canvas')
  const dpr = devicePixelRatio || 1
  const w = mask.width = Math.max(1, Math.round(piece.clientWidth*dpr))
  const h = mask.height = Math.max(1, Math.round(piece.clientHeight*dpr))
  if (canvas) {
    canvas.width = w
    canvas.height = h
  }
  const brush = mask.getContext('2d',{ willReadFrequently:true })
  const gold = new Image()
  if (gilding) gold.src = asset('props', attempt.mold+'-gold')
  let previous, distance = 0, complete = false
  function draw(point) {
    if (complete) return
    const surface = area.getBoundingClientRect()
    const bounds = piece.getBoundingClientRect()
    const deltaX = surface.left + surface.width * point.x - (bounds.left + bounds.width / 2)
    const deltaY = surface.top + surface.height * point.y - (bounds.top + bounds.height / 2)
    const rotation = new DOMMatrix(getComputedStyle(piece).transform).inverse()
    const local = new DOMPoint(deltaX, deltaY).matrixTransform(rotation)
    const x = .5 + local.x / piece.clientWidth
    const y = .5 + local.y / piece.clientHeight
    sprite.style.left = point.x * 100 + '%'
    sprite.style.top = point.y * 100 + '%'
    const inside = x >= 0 && x <= 1 && y >= 0 && y <= 1
    if (!inside) {
      previous = undefined
      return
    }
    if (gilding && gold.complete && gold.naturalWidth) {
      brush.lineWidth = w * .078
      brush.lineCap = 'round'
      brush.beginPath()
      brush.moveTo((previous?.x ?? x) * w,(previous?.y ?? y) * h)
      brush.lineTo(x * w + .01,y * h)
      brush.stroke()
      layer.clearRect(0,0,w,h)
      layer.globalCompositeOperation = 'source-over'
      layer.drawImage(gold,0,0,w,h)
      layer.globalCompositeOperation = 'destination-in'
      layer.drawImage(mask,0,0)
      const pixels = brush.getImageData(Math.floor(w*.11),Math.floor(h*.15),Math.max(1,Math.floor(w*.78)),Math.max(1,Math.floor(h*.66))).data
      let covered = 0
      for (let i=3;i<pixels.length;i+=4) if (pixels[i] > 128) covered++
      complete = covered / (pixels.length/4) >= .58
    } else if (!gilding) {
      const edge = Math.min(x,1-x,y,1-y)
      if (edge < .24 && previous) distance += Math.min(.12,Math.hypot(x-previous.x,y-previous.y))
      piece.style.setProperty('--polish', String(Math.min(.6,distance/9)))
      complete = distance >= 4.4
    }
    previous = { x,y }
    if (complete) {
      if (gilding) attempt.gilded = true
      else attempt.polished = true
      wait(200, gilding ? showResult : () => showFinish(true))
    }
  }
  gesture(area,{ start:draw, move:draw, end() { previous = undefined } })
}

function makeResult() {
  return {
    id:attempt.id,
    name:molds[attempt.mold] + '·松烟墨',
    image:new URL(asset('props', attempt.mold+'-gold'), location.href).pathname,
    mold:attempt.mold,
    rawMaterial:material(),
    pineId:attempt.treeId??null,
    hammerAccuracy:attempt.hits / attempt.clicks,
    craft: {
      mixed:attempt.mixed,
      preciseHits:attempt.hits,
      hammerClicks:attempt.clicks,
      pressed:attempt.pressed,
      polished:attempt.polished,
      gilded:attempt.gilded
    },
    grade:inkQuality(attempt.famous,attempt.clicks),
    finishedAt:new Date().toISOString()
  }
}

function showResult() {
  const record = makeResult()
  screen('result', `<div class="result-art" data-prop>${image(record.mold+'-gold','result-ink',record.name)}</div>
    <div class="result-details">${panel(`<h2>${record.name}</h2><strong class="grade">${record.grade}</strong>
      <p>松烟凝墨，金纹藏山。</p><dl><dt>原料</dt><dd>${record.rawMaterial}</dd><dt>工艺</dt><dd>制作完成</dd></dl>`,'result-panel')}
    <div class="result-actions">${button('收入墨谱','save')}${button('返回工坊','home','outline')}<p id="save-status" role="status"></p></div></div>`)
  activate('home',showCover)
  activate('save', () => {
    try {
      saveInk(record)
      byId('save').disabled = true
      byId('save').textContent = '已收入墨谱'
    } catch {
      byId('save-status').textContent = '暂时无法保存，请重试'
    }
  })
}

function showMap() {
  screen('map', `<section class="library">
    <figure><img src="${asset('photos','famous')}" alt="黄山迎客松"></figure>
    <ul><li><strong>迎客松</strong><p>玉屏楼旁，长枝向外伸展。</p></li>
      <li><strong>黑虎松</strong><p>北海至始信峰一带，树冠浓密。</p></li>
      <li><strong>探海松</strong><p>始信峰附近，枝条向山谷伸展。</p></li></ul>
    </section>`)
}

function showCollection() {
  screen('collection','<section class="library" id="ink-library"></section>')
  const library = byId('ink-library')
  const records = readInkCollection().filter(record => Object.hasOwn(molds,record.mold))
  if (!records.length) {
    library.insertAdjacentHTML('beforeend','<p>完成制墨并收入墨谱后，成品会出现在这里。</p>')
    return
  }
  const list = document.createElement('ul')
  library.append(list)
  const buttons = document.createElement('nav')
  const perPage = 2
  const pages = Math.ceil(records.length / perPage)
  let page = 0
  buttons.className = 'ink-library-pages'
  buttons.setAttribute('aria-label','墨谱分页')
  buttons.innerHTML = '<button type="button">上一页</button><span aria-live="polite"></span><button type="button">下一页</button>'
  const [prev, indicator, next] = buttons.children
  if (pages > 1) library.append(buttons)
  function renderPage() {
    const items = records.slice(page*perPage,(page+1)*perPage).map(record => {
      const item = document.createElement('li')
      item.innerHTML = image(record.mold+'-gold')
      const name = document.createElement('strong')
      name.textContent = record.name
      const meta = document.createElement('p')
      const date = new Date(record.finishedAt)
      meta.textContent = [record.grade, record.rawMaterial, '精准率 ' + Math.round(record.hammerAccuracy*100) + '%',
        date.toLocaleDateString('zh-CN')].join(' · ')
      item.append(name,meta)
      return item
    })
    list.replaceChildren(...items)
    prev.disabled = page === 0
    next.disabled = page === pages-1
    indicator.textContent = (page+1) + ' / ' + pages
  }
  on(prev,'click',() => { page--; renderPage() })
  on(next,'click',() => { page++; renderPage() })
  renderPage()
}

window.addEventListener('pagehide',()=>{
  if(current==='camera') lifetime?.abort()
  stopCamera()
})
window.addEventListener('pageshow',event=>{
  if(event.persisted && current==='camera') showCamera()
})
showCover()
