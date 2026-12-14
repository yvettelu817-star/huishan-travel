export function readDraft() {
  try { return JSON.parse(localStorage.getItem('huishan-print-draft') ?? 'null') }
  catch { return null }
}

export function writeDraft(value) {
  try {
    if (value) localStorage.setItem('huishan-print-draft',JSON.stringify(value))
    else localStorage.removeItem('huishan-print-draft')
  } catch { return false }
  return true
}

export async function collection(mode, action) {
  const database = await new Promise((resolve,reject)=>{
    const request = indexedDB.open('huishan-print-works',1)
    request.onupgradeneeded = () => request.result.createObjectStore('works',{keyPath:'id'})
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('版画收藏暂不可用'))
  })
  try {
    return await new Promise((resolve,reject)=>{
      const transaction = database.transaction('works',mode)
      const request = action(transaction.objectStore('works'))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error ?? request.error)
    })
  } finally { database.close() }
}
