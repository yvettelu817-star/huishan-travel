const key = 'huishan-journey-v1'

export function readStops() {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved
  } catch {
    // Discard unreadable local records.
  }
  return {}
}

export function inkUnlocked(stops = readStops()) {
  return Boolean(stops['bright-summit']?.time)
}

export function writeStop(id, updates) {
  const stops = readStops()
  stops[id] = { ...stops[id], ...updates }
  localStorage.setItem(key, JSON.stringify(stops))
  return stops
}

export function resetVisitsOnReload() {
  if (performance.getEntriesByType('navigation')[0]?.type !== 'reload') return
  try {
    const completed = Object.entries(readStops())
      .filter(([, entry]) => entry?.completed)
      .map(([id, entry]) => [id, { completed: true, ...(entry.craftCount ? { craftCount: entry.craftCount } : {}) }])
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(completed)))
  } catch {
    // The browser may disable local storage.
  }
}
