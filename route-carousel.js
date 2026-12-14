// Coordinates are the centers of the printed route markers in a 1600 × 533 reference.
const markers = {
  'huangshan-north': [137, 274],
  xixinan: [331, 387],
  qiankou: [500, 301],
  chengkan: [690, 387],
  maofeng: [889, 283],
  'south-gate': [1079, 349],
  'lovers-valley': [1280, 387],
  'east-gate': [1493, 274]
}

export function routePosition(stationId) {
  const [x, y] = markers[stationId]
  return [x / 1600 * 100, y / 533 * 100]
}

export function createRouteCarousel(viewport, list, { getIndex, select }) {
  const nodes = [...list.children]
  let settleTimer
  let drag
  let suppressClick = false
  let programmaticScroll = false
  const stationX = node => node.offsetLeft

  const maxScroll = () => Math.max(0, viewport.scrollWidth - viewport.clientWidth)

  function nearest() {
    const max = maxScroll()
    if (!max) return getIndex()
    if (viewport.scrollLeft <= 1) return 0
    if (viewport.scrollLeft >= max - 1) return nodes.length - 1
    const midpoint = viewport.scrollLeft + viewport.clientWidth / 2
    return nodes.reduce((best, node, index) =>
      Math.abs(stationX(node) - midpoint) < Math.abs(stationX(nodes[best]) - midpoint)
        ? index : best, 0)
  }

  function center(index, immediate = false) {
    if (!viewport.clientWidth || !nodes[index]) return
    clearTimeout(settleTimer)
    programmaticScroll = true
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const left = Math.max(0, Math.min(maxScroll(), stationX(nodes[index]) - viewport.clientWidth / 2))
    viewport.scrollTo({ left, behavior: immediate || reduceMotion ? 'auto' : 'smooth' })
  }

  function resumeManualScroll() {
    clearTimeout(settleTimer)
    programmaticScroll = false
  }

  viewport.addEventListener('scroll', () => {
    clearTimeout(settleTimer)
    if (programmaticScroll || drag?.active || !viewport.clientWidth) return
    settleTimer = setTimeout(() => {
      if (!drag?.active && viewport.clientWidth) select(nearest())
    }, 130)
  }, { passive: true })

  viewport.addEventListener('wheel', resumeManualScroll, { passive: true })
  viewport.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return
    resumeManualScroll()
    suppressClick = false
    if (event.pointerType !== 'mouse') return
    drag = { id: event.pointerId, start: event.clientX, left: viewport.scrollLeft, active: false }
  })

  viewport.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return
    const delta = event.clientX - drag.start
    if (!drag.active) {
      if (Math.abs(delta) < 5) return
      clearTimeout(settleTimer)
      drag.active = true
      suppressClick = true
      viewport.classList.add('is-dragging')
      viewport.setPointerCapture(event.pointerId)
    }
    viewport.scrollLeft = drag.left - delta
  })

  function finishDrag(event) {
    if (drag?.id !== event.pointerId) return
    const active = drag.active
    drag = undefined
    if (!active || !viewport.clientWidth) return
    const index = nearest()
    viewport.classList.remove('is-dragging')
    select(index)
    center(index)
  }

  window.addEventListener('pointerup', finishDrag)
  window.addEventListener('pointercancel', finishDrag)
  viewport.addEventListener('lostpointercapture', finishDrag)
  viewport.addEventListener('click', event => {
    if (!suppressClick || event.detail === 0) return
    event.preventDefault()
    event.stopPropagation()
    suppressClick = false
  }, true)

  const positionSelected = () => center(getIndex(), true)
  const observer = new ResizeObserver(positionSelected)
  observer.observe(viewport)
  positionSelected()
  return { center }
}
