import { readStops, writeStop } from './journey-data.js'

export function createStationNote(onSave) {
  const dialog = document.getElementById('station-note-dialog')
  const title = document.getElementById('note-title')
  const textarea = document.getElementById('note')
  const status = document.getElementById('note-status')
  let station

  document.getElementById('note-form').addEventListener('submit', event => {
    event.preventDefault()
    if (!station) return
    const note = textarea.value.trim()
    if (!note) {
      status.textContent = '请先写下留言。'
      return
    }
    try {
      writeStop(station.id, { note: note.slice(0, 300) })
    } catch {
      status.textContent = '当前浏览器无法保存留言。'
      return
    }
    onSave?.()
    dialog.close()
  })

  return {
    open(stop) {
      station = stop
      title.textContent = stop.name + '留言'
      textarea.value = readStops()[stop.id]?.note ?? ''
      status.textContent = ''
      dialog.showModal()
    }
  }
}
