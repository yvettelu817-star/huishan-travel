import { gradeBatch } from './processing.js'

export function createTeaBatchRecord({ id, recognition, fixation, rolling, roasting, finishedAt = Date.now() }) {
  if (!['live','manual'].includes(recognition?.mode) || !recognition.canSaveReward) return null
  if (typeof id !== 'string' || !id.trim() || !Number.isFinite(finishedAt)) throw new TypeError('Invalid tea run')
  return {
    id,
    finishedAt,
    shape: recognition.shape,
    recognitionMode: recognition.mode,
    freshLeaves: recognition.freshLeaves,
    ...gradeBatch({ picking: recognition.score, fixation, rolling, roasting })
  }
}

export function openTeaRecords(storage = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    if (!storage) return reject(new Error('当前浏览器无法保存制茶手账。'))
    const request = storage.open('huangshan-tea', 2)
    request.onupgradeneeded = event => {
      if (event.oldVersion < 1) request.result.createObjectStore('batches',{keyPath:'id'})
      if (event.oldVersion < 2) request.result.createObjectStore('discoveries',{keyPath:'shape'})
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      resolve(db)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('制茶手账正在其他页面使用。'))
  })
}

export async function saveTeaBatch(run, storage) {
  const record = createTeaBatchRecord(run)
  if (!record) return null
  const db = await openTeaRecords(storage)
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('batches', 'readwrite')
      const store = tx.objectStore('batches')
      const existing = store.get(record.id)
      let saved
      existing.onsuccess = () => {
        saved = existing.result ?? record
        if (!existing.result) store.add(record)
      }
      tx.oncomplete = () => resolve(saved)
      tx.onabort = () => reject(tx.error ?? new Error('制茶记录保存失败。'))
    })
  } finally {
    db.close()
  }
}

export async function teaDiscoveries(shape) {
  if (shape && shape!=='single-bud') throw new TypeError('Invalid tea discovery')
  const database=await openTeaRecords()
  try {
    return await new Promise((resolve,reject)=>{
      const transaction=database.transaction('discoveries',shape?'readwrite':'readonly')
      const store=transaction.objectStore('discoveries')
      const request=shape ? store.put({shape}) : store.getAllKeys()
      transaction.oncomplete=()=>resolve(request.result)
      transaction.onabort=()=>reject(transaction.error ?? new Error('茶园图鉴暂不可用。'))
    })
  } finally { database.close() }
}
