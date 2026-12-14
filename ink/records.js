import { readStops, writeStop } from '../journey-data.js'

const key = 'huishan-ink-collection-v1'

export function readInkCollection() {
  try {
    const records = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(records) ? records.filter(record => record && typeof record.id === 'string') : []
  } catch {
    return []
  }
}

export function saveInk(record) {
  const saved = readInkCollection()
  if (!saved.some(item => item.id === record.id)) {
    saved.unshift(record)
    localStorage.setItem(key, JSON.stringify(saved))
  }
  const previous = readStops()['south-gate']
  const legacyCount = Math.max(0, (previous?.craftCount ?? 0) - (previous?.inkCraftCount ?? 0))
  writeStop('south-gate', { completed:true, craftCount:legacyCount + saved.length, inkCraftCount:saved.length })
}

export function inkQuality(famous, attempts) {
  const accuracy = 10 / attempts
  if (famous && accuracy >= .8) return '上品'
  if ((famous && accuracy >= .45) || accuracy >= .7) return '佳品'
  return '良品'
}
