import { stages } from './observation.js'
import { writeStop } from '../journey-data.js'

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('huishan-pine-diary', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('entries', { keyPath: ['userId', 'id'] })
        .createIndex('user', 'userId')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('日记数据库暂不可用。'))
  })
}

async function transact(mode, operation) {
  const database = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction('entries', mode)
      const request = operation(transaction.objectStore('entries'))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error || request.error)
    })
  } finally {
    database.close()
  }
}

export async function listPatrolRecords(userId) {
  if (!userId) throw new Error('缺少日记用户标识。')
  const entries = await transact('readonly', store => store.index('user').getAll(userId))
  return entries.sort((a, b) => b.patrolledAt.localeCompare(a.patrolledAt))
}

export async function savePatrolRecord(record) {
  if (!record.userId || !record.id || !record.completed || record.answers.length !== stages.length) {
    throw new Error('巡护记录尚未完成。')
  }
  await transact('readwrite', store => store.put(record))
  writeStop('east-gate', { completed: true })
}
