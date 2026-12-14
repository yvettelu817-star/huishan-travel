import { createLocationCheckIn } from './location-check-in.js?v=demo-check-in'
import { inkUnlocked, readStops, writeStop } from './journey-data.js'
import { createRouteVoice } from './route-voice.js?v=note-input'
import { bindTravelArt, listTravelArt } from './travel-art.js?v=share-three-ready'

const byId = id => document.getElementById(id)

const standalone = matchMedia('(display-mode: standalone)')
const appViewport = window.visualViewport
function fitHomeScreen() {
  const installed = standalone.matches || navigator.standalone === true
  document.body.classList.toggle('journey-installed', installed)
  const viewportHeight = appViewport?.height ?? innerHeight
  const screenGap = screen.height - viewportHeight
  const fullPortrait = installed && innerWidth < 600 && screen.height > screen.width
    && Math.abs(screen.width - innerWidth) <= 2 && (appViewport?.scale ?? 1) === 1
    && screenGap >= 0 && screenGap <= 85
  if (fullPortrait) document.body.style.setProperty('--journey-height', screen.height + 'px')
  else document.body.style.removeProperty('--journey-height')
}
standalone.addEventListener('change', fitHomeScreen)
window.addEventListener('resize', fitHomeScreen)
window.addEventListener('pageshow', fitHomeScreen)
appViewport?.addEventListener('resize', fitHomeScreen)
fitHomeScreen()

const routeCoverArt = byId('route-cover-art')
function useAlternateCover() {
  routeCoverArt.src = './assets/route-spring.webp?v=solid-sky'
}
if (routeCoverArt.complete && !routeCoverArt.naturalWidth) useAlternateCover()
else routeCoverArt.addEventListener('error', useAlternateCover, { once:true })

const labels = { route: '路线探索', art: 'AI 生图', ticket: '车票', profile: '我的' }
byId('device-clock').textContent = new Intl.DateTimeFormat('zh-CN', { hour: 'numeric', minute: '2-digit' }).format(new Date())
let stations = []
let attractions = []
let entries = readStops()
let detailStation
let coverScroll = 0
let profileScroll = 0
const stage = byId('journey-screen')
const routeMasthead = byId('route-masthead')
function syncRouteMasthead() {
  const offset = stage.scrollTop
  if (!routeMasthead.hidden && offset >= 16) routeMasthead.classList.add('is-scrolled')
  else if (routeMasthead.hidden || offset <= 2) routeMasthead.classList.remove('is-scrolled')
}
stage.addEventListener('scroll', syncRouteMasthead, { passive: true })
const gameIcons = {
  xixinan: 'game-icon-print.webp',
  maofeng: 'game-icon-tea.webp',
  'south-gate': 'game-icon-ink.webp',
  'east-gate': 'game-icon-pine.webp'
}
// Demonstration rides, independent of station check-ins.
const demoRides = [
  { start: 'huangshan-north', end: 'xixinan', art: 'xixinan', departure: '08:30', arrival: '09:12', carriage: 3, seat: '12A' },
  { start: 'xixinan', end: 'chengkan', art: 'huangshan-hot-spring', departure: '10:20', arrival: '10:48', carriage: 2, seat: '06C' },
  { start: 'chengkan', end: 'huangshan-north', art: 'greeting-pine', departure: '11:10', arrival: '11:56', carriage: 1, seat: '04A' }
]

function showTab(focus) {
  const requested = location.hash.slice(1)
  const showingArchive = requested === 'profile/archive'
  const current = showingArchive ? 'profile' : Object.hasOwn(labels, requested) ? requested : 'route'
  const wasShowingArchive = document.body.classList.contains('viewing-profile-archive')
  if (showingArchive && !wasShowingArchive && document.body.dataset.journeyTab === 'profile') profileScroll = stage.scrollTop
  document.body.classList.toggle('viewing-profile-archive', showingArchive)
  byId('profile-archive-header').hidden = !showingArchive
  byId('profile-archive-page').hidden = !showingArchive
  for (const id of Object.keys(labels)) {
    byId(id).hidden = current !== id || showingArchive
    const link = document.querySelector('.main-nav a[href="#' + id + '"]')
    if (current === id) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  document.body.dataset.journeyTab = current
  document.body.classList.remove('viewing-station')
  if (current === 'route') {
    detailStation = stations.find(station => requested === 'station/' + station.id)
    renderRouteDetail()
  }
  const header = byId('journey-header')
  const routeSummary = document.querySelector('.vertical-route-heading')
  const bind = byId('bind-eink')
  bind.hidden = current !== 'route'
  const showingCover = current === 'route' && !detailStation
  routeMasthead.hidden = !showingCover
  if (showingCover) {
    routeMasthead.prepend(header)
    header.append(routeSummary)
    byId('route-check').before(bind)
  } else {
    routeMasthead.append(routeSummary)
    header.append(bind)
    stage.before(header)
  }
  byId('page-title').textContent = labels[current]
  byId('journey-subtitle').textContent = current === 'profile' ? '把山水，收藏进自己的故事' : '跟着小布，慢游山水间'
  if (current === 'art') {
    travelArt.updateCaption()
    void travelArt.restore()
  }
  if (current === 'profile') {
    const request = renderProfileArchive()
    if (wasShowingArchive && !showingArchive) {
      void request.then(() => {
        if (location.hash === '#profile') stage.scrollTop = profileScroll
      })
    }
  }
  else clearProfileArchive()
  stage.scrollTop = current === 'route' && !detailStation ? coverScroll : 0
  syncRouteMasthead()
  if (focus) byId(showingArchive ? 'profile-archive-page-title' : detailStation && current === 'route' ? 'station-detail-title' : current + '-title').focus({ preventScroll: true })
}

const stationNote = createRouteVoice(() => attractions, (id, note) => {
  entries = writeStop(id, { note })
  renderRecords()
  announce(id === 'global-note' ? '全局留言已保存。' : '景点留言已保存。')
})

function announce(message) {
  const status = byId('route-status')
  status.textContent = message
  status.hidden = false
  clearTimeout(announce.timer)
  announce.timer = setTimeout(() => { status.hidden = true }, 3200)
}

function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}

function stationPostcard(id) {
  return './assets/station-postcards/' + id + '.webp?v=soft-watercolor'
}

function stationImage(station, img) {
  img.src = stationPostcard(station.id)
}

function gameUnlocked(station, game) {
  if (game.id === 'south-gate') return inkUnlocked(entries)
  if (game.id === 'east-gate') return Boolean(entries['greeting-pine']?.time)
  return Boolean(entries[station.id]?.time || stationAttractions(station).some(spot => entries[spot.id]?.time))
}

function stationGames(station) {
  const ids = ['south-gate', 'east-gate'].includes(station.id)
    ? ['south-gate', 'east-gate']
    : [station.id]
  return ids.map(id => stations.find(candidate => candidate.id === id)).filter(game => game?.game)
}

function stationAttractions(station) {
  // Keep the original ID for the original attraction, including existing saved records.
  const source = station.sharedAttractionsFrom
    ? stations.find(candidate => candidate.id === station.sharedAttractionsFrom)
    : station
  const additional = source?.additionalAttractions ?? []
  return station.attractionsOnly ? additional : [station, ...additional]
}

const locationCheckIn = createLocationCheckIn((attraction, source) => {
  entries = readStops()
  if (!entries[attraction.id]?.time) {
    entries = writeStop(attraction.id, { time: Date.now(), ...(source === 'demo' ? { checkInSource: 'demo' } : {}) })
  }
  renderRecords()
  announce(attraction.title + (source === 'demo' ? '演示打卡成功。' : '打卡成功。'))
}, { demo: true })

const gameActions = {
  xixinan: ['开始拓印', './workshop.html'],
  maofeng: ['开始采茶', './craft.html?game=tea'],
  'south-gate': ['开始制墨', './ink/index.html'],
  'east-gate': ['开始巡护', './pine-watch.html']
}

function attractionGameRow(station, game) {
  const id = game.id
  const unlocked = gameUnlocked(station, game)
  const row = element('div', '', 'route-game')
  const icon = element('img')
  icon.src = './assets/' + gameIcons[id]
  icon.alt = ''
  const detail = element('div')
  const completed = unlocked && Boolean(entries[id]?.completed)
  const status = completed ? '✓ 已完成' : unlocked ? '已解锁'
    : id === 'east-gate' ? '迎客松打卡后解锁'
    : id === 'south-gate' ? '光明顶打卡后解锁' : '本站任一景点打卡后解锁'
  detail.append(element('h4', game.game), element('p', status))
  row.append(icon, detail)
  if (unlocked) {
    const [label, href] = gameActions[id]
    const launch = element('a', (completed ? '再玩一次' : label) + ' ›', 'button primary')
    launch.href = id === 'south-gate' ? href + '?from=station' : href
    row.append(launch)
  }
  return row
}

const illustratedAttractions = new Set(['xihai-canyon', 'huangshan-hot-spring', 'greeting-pine', 'bright-summit', 'monkey-watching-sea'])
// Marker centers on the path painted into the spring scroll.
const mapPositions = [[355,428],[410,698],[240,922],[535,1215],[171,1460],[350,1693],[125,1904],[447,2282]]

function attractionIllustration(attraction) {
  if (!illustratedAttractions.has(attraction.id)) return null
  const image = element('img')
  stationImage(attraction, image)
  image.alt = ''
  return image
}

function spotImage(station, spot) {
  const image = attractionIllustration(spot)
  if (image) return image
  const cover = element('img')
  stationImage(station, cover)
  cover.alt = ''
  return cover
}

function openSheet(id, content) {
  const sheet = byId(id)
  byId(id === 'attraction-sheet' ? 'attraction-sheet-content' : 'station-preview-content').replaceChildren(...content)
  if (!sheet.open) sheet.showModal()
  return sheet
}

const stationPreviewSheet = byId('station-preview-sheet')
stationPreviewSheet.addEventListener('click', event => {
  if (event.target !== stationPreviewSheet) return
  const { left, right, top, bottom } = stationPreviewSheet.getBoundingClientRect()
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
    stationPreviewSheet.close()
  }
})

function previewStation(station) {
  coverScroll = stage.scrollTop
  const spots = stationAttractions(station)
  const games = stationGames(station)
  const image = element('img')
  stationImage(station, image)
  image.alt = ''
  const title = element('h2', station.name)
  title.id = 'station-preview-title'
  title.tabIndex = -1
  title.autofocus = true
  const summary = element('div', '', 'station-preview-summary')
  const explore = element('a', '探索这一站 ›', 'button primary')
  explore.href = '#station/' + station.id
  explore.addEventListener('click', () => stationPreviewSheet.close())
  summary.append(title, element('p', station.description, 'station-preview-copy'), element('p', spots.length + ' 个景点 · ' + games.length + ' 个小游戏', 'station-preview-meta'), explore)
  openSheet('station-preview-sheet', [image, summary])
}

function showAttraction(station, spot) {
  const title = element('h2', spot.title)
  title.id = 'attraction-sheet-title'
  openSheet('attraction-sheet', [spotImage(station, spot), title, element('p', spot.description)])
}

function renderRouteDetail() {
  byId('route-cover').hidden = Boolean(detailStation)
  const detail = byId('route-station-detail')
  detail.hidden = !detailStation
  document.body.classList.toggle('viewing-station', Boolean(detailStation) && document.body.dataset.journeyTab === 'route')
  if (!detailStation) return
  const station = detailStation
  const spots = stationAttractions(station)
  const done = spots.filter(spot => entries[spot.id]?.time).length
  const games = stationGames(station)
  const back = element('a', '‹ 路线探索', 'station-back')
  back.href = '#route'
  const title = element('h2', station.name)
  title.id = 'station-detail-title'
  title.tabIndex = -1
  const image = element('img', '', 'station-detail-cover')
  stationImage(station, image)
  image.alt = ''
  const content = [back, image, title]
  if (spots.length) {
    const progress = element('progress')
    progress.max = spots.length
    progress.value = done
    progress.setAttribute('aria-label', '探索进度')
    const grid = element('div', '', 'station-spots')
    for (const spot of spots) {
      const checked = Boolean(entries[spot.id]?.time)
      const card = element('article', '', 'station-spot')
      const preview = element('button', '', 'station-spot-preview')
      preview.type = 'button'
      preview.setAttribute('aria-haspopup', 'dialog')
      preview.append(spotImage(station, spot), element('strong', spot.title))
      preview.addEventListener('click', () => showAttraction(station, spot))

      const actions = element('div', '', 'station-spot-actions')
      const check = element('button', checked ? '✓ 已打卡' : '打卡', 'button primary')
      const note = element('button', '留言', 'button secondary')
      check.type = note.type = 'button'
      check.disabled = checked
      check.setAttribute('aria-label', spot.title + (checked ? '已打卡' : '打卡'))
      note.setAttribute('aria-label', spot.title + '留言')
      check.addEventListener('click', () => locationCheckIn.open(spot))
      note.addEventListener('click', () => stationNote.open(spot))
      actions.append(check, note)
      card.append(preview, actions)
      grid.append(card)
    }
    content.push(element('p', '探索进度 ' + done + ' / ' + spots.length), progress, element('h3', '发现这一站'), grid)
  } else content.push(element('p', station.description))
  if (games.length) {
    const grid = element('div', '', 'station-games')
    grid.append(...games.map(game => attractionGameRow(station, game)))
    content.push(element('h3', '这一站，玩点什么？'), grid)
  }
  detail.replaceChildren(...content)

}

function initializeRoute() {
  const nodes = byId('route-nodes')
  nodes.replaceChildren(...stations.map((station, index) => {
    const point = element('li')
    const [x, y] = mapPositions[index]
    point.style.setProperty('--point-x', x / 724 * 100 + '%')
    point.style.setProperty('--point-y', y / 2322 * 100 + '%')
    const button = element('button')
    button.setAttribute('aria-label', station.name)
    button.append(element('span', index === 0 ? station.name : station.name.replace(/站$/, ''), 'station-map-label'))
    button.type = 'button'
    button.dataset.station = station.id
    button.addEventListener('click', () => previewStation(station))
    const marker = element('span', '', 'station-marker')
    marker.setAttribute('aria-hidden', 'true')
    point.append(button, marker)
    return point
  }))
}

let archiveRequest = 0
let archivePictures = []
let pictureIndex = -1
const pictureDialog = byId('profile-archive-dialog')
const pictureTrack = byId('profile-picture-track')
const pictureControls = byId('profile-picture-controls')

function updatePicture(index) {
  const picture = archivePictures[index]
  if (!picture || index === pictureIndex) return
  pictureTrack.children[pictureIndex]?.removeAttribute('aria-current')
  pictureIndex = index
  pictureTrack.children[index]?.setAttribute('aria-current', 'true')
  byId('profile-picture-count').textContent = (index + 1) + ' / ' + archivePictures.length
  for (const [position, dot] of [...pictureControls.children].entries()) {
    if (position === index) dot.setAttribute('aria-current', 'true')
    else dot.removeAttribute('aria-current')
  }
}

function pictureStride() {
  const first = pictureTrack.firstElementChild
  return first ? first.getBoundingClientRect().width + parseFloat(getComputedStyle(pictureTrack).columnGap) : 0
}

function syncPictureCards() {
  const stride = pictureStride()
  if (!pictureDialog.open || !stride) return
  updatePicture(Math.round(pictureTrack.scrollLeft / stride))
}

function movePicture(index, animate = true) {
  if (!archivePictures[index]) return
  const smooth = animate && !matchMedia('(prefers-reduced-motion: reduce)').matches
  pictureTrack.scrollTo({ left: index * pictureStride(), behavior: smooth ? 'smooth' : 'instant' })
  if (!smooth) syncPictureCards()
}

function openPicture(index) {
  pictureTrack.replaceChildren(...archivePictures.map(({ url, name, date }, slideIndex) => {
    const card = element('div', '', 'profile-picture-card')
    const image = element('img')
    image.loading = Math.abs(slideIndex - index) <= 1 ? 'eager' : 'lazy'
    image.src = url
    image.alt = ''
    image.draggable = false
    card.append(image, element('strong', name), element('time', date))
    card.addEventListener('click', () => movePicture(slideIndex))
    return card
  }))
  pictureTrack.classList.toggle('single-picture', archivePictures.length === 1)
  pictureControls.replaceChildren(...archivePictures.map((_, index) => {
    const dot = element('button', '', 'profile-picture-dot')
    dot.type = 'button'
    dot.setAttribute('aria-label', '第 ' + (index + 1) + ' 张')
    dot.addEventListener('click', () => movePicture(index))
    return dot
  }))
  pictureControls.hidden = archivePictures.length < 2
  pictureDialog.showModal()
  movePicture(index, false)
}

pictureTrack.addEventListener('scroll', syncPictureCards, { passive: true })
window.addEventListener('resize', () => {
  if (pictureDialog.open) movePicture(pictureIndex, false)
})
pictureDialog.addEventListener('keydown', event => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  movePicture(pictureIndex + (event.key === 'ArrowLeft' ? -1 : 1))
})
pictureDialog.addEventListener('click', event => {
  if (!event.target.closest('.profile-picture-card, .profile-picture-dot')) pictureDialog.close()
})
pictureDialog.addEventListener('close', () => {
  if (pictureDialog.open) return
  pictureTrack.replaceChildren()
  pictureIndex = -1
})
const archiveDate = new Intl.DateTimeFormat('zh-CN', {
  year:'numeric', month:'long', day:'numeric', hour:'2-digit', minute:'2-digit'
})

function clearProfileArchive() {
  archiveRequest++
  byId('profile-archive-list').replaceChildren()
  byId('profile-archive-page-list').replaceChildren()
  if (pictureDialog.open) pictureDialog.close()
  pictureTrack.replaceChildren()
  pictureIndex = -1
  for (const { url } of archivePictures) URL.revokeObjectURL(url)
  archivePictures = []
}

async function renderProfileArchive() {
  clearProfileArchive()
  const request = archiveRequest
  const showingArchive = location.hash === '#profile/archive'
  const status = byId(showingArchive ? 'profile-archive-page-status' : 'profile-archive-status')
  const count = byId('profile-archive-count')
  const create = byId('profile-archive-create')
  count.hidden = true
  create.hidden = true
  status.textContent = '正在读取旅行印记…'
  try {
    const archive = await listTravelArt()
    if (request !== archiveRequest) return
    const titles = new Map(attractions.map(attraction => [attraction.id, attraction.title]))
    const cards = archive.map((entry, index) => {
      const card = element('li')
      const button = element('button', '', 'profile-archive-card')
      button.type = 'button'
      button.setAttribute('aria-haspopup', 'dialog')
      const picture = element('img')
      const url = URL.createObjectURL(entry.blob)
      picture.src = url
      picture.alt = ''
      picture.loading = 'lazy'
      const names = Array.isArray(entry.stops) ? entry.stops.map(stop => titles.get(stop?.id)).filter(Boolean) : []
      const name = names.join(' · ') || '黄山旅行长卷'
      const date = Number.isFinite(entry.createdAt) ? archiveDate.format(entry.createdAt) : ''
      archivePictures.push({ url, name, date })
      button.append(picture, element('strong', name), element('span', date))
      button.addEventListener('click', () => openPicture(index))
      card.append(button)
      return card
    })
    const list = byId(showingArchive ? 'profile-archive-page-list' : 'profile-archive-list')
    list.replaceChildren(...(showingArchive ? cards : cards.slice(0, 3)))
    byId('profile-scrolls').textContent = cards.length
    count.textContent = '全部 ' + cards.length + ' 张'
    count.hidden = !cards.length
    create.hidden = Boolean(cards.length)
    status.textContent = cards.length ? '' : '还没有旅行印记。生成的长卷会收藏在这里。'
  } catch {
    if (request !== archiveRequest) return
    clearProfileArchive()
    byId('profile-scrolls').textContent = '—'
    status.textContent = '暂时无法读取旅行印记。'
  }
}

function profileStopCard(attraction) {
  const item = element('li')
  const station = stations.find(candidate => !candidate.sharedAttractionsFrom && stationAttractions(candidate).includes(attraction))
  item.className = 'profile-stop-card'
  const image = spotImage(station, attraction)
  image.loading = 'lazy'
  item.append(image, element('strong', attraction.title))
  const date = new Date(entries[attraction.id].time)
  if (Number.isFinite(date.getTime())) {
    const time = element('time', archiveDate.format(date))
    time.dateTime = date.toISOString()
    item.append(time)
  }
  return item
}

function profileGameCard(game) {
  const item = element('li')
  const [action, href] = gameActions[game.id]
  const card = element('a', '', 'profile-game-card')
  card.href = game.id === 'south-gate' ? href + '?from=profile' : href
  const icon = element('img')
  icon.src = './assets/' + gameIcons[game.id]
  icon.alt = ''
  const title = element('div', '', 'profile-game-title')
  title.append(icon, element('strong', game.game))
  const footer = element('div', '', 'profile-game-footer')
  const completed = entries[game.id]?.completed
  footer.append(element('span', completed ? '可再次体验' : '已解锁'),
    element('strong', (game.id === 'east-gate' ? '去巡护' : action) + ' ›'))
  card.append(title, footer)
  item.append(card)
  return item
}

function renderRecords() {
  travelArt.updateCaption()
  const checked = attractions.filter(attraction => entries[attraction.id]?.time)
  const unlocked = stations.filter(station => gameActions[station.id] && gameUnlocked(station, station))
  byId('route-progress').textContent = '已打卡 ' + checked.length + ' / ' + attractions.length + ' 景点'
  renderRouteDetail()
  for (const button of document.querySelectorAll('#route-nodes button')) {
    const station = stations.find(candidate => candidate.id === button.dataset.station)
    const visited = stationAttractions(station).some(spot => entries[spot.id]?.time)
    button.parentElement.dataset.visited = String(visited)
    button.setAttribute('aria-label', station.name + (visited ? '，已打卡' : ''))
  }
  byId('profile-visits').textContent = checked.length
  byId('profile-unlocks').textContent = unlocked.length
  byId('profile-stops-count').textContent = '全部 ' + checked.length + ' 个'
  byId('profile-games-count').textContent = '全部 ' + unlocked.length + ' 个'
  byId('profile-stops-empty').hidden = checked.length > 0
  byId('profile-games-empty').hidden = unlocked.length > 0
  byId('profile-stops-list').replaceChildren(...checked.map(profileStopCard))
  byId('profile-games-list').replaceChildren(...unlocked.map(profileGameCard))
}

function setTicketExpanded(card, expanded) {
  card.classList.toggle('ticket-featured', expanded)
  card.setAttribute('aria-expanded', String(expanded))
}

function ticketRow(ride, start, end) {
  const item = element('li', '', 'ticket-row')
  const card = element('button', '', 'ticket-card')
  card.type = 'button'
  setTicketExpanded(card, false)

  const illustration = element('img', '', 'ticket-landscape')
  illustration.src = stationPostcard(ride.art)
  illustration.alt = ''
  const date = element('span', '01月26日（周一）', 'ticket-date')
  const seat = element('span', `${ride.carriage}车厢 · ${ride.seat}`, 'ticket-seat')
  const summary = element('span', '', 'ticket-summary')
  const route = element('strong', `${start.name} → ${end.name}`, 'ticket-route')
  const times = element('span', `${ride.departure}–${ride.arrival}`, 'ticket-times')
  summary.append(route, times, date.cloneNode(true), seat.cloneNode(true))

  const journey = element('span', '', 'ticket-journey')
  const stationTime = (station, time) => {
    const stop = element('span', '', 'ticket-stop')
    stop.append(element('strong', station.name), element('time', time))
    return stop
  }
  const arrow = element('span', '', 'ticket-arrow')
  arrow.setAttribute('aria-hidden', 'true')
  journey.append(stationTime(start, ride.departure), arrow, stationTime(end, ride.arrival))
  const calendar = element('span', '', 'ticket-calendar')
  calendar.setAttribute('aria-hidden', 'true')
  date.prepend(calendar)
  const barcode = element('span', '', 'ticket-barcode')
  barcode.setAttribute('aria-hidden', 'true')
  const footer = element('span', '', 'ticket-footer')
  footer.append(date, seat, barcode)

  card.append(illustration, summary, journey, footer)
  item.append(card)
  card.addEventListener('click', () => {
    const open = byId('ticket-list').querySelector('.ticket-featured')
    if (open) setTicketExpanded(open, false)
    if (open !== card) setTicketExpanded(card, true)
  })
  return item
}

function renderTickets() {
  const byStationId = new Map(stations.map(station => [station.id, station]))
  const rows = []
  for (const ride of demoRides) {
    const start = byStationId.get(ride.start)
    const end = byStationId.get(ride.end)
    if (start && end) rows.push(ticketRow(ride, start, end))
  }
  byId('ticket-list').replaceChildren(...rows)
}

byId('bind-eink').addEventListener('click', () => byId('eink-dialog').showModal())
window.addEventListener('hashchange', () => showTab(true))
window.addEventListener('pageshow', event => {
  if (!event.persisted) return
  entries = readStops()
  renderRecords()
})
byId('route-check').addEventListener('click', () => locationCheckIn.open(attractions))
byId('route-note').addEventListener('click', () => stationNote.open())
const travelArt = bindTravelArt(() => {
  const stops = readStops()
  return attractions.filter(station => stops[station.id]?.time)
    .map(station => ({ id: station.id, title: station.title, note: stops[station.id].note ?? '' }))
}, id => attractions.find(attraction => attraction.id === id)?.title, () => readStops()['global-note']?.note ?? '')

showTab(false)
try {
  const response = await fetch('./assets/stations/catalog.json')
  if (!response.ok) throw new Error('站点数据读取失败')
  stations = await response.json()
  attractions = stations.filter(station => !station.sharedAttractionsFrom).flatMap(stationAttractions)
  initializeRoute()
  showTab(false)
  const tag = new URL(location.href).searchParams.get('checkin')
  const taggedSpot = attractions.find(spot => spot.id === tag)
  if (taggedSpot) {
    const clean = new URL(location.href)
    clean.searchParams.delete('checkin')
    history.replaceState(history.state, '', clean)
    locationCheckIn.openTag(taggedSpot)
  }
  renderTickets()
  renderRecords()
  if (document.body.dataset.journeyTab === 'profile') void renderProfileArchive()
} catch {
  byId('route-status').hidden = false
  byId('route-status').textContent = '站点加载失败，请刷新页面重试。'
}
