import { readStops } from './journey-data.js'
import { createStationNote } from './station-note.js'

if (readStops().xixinan?.time) {
  document.getElementById('workshop-game').hidden = false
  document.getElementById('workshop-progress').hidden = false
  const noteButton = document.getElementById('workshop-note')
  const note = createStationNote()
  noteButton.hidden = false
  noteButton.addEventListener('click', () => note.open({ id: 'xixinan', name: '西溪南古村' }))
  await import('./game.js?v=fixed-stage')
} else {
  document.getElementById('workshop-locked').hidden = false
}
