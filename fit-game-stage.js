export function fitGameStage(view, activeStage) {
  let frame = 0
  let previous

  function fit() {
    frame = 0
    const stage = activeStage()
    if (previous && previous !== stage) {
      for (const name of ['zoom','width','margin-inline']) previous.style.removeProperty(name)
    }
    previous = stage
    view.classList.toggle('game-stage-fixed', Boolean(stage))
    if (!stage || !view.clientHeight) return

    const style = getComputedStyle(view)
    const bounds = view.getBoundingClientRect()
    const bottom = bounds.top + view.clientHeight - parseFloat(style.paddingBottom)
    stage.style.removeProperty('zoom')
    stage.style.removeProperty('width')
    stage.style.removeProperty('margin-inline')
    const natural = stage.getBoundingClientRect()
    if (natural.bottom > bottom && bottom > natural.top) {
      stage.style.width = natural.width + 'px'
      stage.style.marginInline = 'auto'
      // Fix the pre-zoom width so wrapping and container-relative illustrations stay stable.
      let scale = (bottom - natural.top) / natural.height
      for (let pass = 0; pass < 3; pass++) {
        stage.style.zoom = Math.floor(scale * 1000) / 1000
        const current = stage.getBoundingClientRect()
        if (current.bottom <= bottom + 1) break
        scale *= (bottom - current.top) / current.height
      }
    }
    view.scrollTop = 0
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(fit)
  }

  new ResizeObserver(schedule).observe(view)
  new MutationObserver(records => {
    if (records.length) schedule()
  }).observe(view, { subtree:true, childList:true, attributes:true, attributeFilter:['hidden','data-phase','data-page'] })
  view.addEventListener('load', schedule, true)
  document.fonts?.ready.then(schedule)
  schedule()
}
