import { fitGameStage } from './fit-game-stage.js?v=fixed-stage'
import { extractPattern, identify, signature } from './match.js'
import { readStops, writeStop } from './journey-data.js'

const byId = id => document.getElementById(id)
const phases = ['collect', 'carve', 'print', 'result']
const screens = ['collect', 'camera-page', 'extract', 'carve', 'print', 'result']
const indicators = [...document.querySelectorAll('.steps li')]
const board = byId('board')
const ctx = board.getContext('2d')
const artwork = byId('artwork')
const paper = document.querySelector('.paper')
const screen = byId('app-screen')
fitGameStage(screen, () => byId(screen.dataset.phase))
let cards = []
let referenceTask
let chosen
let engraving = []
let cut = 0
let pointer = null
let previous = null
let pressed = false
let photoRequest = 0
let cameraRequest = 0
let cameraStream
let photoUrl
let photoPattern
let selectedCard
let carveOrigin = 'collect'
let pressAnimation
const cameraFeed = byId('camera-feed')
const tool = byId('carve-tool')

function show(phase) {
  for (const id of screens) byId(id).hidden = id !== phase
  const progressPhase = ['camera-page', 'extract'].includes(phase) ? 'collect' : phase
  phases.forEach((id, index) => {
    if (id === progressPhase) indicators[index].setAttribute('aria-current', 'step')
    else indicators[index].removeAttribute('aria-current')
  })
  if (phase !== 'camera-page') stopCamera()
  if (phase === 'collect') {
    photoRequest++
    if (photoUrl) URL.revokeObjectURL(photoUrl)
    photoUrl = undefined
  }
  const section = byId(phase)
  section.querySelector('h2').focus({ preventScroll: true })
  screen.dataset.phase = phase
  screen.scrollTop = 0
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = url
  })
}

function paintPreview(canvas, card) {
  const context = canvas.getContext('2d')
  context.clearRect(0, 0, 640, 640)
  context.strokeStyle = '#302a22'
  context.lineWidth = 12
  context.lineCap = 'round'
  context.lineJoin = 'round'
  drawPaths(context, card.paths)
}

function chooseSample(card) {
  selectedCard = card
  paintPreview(byId('sample-preview'), card)
  byId('sample-title').textContent = card.title
  byId('use-sample').disabled = false
  cards.forEach(entry => entry.button.setAttribute('aria-pressed', String(entry === card)))
}

function buildSamples() {
  for (const card of cards) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'sample'
    const thumbnail = document.createElement('canvas')
    thumbnail.width = thumbnail.height = 640
    thumbnail.setAttribute('aria-hidden', 'true')
    paintPreview(thumbnail, card)
    card.preview = thumbnail.toDataURL()
    card.button = button
    button.append(thumbnail, document.createTextNode(card.title))
    button.addEventListener('click', () => chooseSample(card))
    byId('samples').append(button)
  }
  if (cards.length) chooseSample(cards[0])
}

function stopCamera() {
  cameraRequest++
  cameraStream?.getTracks().forEach(track => track.stop())
  cameraStream = undefined
  cameraFeed.srcObject = null
  cameraFeed.hidden = true
}

async function openCamera() {
  const request = ++cameraRequest
  photoRequest++
  byId('photo-status').textContent = ''
  show('camera-page')
  if (!navigator.mediaDevices?.getUserMedia) return
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
    if (request !== cameraRequest || screen.dataset.phase !== 'camera-page') {
      stream.getTracks().forEach(track => track.stop())
      return
    }
    cameraStream = stream
    cameraFeed.srcObject = stream
    cameraFeed.hidden = false
  } catch {
    if (request === cameraRequest) byId('photo-status').textContent = '可点击拍照，或从相册选取照片。'
  }
}

async function handleFile(file) {
  if (!file || screen.dataset.phase !== 'camera-page') return
  const request = ++photoRequest
  const status = byId('photo-status')
  status.textContent = '正在提取纹样…'
  const url = URL.createObjectURL(file)
  try {
    const image = await loadImage(url)
    if (request !== photoRequest) return
    const mask = signature(image)
    const paths = extractPattern(mask)
    if (!paths) {
      status.textContent = '未提取到清晰纹样。请靠近图案，避开阴影后重拍。'
      return
    }
    referenceTask ??= Promise.all(cards.map(async card => ({
      id: card.id, mask: signature(await loadImage(card.preview))
    }))).catch(() => [])
    const id = identify(mask, await referenceTask)
    if (request !== photoRequest) return
    photoPattern = cards.find(card => card.id === id) ?? { title: '我的图卡纹样', paths }
    if (photoUrl) URL.revokeObjectURL(photoUrl)
    photoUrl = url
    byId('photo-original').src = url
    paintPreview(byId('photo-line-small'), photoPattern)
    paintPreview(byId('photo-line'), photoPattern)
    show('extract')
  } catch {
    if (request === photoRequest) status.textContent = '图片无法读取，请重拍或从相册选择 JPG、PNG 图片。'
  } finally {
    if (photoUrl !== url) URL.revokeObjectURL(url)
  }
}

function handlePhoto(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  void handleFile(file)
}

function drawPaths(context, paths) {
  for (const path of paths) {
    context.beginPath()
    context.moveTo(...path[0])
    for (const point of path.slice(1)) context.lineTo(...point)
    context.stroke()
  }
}

function samplePaths(paths) {
  const segments = []
  for (const path of paths) {
    for (let index = 1; index < path.length; index++) {
      const [x, y] = path[index - 1]
      const [xx, yy] = path[index]
      const steps = Math.max(1, Math.ceil(Math.hypot(xx - x, yy - y) / 5))
      const at = t => [x + (xx - x) * t, y + (yy - y) * t]
      for (let step = 0; step < steps; step++) {
        segments.push({ path: [at(step / steps), at((step + 1) / steps)], center: at((step + .5) / steps), cut: false })
      }
    }
  }
  return segments
}

function paintBoard() {
  const wood = ctx.createLinearGradient(0, 0, 640, 640)
  wood.addColorStop(0, '#e7b67e')
  wood.addColorStop(1, '#bb7f4e')
  ctx.fillStyle = wood
  ctx.fillRect(0, 0, 640, 640)
  for (let y = 7; y < 640; y += 7) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.bezierCurveTo(180, y + 8 * Math.sin(y), 400, y - 9, 640, y + 8 * Math.cos(y))
    ctx.lineWidth = 1
    ctx.strokeStyle = y % 3 ? '#40261839' : '#ffe0a928'
    ctx.stroke()
  }
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#ffe9c4'
  drawPaths(ctx, chosen.paths)
}

function selectPattern(card) {
  carveOrigin = screen.dataset.phase
  photoRequest++
  chosen = card
  byId('photo-status').textContent = ''
  byId('carve-copy').textContent = card.title + '。沿浅色纹样滑动，刻刀会跟随指尖移动。'
  resetCarving()
  show('carve')
}

function resetCarving() {
  engraving = samplePaths(chosen.paths)
  cut = 0
  pointer = previous = null
  paintBoard()
  updateMeter()
}

function updateMeter() {
  const percent = Math.round(100 * cut / (engraving.length || 1))
  byId('coverage').textContent = percent + '%'
  byId('progress').value = percent
  byId('print-next').disabled = !cut
}

function carveAt(x, y, marked) {
  for (const segment of engraving) {
    const [cx, cy] = segment.center
    if (segment.cut || (cx - x) ** 2 + (cy - y) ** 2 > 15 ** 2) continue
    segment.cut = true
    cut++
    marked.push(segment.path)
  }
}

function drag(event) {
  const rect = board.getBoundingClientRect()
  const x = (event.clientX - rect.left) * board.width / rect.width
  const y = (event.clientY - rect.top) * board.height / rect.height
  tool.style.left = Math.min(100, Math.max(0, x / board.width * 100)) + '%'
  tool.style.top = Math.min(100, Math.max(0, y / board.height * 100)) + '%'
  tool.hidden = false
  const marked = []
  if (previous) {
    const distance = Math.hypot(x - previous.x, y - previous.y)
    if (distance < 2) return
    const steps = Math.ceil(distance / 5)
    for (let step = 1; step <= steps; step++) {
      carveAt(previous.x + (x - previous.x) * step / steps, previous.y + (y - previous.y) * step / steps, marked)
    }
  } else carveAt(x, y, marked)
  paintCuts(ctx, marked, '#38271c')
  previous = { x, y }
  updateMeter()
}

function paintCuts(context, paths, color) {
  context.strokeStyle = color
  context.lineWidth = 5
  context.lineCap = 'round'
  context.lineJoin = 'round'
  drawPaths(context, paths)
}

const paperTypes = {
  xuan: { label: '宣纸', tone: '#fbf7e8', fiber: 'rgba(94,75,47,.23)', count: 2150, length: 8 },
  bamboo: { label: '竹纸', tone: '#f4e5c4', fiber: 'rgba(114,80,39,.24)', count: 850, length: 19 },
  mulberry: { label: '楮皮纸', tone: '#f6ebdb', fiber: 'rgba(102,67,44,.36)', count: 670, length: 49 }
}
const paperChoice = () => document.querySelector('input[name="paper"]:checked').value
const textures = new Map()
function textureFor(type) {
  if (textures.has(type)) return textures.get(type)
  const material = paperTypes[type]
  const tile = document.createElement('canvas')
  tile.width = tile.height = 320
  const surface = tile.getContext('2d')
  surface.fillStyle = material.tone
  surface.fillRect(0, 0, tile.width, tile.height)
  let seed = 91
  const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32)
  if (type === 'bamboo') {
    for (let y = 0; y < tile.height; y += 8) {
      surface.fillStyle = y % 16 ? '#aa7c451c' : '#aa7c4538'
      surface.fillRect(0, y, tile.width, 1)
    }
    surface.fillStyle = '#b68a6127'
    for (let x = 0; x < tile.width; x += 64) surface.fillRect(x, 0, 2, tile.height)
  }
  surface.strokeStyle = material.fiber
  surface.lineWidth = type === 'mulberry' ? 1.15 : .65
  for (let i = 0; i < material.count; i++) {
    const x = random() * tile.width
    const y = random() * tile.height
    const angle = type === 'bamboo' ? (random() - .5) * .28 : random() * 2 * Math.PI
    const size = 1 + random() * material.length
    const dx = Math.cos(angle) * size
    const dy = Math.sin(angle) * size
    surface.beginPath()
    surface.moveTo(x, y)
    surface.quadraticCurveTo(x + dx / 2, y + dy / 2 + (type === 'mulberry' ? 5 : 0), x + dx, y + dy)
    surface.stroke()
  }
  textures.set(type, tile)
  return tile
}
function showPaper() {
  const type = paperChoice()
  paper.style.backgroundImage = `url(${textureFor(type).toDataURL()})`
  byId('paper-name').textContent = paperTypes[type].label
}

function startPrinting() {
  clearTimeout(pressAnimation)
  pressed = false
  byId('print').classList.remove('brush-active')
  byId('press').disabled = false
  paper.classList.remove('pressed')
  showPaper()
  byId('paper-types').disabled = false
  byId('inks').disabled = false
  byId('press-copy').textContent = '选好墨色和纸张，再把纸压在木版上。'
  byId('press').textContent = '按压纸张'
  show('print')
}

function finish() {
  const percent = Math.round(100 * cut / (engraving.length || 1))
  const inkChoice = document.querySelector('input[name="ink"]:checked')
  const ink = inkChoice.value
  byId('result-material').textContent = inkChoice.closest('label').querySelector('strong').textContent + ' · ' + paperTypes[paperChoice()].label
  const print = artwork.getContext('2d')
  print.fillStyle = print.createPattern(textureFor(paperChoice()), 'repeat')
  print.fillRect(0, 0, artwork.width, artwork.height)
  print.fillStyle = ink
  print.save()
  print.translate(80, 66)
  print.scale(1.25, 1.25)
  paintCuts(print, engraving.filter(segment => segment.cut).map(segment => segment.path), ink)
  print.restore()
  print.font = '700 46px sans-serif'
  print.fillText(chosen.title, 72, 964)
  print.font = '25px sans-serif'
  print.fillText('黄山 T1 · 西溪南', 74, 1010)
  print.fillStyle = '#a53e32'
  print.fillRect(797, 904, 90, 90)
  print.fillStyle = '#fff6d9'
  print.font = '700 30px sans-serif'
  print.fillText('徽州', 812, 962)
  byId('result-copy').textContent = chosen.title + ' · 完成度 ' + percent + '%'
  const save = byId('save')
  save.download = chosen.title + '-徽派版画.png'
  save.href = artwork.toDataURL('image/png')
  try {
    if (readStops().xixinan?.time) writeStop('xixinan', { completed: true })
  } catch {
    byId('result-copy').textContent += ' · 本次完成状态未保存'
  }
  show('result')
}

board.addEventListener('pointerdown', event => {
  if (pointer !== null || event.button !== 0) return
  pointer = event.pointerId
  board.setPointerCapture(pointer)
  previous = null
  drag(event)
})
board.addEventListener('pointermove', event => {
  if (event.pointerId === pointer) drag(event)
})
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  board.addEventListener(type, event => {
    if (event.pointerId !== pointer) return
    pointer = previous = null
    tool.hidden = true
  })
}
byId('clear').addEventListener('click', resetCarving)
for (const button of document.querySelectorAll('[data-back]')) {
  button.addEventListener('click', () => show(screen.dataset.phase === 'print' ? 'carve' : carveOrigin))
}
byId('open-camera').addEventListener('click', openCamera)
byId('retake').addEventListener('click', openCamera)
byId('camera-back').addEventListener('click', () => show('collect'))
byId('use-sample').addEventListener('click', () => selectPattern(selectedCard))
byId('use-photo').addEventListener('click', () => selectPattern(photoPattern))
byId('shutter').addEventListener('click', () => {
  if (!cameraFeed.videoWidth) {
    byId('camera').click()
    return
  }
  const frame = document.createElement('canvas')
  const side = Math.min(cameraFeed.videoWidth, cameraFeed.videoHeight)
  frame.width = frame.height = Math.min(side, 1024)
  frame.getContext('2d').drawImage(cameraFeed, (cameraFeed.videoWidth - side) / 2,
    (cameraFeed.videoHeight - side) / 2, side, side, 0, 0, frame.width, frame.height)
  frame.toBlob(blob => { if (blob) void handleFile(blob) }, 'image/jpeg', .9)
})
window.addEventListener('pagehide', stopCamera)
byId('print-next').addEventListener('click', startPrinting)
byId('paper-types').addEventListener('change', showPaper)
byId('press').addEventListener('click', () => {
  if (pressed) {
    finish()
    return
  }
  pressed = true
  byId('print').classList.add('brush-active')
  byId('inks').disabled = true
  byId('paper-types').disabled = true
  const press = byId('press')
  press.disabled = true
  press.textContent = '正在刷印…'
  byId('press-copy').textContent = '沿纸面均匀刷印，让纹样转印到纸上。'
  pressAnimation = setTimeout(() => {
    if (screen.dataset.phase !== 'print') return
    byId('print').classList.remove('brush-active')
    paper.classList.add('pressed')
    byId('press-copy').textContent = '刷印完成，可以揭纸了。'
    press.textContent = '揭纸看成品'
    press.disabled = false
  }, 950)
})
byId('restart').addEventListener('click', () => show('collect'))

try {
  const response = await fetch('./assets/patterns.json')
  if (!response.ok) throw new Error('Patterns unavailable')
  cards = await response.json()
  buildSamples()
  for (const id of ['camera', 'gallery']) byId(id).addEventListener('change', handlePhoto)
} catch {
  byId('photo-status').textContent = '图卡加载失败，请刷新页面重试。'
}
