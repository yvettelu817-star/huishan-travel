const endpoint = './api/travel-scroll'
const maxStops = 5

function openArchive() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('huishan-travel-art', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('versions', { autoIncrement: true })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('图像历史正在使用。'))
  })
}

async function useArchive(mode, operate) {
  const db = await openArchive()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('versions', mode)
      const request = operate(transaction.objectStore('versions'))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    db.close()
  }
}

export async function listTravelArt() {
  const archive = await useArchive('readonly', store => store.getAll())
  return archive.filter(entry => entry?.blob instanceof Blob).reverse()
}

async function latest() {
  const cursor = await useArchive('readonly', store => store.openCursor(null, 'prev'))
  return cursor?.value
}

async function readGeneration(response) {
  if (response.headers.get('Content-Type')?.includes('application/x-ndjson') && response.body) {
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let pending = ''
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        pending += decoder.decode(value, { stream: true })
        let newline
        while ((newline = pending.indexOf('\n')) >= 0) {
          const line = pending.slice(0, newline)
          pending = pending.slice(newline + 1)
          if (!line) continue
          const event = JSON.parse(line)
          if (event.type === 'error') throw new Error(event.message)
          if (event.type === 'complete' && event.mime === 'image/webp') {
            return {
              blob: new Blob([Uint8Array.from(atob(event.base64), ch => ch.charCodeAt(0))], { type: event.mime }),
              composition: event.composition
            }
          }
        }
      }
    } finally {
      await reader.cancel().catch(() => {})
    }
    throw new Error('生成连接中断，已有图片会保留。')
  }
  if (response.headers.get('Content-Type')?.includes('application/json')) {
    const result = await response.json()
    if (typeof result.message === 'string') throw new Error(result.message)
  }
  throw new Error('暂时无法连接生图服务。')
}

export function bindTravelArt(getStops, getAttractionName, getGlobalNote = () => '') {
  const image = document.getElementById('art-image')
  const figure = document.getElementById('art-preview')
  const status = document.getElementById('art-status')
  const refresh = document.getElementById('art-refresh')
  refresh.disabled = true
  figure.querySelector('figcaption').textContent = '此体验版暂未接入 AI 生图服务。'
  return { restore() {}, updateCaption() {} }
}
