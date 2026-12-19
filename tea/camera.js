const grades = Object.freeze({
  'bud-one-opening-leaf': { label: '一芽一叶初展', score: 100, grade: '特级', freshLeaves: 3 },
  'bud-one-leaf': { label: '一芽一叶', score: 84, grade: '一级', freshLeaves: 2 },
  'bud-two-leaves': { label: '一芽两叶', score: 70, grade: '二级', freshLeaves: 1 }
})

export function confirmTeaShape(shape) {
  if (!Object.hasOwn(grades, shape)) throw new RangeError('Unknown tea leaf shape')
  return { mode:'manual', shape, ...grades[shape], canSaveReward:true }
}

export function simulateTeaPicking(random = Math.random) {
  const shapes = Object.keys(grades)
  const shape = shapes[Math.floor(random() * shapes.length)]
  return { mode: 'simulation', shape, ...grades[shape], canSaveReward: false }
}

export class TeaRecognitionError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

export function createTeaCamera(video, mediaDevices = globalThis.navigator?.mediaDevices) {
  let stream
  let openId = 0

  function close() {
    ++openId
    stream?.getTracks().forEach(track => track.stop())
    stream = undefined
    video.srcObject = null
  }
  return {
    close,
    async open(facing = 'environment') {
      close()
      const id = openId
      if (!mediaDevices?.getUserMedia) throw new TeaRecognitionError('camera-unavailable', '当前浏览器无法访问相机。')
      const candidate = await mediaDevices.getUserMedia({
        audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1280 } }
      })
      if (id !== openId) {
        candidate.getTracks().forEach(track => track.stop())
        return false
      }
      stream = candidate
      video.muted = true
      video.playsInline = true
      video.srcObject = stream
      try {
        await video.play()
        return id === openId
      } catch (error) {
        if (id !== openId) return false
        close()
        throw error
      }
    },
    async capture() {
      if (!stream || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
        throw new TeaRecognitionError('camera-not-ready', '相机尚未就绪，请稍后拍摄。')
      }
      const canvas = document.createElement('canvas')
      const { videoWidth, videoHeight } = video
      const bounds = video.getBoundingClientRect()
      const aspect = bounds.width > 0 && bounds.height > 0 ? bounds.width / bounds.height : videoWidth / videoHeight
      const width = Math.min(videoWidth, videoHeight * aspect)
      const height = Math.min(videoHeight, videoWidth / aspect)
      const scale = Math.min(1, 1280 / Math.max(width, height))
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      const context = canvas.getContext('2d')
      if (!context) throw new TeaRecognitionError('capture', '无法读取相机画面。')
      context.drawImage(video, (videoWidth - width) / 2, (videoHeight - height) / 2, width, height, 0, 0, canvas.width, canvas.height)
      const photo = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .86))
      if (!photo) throw new TeaRecognitionError('capture', '未能生成照片，请重试。')
      return photo
    }
  }
}

export function createPickingWindow({ durationMs, now = Date.now() } = {}) {
  if (!Number.isFinite(durationMs) || durationMs <= 0 || !Number.isFinite(now)) throw new RangeError('A positive picking window is required')
  const closesAt = now + durationMs
  return {
    closesAt,
    read(time = Date.now()) {
      const remainingMs = Math.max(0, closesAt - time)
      return { remainingMs, open: remainingMs > 0 }
    }
  }
}

export function createTeaRecognizer({ endpoint, developmentFixture, fetcher = globalThis.fetch } = {}) {
  const mode = endpoint ? 'live' : developmentFixture ? 'development' : 'unconfigured'
  return {
    mode,
    async recognize(photo, { signal } = {}) {
      if (mode === 'unconfigured') {
        throw new TeaRecognitionError('unconfigured', '茶芽识别服务未配置。')
      }
      if (!(photo instanceof Blob) || photo.size === 0) throw new TeaRecognitionError('capture', '没有可识别的照片。')
      let result
      if (mode === 'development') {
        result = await developmentFixture(photo, { signal })
      } else {
        const url = new URL(endpoint, globalThis.location?.origin)
        if (globalThis.location && url.origin !== globalThis.location.origin) {
          throw new TeaRecognitionError('endpoint', '识别接口必须使用本站地址。')
        }
        const form = new FormData()
        form.append('photo', photo, 'tea.jpg')
        const response = await fetcher(url, { method: 'POST', body: form, signal, credentials: 'same-origin' })
        if (!response.ok) throw new TeaRecognitionError('recognition-failed', '暂时无法识别茶芽，请重试。')
        result = await response.json().catch(() => null)
      }
      const shape = result?.shape
      const confidence = result?.confidence
      if (!Object.hasOwn(grades, shape) || !Number.isFinite(confidence) || confidence < .65 || confidence > 1) {
        throw new TeaRecognitionError('uncertain', '未能确认芽叶形态，请对准清晰的芽叶重拍。')
      }
      return { mode, shape, confidence, ...grades[shape], canSaveReward: mode === 'live' }
    }
  }
}
