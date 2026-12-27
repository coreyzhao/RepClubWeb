import test from 'node:test'
import assert from 'node:assert/strict'
import { freshLog, startWorkout, finishWorkout, id } from '../dist/model.js'
import { tally } from '../dist/rewards.js'
import { home, workout, historyPage } from '../dist/views.js'
import { pickerPage, renameForm } from '../dist/forms.js'

test('an active workout replaces the start buttons with resume', () => {
  const log = freshLog()
  const summary = tally(log)
  assert.match(home(log, summary), /aria-label="Start Push"/)

  log.active = startWorkout(log.routines[0])
  const screen = home(log, summary)
  assert.match(screen, /aria-label="Resume workout"/)
  assert.doesNotMatch(screen, /aria-label="Start /)
  assert.match(screen, /aria-label="Level 1, 0 XP. How XP works"/)
})

test('a draft overrides the last set only in the current workout', () => {
  const log = freshLog()
  log.active = startWorkout(log.routines[0])
  log.active.movements[0].sets.push({ id: id(), pounds: 135, reps: 8 })
  finishWorkout(log)

  log.active = startWorkout(log.routines[0])
  const draft = { bench: { pounds: 142.5, reps: 6 } }
  assert.match(workout(log, log.active, {}), /value="135"/)
  assert.match(workout(log, log.active, draft), /value="142.5"/)
  const saved = workout(log, log.history[0], draft)
  assert.match(saved, /135 lb × 8/)
  assert.doesNotMatch(saved, /142\.5|Log set|Swap Bench press/)
})

test('the picker announces only the selected filter', () => {
  const screen = pickerPage({ filter: 'Regulars', query: '' })
  assert.equal(screen.match(/aria-pressed="true"/g).length, 1)
  assert.match(screen, /aria-pressed="true">Regulars</)
  assert.match(screen, /aria-pressed="false">All</)
})

test('workout names stay plain text in forms and history', () => {
  const log = freshLog()
  log.active = startWorkout(log.routines[0])
  log.active.name = 'Push "A" <heavy>'
  log.active.movements[0].sets.push({ id: id(), pounds: 135, reps: 8 })
  finishWorkout(log)
  assert.match(renameForm(log.history[0].name), /value="Push &quot;A&quot; &lt;heavy&gt;"/)
  assert.match(historyPage(log), /Push &quot;A&quot; &lt;heavy&gt;/)
})
