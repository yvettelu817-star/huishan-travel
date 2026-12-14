export function createRouteVoice(getAttractions, onSave) {
  const dialog = document.getElementById('station-note-dialog')
  const text = document.getElementById('note')
  const tag = document.getElementById('note-tag')
  const status = document.getElementById('note-status')
  const button = document.getElementById('note-voice')
  const label = document.getElementById('note-voice-label')
  let recognition

  function showVoiceState(active) {
    label.textContent = active ? '结束' : '语音'
    button.setAttribute('aria-label', active ? '结束语音输入' : '开始语音输入')
    button.setAttribute('aria-pressed', String(active))
  }

  function start() {
    if (recognition) {
      recognition.stop()
      return
    }
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Speech) {
      status.textContent = '当前浏览器不支持网页语音识别，可用手机键盘的听写功能。'
      text.focus()
      return
    }
    const active = new Speech()
    recognition = active
    active.lang = 'zh-CN'
    const prefix = text.value.trim()
    active.onresult = event => {
      if (recognition === active && dialog.open) {
        text.value = [prefix, event.results[0][0].transcript].filter(Boolean).join('。').slice(0, 300)
        status.textContent = '语音已转为文字，可修改或选择景点标签。'
      }
    }
    active.onerror = () => {
      if (recognition === active) status.textContent = '语音输入暂不可用，可用键盘听写或输入文字。'
    }
    active.onend = () => {
      if (recognition !== active) return
      recognition = undefined
      showVoiceState(false)
    }
    try {
      active.start()
      showVoiceState(true)
      status.textContent = '正在听，请说出你的旅行感受。'
    } catch {
      recognition = undefined
      status.textContent = '语音输入暂不可用，可直接输入文字。'
    }
  }

  button.addEventListener('click', start)
  dialog.addEventListener('close', () => {
    const active = recognition
    recognition = undefined
    active?.abort()
    showVoiceState(false)
  })
  document.getElementById('note-form').addEventListener('submit', event => {
    event.preventDefault()
    const note = text.value.trim().slice(0, 300)
    if (!note) return
    const matches = getAttractions().filter(spot => {
      const names = [spot.title, ...(spot.noteAliases ?? [])]
      return names.some(name => note.includes(name))
    })
    const id = tag.value === 'auto' ? (matches.length === 1 ? matches[0].id : 'global-note') : tag.value
    try {
      onSave(id, note)
      dialog.close()
    } catch {
      status.textContent = '无法保存留言，请重试。'
    }
  })
  return {
    open(attraction) {
      tag.replaceChildren(new Option('自动识别景点', 'auto'), new Option('全局旅行留言', 'global-note'),
        ...getAttractions().map(spot => new Option(spot.title, spot.id)))
      tag.value = attraction?.id ?? 'auto'
      text.value = ''
      status.textContent = ''
      dialog.showModal()
    }
  }
}
