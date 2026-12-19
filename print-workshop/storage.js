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
