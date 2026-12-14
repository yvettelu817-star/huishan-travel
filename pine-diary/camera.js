export const famousPines = [
  { id: 'greeting-pine', name: '迎客松' },
  { id: 'black-tiger', name: '黑虎松' },
  { id: 'linked-pines', name: '连理松' },
  { id: 'dream-brush', name: '梦笔生花' }
]

export async function identifyPine(photo, checkIn, signal) {
  if (!location.hostname.endsWith('.github.io')) {
    try {
      const response = await fetch('./api/pine-recognition', {
        method:'POST', headers:{ 'Content-Type':'application/json' },
        body:JSON.stringify({ photo }), signal
      })
      if (response.ok) {
        const { id } = await response.json()
        const pine = famousPines.find(item => item.id === id)
        return pine ? { ...pine, source:'photo' } : null
      }
    } catch (error) {
      if (signal?.aborted) throw error
    }
  }
  // The static edition has no vision backend. Use the actual NFC unlock context.
  const pine = famousPines.find(item => item.id === checkIn)
  return pine ? { ...pine, source:'check-in' } : null
}

export function openCamera(facingMode = 'environment') {
  if (!navigator.mediaDevices?.getUserMedia) {
    return Promise.reject(new Error('当前环境无法使用相机，可以从相册上传照片。'))
  }
  return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode:{ ideal:facingMode }, width:{ ideal:1920 }, height:{ ideal:1080 } } })
}

export function stopCamera(stream) {
  stream?.getTracks().forEach(track => track.stop())
}

function encodePhoto(source, width, height) {
  if (!width || !height) throw new Error('照片尚未准备好。')
  const scale = Math.min(1, 1440 / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext('2d')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', .86)
}

export function capturePhoto(video) {
  return encodePhoto(video, video.videoWidth, video.videoHeight)
}

export async function readPhoto(file) {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return encodePhoto(image, image.naturalWidth, image.naturalHeight)
  } finally {
    URL.revokeObjectURL(url)
  }
}
