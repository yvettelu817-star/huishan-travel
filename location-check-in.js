export function distanceMeters(from, to) {
  const radians = degrees => degrees * Math.PI / 180
  const dLat = radians(to.latitude - from.latitude)
  const dLon = radians(to.longitude - from.longitude)
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(dLon / 2) ** 2
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, a)))
}

export function createLocationCheckIn(onSuccess, { demo = false } = {}) {
  const dialog = document.getElementById('location-dialog')
  const title = document.getElementById('location-title')
  const status = document.getElementById('location-status')
  const button = document.getElementById('get-location')
  const demoField = document.getElementById('demo-attraction-field')
  const demoAttraction = document.getElementById('demo-attraction')
  const nfcButton = document.getElementById('route-nfc')
  let scan
  let session
  const prompt = demo ? '确认演示打卡' : '获取位置并打卡'

  function finish(message) {
    status.textContent = message
    button.disabled = false
    button.textContent = demo ? '重试打卡' : '重新定位'
  }

  function save(attraction, source) {
    try {
      onSuccess(attraction, source)
      dialog.close()
    } catch {
      finish('当前浏览器无法保存打卡，请重试。')
    }
  }

  button.addEventListener('click', () => {
    const active = session
    if (!active || !dialog.open) return
    const { attractions } = active
    if (active.tagged) return save(attractions[0])
    if (demo) {
      const attraction = attractions.length === 1
        ? attractions[0]
        : attractions.find(item => item.id === demoAttraction.value)
      if (attraction) return save(attraction, 'demo')
      status.textContent = '请选择要打卡的景点。'
      return
    }
    const targets = attractions.filter(attraction => attraction.checkInLocation)
    if (!targets.length) return finish('此处暂未设置定位范围。')
    if (!navigator.geolocation) return finish('当前浏览器无法获取位置，请用手机系统浏览器打开。')

    button.disabled = true
    button.textContent = '正在获取位置…'
    status.textContent = '请允许网页使用位置。'
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (active !== session || !dialog.open) return
      if (!Number.isFinite(coords.accuracy) || coords.accuracy > 200) {
        finish('定位精度不足，请到开阔处重新定位。')
        return
      }
      const nearby = targets.map(attraction => ({ attraction, distance: distanceMeters(coords, attraction.checkInLocation) }))
        .filter(item => item.distance <= item.attraction.checkInLocation.radius)
        .sort((a, b) => a.distance - b.distance)
      if (!nearby.length) {
        finish('当前位置不在景点打卡范围内，请到达景点附近后重试。')
        return
      }
      save(nearby[0].attraction)
    }, error => {
      if (active !== session || !dialog.open) return
      finish(error.code === 1
        ? '定位权限未开启，请在浏览器设置中允许位置访问后重试。'
        : '暂时无法取得位置，请检查定位服务后重试。')
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 })
  })

  dialog.addEventListener('close', () => {
    scan?.abort()
    scan = undefined
  })
  nfcButton?.addEventListener('click', async () => {
    const active = session
    if (!dialog.open || !active) return
    if (!window.NDEFReader) {
      status.textContent = '请从手机系统贴读景点的 NFC 网址标签，并打开弹出的链接。'
      return
    }
    scan?.abort()
    const controller = new AbortController()
    scan = controller
    try {
      const reader = new NDEFReader()
      reader.addEventListener('reading', event => {
        if (controller.signal.aborted || active !== session || !dialog.open) return
        for (const record of event.message.records) {
          if (record.recordType !== 'url' || !record.data) continue
          try {
            const url = new URL(new TextDecoder().decode(record.data))
            const id = url.searchParams.get('checkin')
            const spot = url.origin === location.origin && url.pathname === '/' && active.attractions.find(item => item.id === id)
            if (spot) return save(spot)
          } catch { /* Skip invalid URL records. */ }
        }
        status.textContent = '这个标签与当前景点不匹配。'
      }, { signal: controller.signal })
      await reader.scan({ signal: controller.signal })
      if (!controller.signal.aborted) status.textContent = '请将手机贴近景点的 NFC 标签。'
    } catch {
      if (!controller.signal.aborted) status.textContent = '无法读取 NFC，可使用手机系统贴读或定位打卡。'
    }
  })

  return {
    openTag(attraction) {
      this.open(attraction)
      session.tagged = true
      demoField.hidden = true
      status.textContent = '已读取该景点的 NFC 网址。'
      button.textContent = '确认 NFC 打卡'
    },
    open(selection) {
      const attractions = Array.isArray(selection) ? selection : [selection]
      session = { attractions }
      const attraction = attractions.length === 1 ? attractions[0] : null
      title.textContent = attraction ? attraction.title + ' · 打卡' : '附近景点打卡'
      const chooseAttraction = demo && attractions.length > 1
      demoField.hidden = !chooseAttraction
      if (chooseAttraction) {
        demoAttraction.replaceChildren(...attractions.map(item => new Option(item.title, item.id)))
      }
      status.textContent = demo && attractions.length ? '演示模式，无需定位。'
        : attractions.length ? '' : '景点还在加载，请稍后再试。'
      button.textContent = prompt
      button.disabled = !attractions.length
      dialog.showModal()
    }
  }
}
