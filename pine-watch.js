import { fitGameStage } from './fit-game-stage.js?v=fixed-stage'
import { readStops, writeStop } from './journey-data.js'

const byId = id => document.getElementById('pine-' + id)
const main = byId('main')
fitGameStage(main, () => byId(main.dataset.page || 'intro'))
const input = byId('file')
const preview = byId('preview')
const start = byId('start')
const status = byId('status')
const choices = [...byId('choices').querySelectorAll('button')]
const outcomes = ['无异常', '需关注，下一班复查。', '模拟上报，交班时说明。']

const [branch, needles, bark] = [
  {
    name: '枝条',
    art: ['branch', 'branch-droop', 'branch-break'],
    instruction: '看看枝条的形态，留意分叉处有没有变化。',
    observations: ['分叉处完整，与上一班一致。', '小枝比上一班略向下垂，分叉处仍然完整。', '一根小枝出现新的浅色断口。']
  },
  {
    name: '松针',
    art: ['needles', 'needles-amber'],
    instruction: '看看松针的颜色，留意哪一簇和上一班不同。',
    observations: ['松针颜色均匀，与上一班一致。', '右侧针尖偏黄，邻近松针保持绿色。', '']
  },
  {
    name: '树皮',
    art: ['bark', 'bark-seam'],
    instruction: '看看树皮的纹理，留意原有浅纹有没有延长。',
    observations: ['浅纹位置和长度与上一班一致。', '浅纹较上一班延长，周围没有剥落。', '']
  }
]

const checks = [needles, branch, bark]

let photoUrl
let index = 0
let cases = []
let recorded = []
let comparing = false

function clearPhoto() {
  if (photoUrl) URL.revokeObjectURL(photoUrl)
  photoUrl = undefined
  byId('diary-photo').removeAttribute('src')
  byId('diary-frame').hidden = true
  preview.removeAttribute('src')
  preview.hidden = true
  start.disabled = true
}

function showPinePage(page, focus) {
  for (const id of ['intro', 'route', 'setup', 'inspect', 'report']) byId(id).hidden = id !== page
  byId('inspect-header').hidden = page !== 'inspect'
  byId('report-header').hidden = page !== 'report'
  byId('report-actions').hidden = page !== 'report'
  byId('main').dataset.page = page
  byId('main').scrollTop = 0
  if (focus) byId(focus).focus()
}

byId('route-link').addEventListener('click', () => showPinePage('route', 'route-title'))
byId('photo-link').addEventListener('click', () => showPinePage('setup', 'setup-title'))
byId('back').addEventListener('click', event => {
  if (!byId('setup').hidden) {
    event.preventDefault()
    showPinePage('route', 'route-title')
  } else if (!byId('route').hidden) {
    event.preventDefault()
    showPinePage('intro', 'route-link')
  }
})


const library = byId('library')
for (const shortcut of document.querySelectorAll('[data-pine-tool]')) {
  shortcut.addEventListener('click', () => {
    let diary
    try {
      diary = JSON.parse(localStorage.getItem('huishan-pine-diary') ?? 'null')
    } catch {
      // The library can still show its empty state.
    }
    const completed = Boolean(readStops()['east-gate']?.completed)
    const tool = shortcut.dataset.pineTool
    const entries = {
      diary: Array.isArray(diary?.recorded)
        ? [diary.date, ...diary.recorded, diary.outcome]
        : ['完成一次巡护后，这里会显示最近一篇日记。'],
      collection: completed ? ['松针', '枝条', '树皮'] : ['完成第一次巡护，收集松针、枝条和树皮。'],
      achievement: [completed ? '已达成 · 初次巡护' : '初次巡护 · 等待完成']
    }
    byId('library-title').textContent = shortcut.textContent.trim()
    byId('library-items').replaceChildren(...entries[tool].map(value => {
      const row = document.createElement('li')
      row.textContent = value
      return row
    }))
    library.showModal()
  })
}

byId('select').addEventListener('click', () => input.click())
input.addEventListener('change', () => {
  const file = input.files[0]
  if (!file) return
  input.value = ''
  clearPhoto()
  status.textContent = '正在读取照片…'
  const url = URL.createObjectURL(file)
  photoUrl = url
  const image = new Image()
  image.src = url
  void image.decode().then(() => {
    if (photoUrl !== url) return
    preview.src = url
    preview.hidden = false
    start.disabled = false
    byId('select').textContent = '更换照片'
    status.textContent = ''
  }).catch(() => {
    if (photoUrl !== url) return
    clearPhoto()
    byId('select').textContent = '选择照片'
    status.textContent = '无法打开这张图片，请换一张 JPG、PNG 或 WebP 照片。'
  })
})

start.addEventListener('click', () => {
  if (start.disabled || !photoUrl) return
  beginRound()
})

window.addEventListener('pagehide', event => {
  if (!event.persisted) clearPhoto()
})

function drawDetail(variant) {
  const { art } = checks[index]
  return `<img class="pine-specimen" src="./assets/patrol/${art[variant]}.webp" alt="">`
}

function showDetail() {
  const part = checks[index]
  byId('track').innerHTML = Array.from({ length: 4 }, (_, i) => i <= index ? '<i class="is-current"></i>' : '<i></i>').join('')
  byId('progress').textContent = (index + 1) + ' / 4'
  byId('part').textContent = '检查' + part.name
  byId('instruction').textContent = part.instruction
  byId('feedback').textContent = ''
  byId('next').hidden = true
  byId('next').textContent = index === checks.length - 1 ? '写入日记' : '下一处'
  for (const choice of choices) {
    choice.disabled = false
    choice.setAttribute('aria-pressed', 'false')
  }
  comparing = false
  updateComparison()
  byId('main').scrollTop = 0
  byId('part').focus({ preventScroll: true })
}

function updateComparison() {
  const button = byId('compare')
  button.setAttribute('aria-pressed', String(comparing))
  byId('compare-label').textContent = comparing ? '返回本次巡护' : '对照上一班'
  const lens = comparing ? '' : '<span class="pine-lens">' + drawDetail(cases[index]) + '</span>'
  const current = '<figure><figcaption>本次 · 模拟巡护</figcaption>' + drawDetail(cases[index]) + lens + '</figure>'
  const previous = comparing ? '<figure><figcaption>上一班</figcaption>' + drawDetail(0) + '</figure>' : ''
  byId('scene').classList.toggle('is-comparing', comparing)
  byId('scene').innerHTML = current + previous
}

const possibleRounds = checks.reduce((rounds, check) =>
  rounds.flatMap(round => check.art.map((_, variant) => [...round, variant])), [[]])
const previousRoundKey = 'huishan-pine-last-round'

function beginRound() {
  index = 0
  recorded = []
  let previous = cases.join(',')
  if (!previous) {
    try {
      previous = localStorage.getItem(previousRoundKey) ?? ''
    } catch {
      // Consecutive rounds are still tracked while the game stays open.
    }
  }
  const eligible = possibleRounds.filter(round => round.join(',') !== previous)
  cases = eligible[Math.floor(Math.random() * eligible.length)]
  try {
    localStorage.setItem(previousRoundKey, cases.join(','))
  } catch {
    // Continue with the round already selected in memory.
  }
  showPinePage('inspect')
  showDetail()
}

byId('compare').addEventListener('click', () => {
  comparing = !comparing
  updateComparison()
})
for (const choice of choices) {
  choice.addEventListener('click', () => {
    const correct = cases[index] === Number(choice.dataset.answer)
    const clue = checks[index].observations[cases[index]]
    byId('feedback').textContent = correct ? '已记录。' : '再看看细节，也可以对照上一班。'
    if (!correct) return
    for (const option of choices) option.disabled = true
    choice.setAttribute('aria-pressed', 'true')
    recorded.push(checks[index].name + '｜' + clue)
    byId('next').hidden = false
    byId('next').focus({ preventScroll: true })
    byId('next').scrollIntoView({ block: 'nearest' })
  })
}
byId('next').addEventListener('click', () => {
  if (recorded.length !== index + 1) return
  if (++index < checks.length) {
    showDetail()
    return
  }
  const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long', timeZone: 'Asia/Shanghai' }).format(new Date())
  const severity = Math.max(...cases)
  const outcome = outcomes[severity]
  const health = byId('health')
  health.dataset.severity = String(severity)
  health.setAttribute('aria-label', '松树状态：' + ['正常', '需关注', '上报'][severity])
  byId('date').textContent = date + ' · 玉屏楼'
  byId('outcome').textContent = outcome
  if (photoUrl) {
    byId('diary-photo').src = photoUrl
    byId('diary-frame').hidden = false
  }
  byId('records').replaceChildren(...recorded.map(text => {
    const item = document.createElement('li')
    item.textContent = text
    return item
  }))
  try {
    writeStop('east-gate', { completed: true })
    localStorage.setItem('huishan-pine-diary', JSON.stringify({ date, recorded, outcome }))
    byId('save-status').textContent = ''
  } catch {
    byId('save-status').textContent = '日记已生成，当前浏览器未能保存记录。'
  }
  showPinePage('report', 'report-title')
})

byId('again').addEventListener('click', beginRound)

if (!readStops()['greeting-pine']?.time) {
  byId('photo-link').disabled = true
  const message = document.createElement('p')
  message.className = 'game-route-lock'
  byId('map-actions').after(message)
  byId('upload').hidden = true
  message.textContent = '请先在路线页完成迎客松打卡。'
}
