import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { tally, keepAwards, finishSession } from '../dist/rewards.js'
import { startSeason, saveGoal } from '../dist/goals.js'
import { freshLog, id, startWorkout } from '../dist/model.js'
import { archive } from '../mac/archive.mjs'

test('save, retry, conflicting phone, interrupted write, restart and restore', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'repclub-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const db = archive(folder)
  const first = { id: id(), log: freshLog(), base: null }
  const receipt = db.save(first)
  assert.deepEqual(db.save(first), receipt)
  const second = { id: id(), log: { ...first.log, pinned: ['bench'] }, base: first.id }
  db.save(second)
  assert.equal(db.save({ id: id(), log: freshLog(), base: first.id }), null)
  assert.throws(() => db.save({ id: id(), log: {}, base: second.id }))
  writeFileSync(join(folder, 'bad.json.partial'), '{')
  const restarted = archive(folder)
  assert.equal(restarted.versions().length, 2)
  assert.deepEqual(restarted.get('latest').log, second.log)
  restarted.save({ id: id(), log: restarted.get(first.id).log, base: second.id })
  assert.deepEqual(restarted.get('latest').log, first.log)
  assert.deepEqual(restarted.get(second.id).log, second.log)
})

test('an old active log can gain goals and badges without rewriting its previous revision', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'repclub-goals-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const db = archive(folder)
  const log = freshLog()
  log.active = startWorkout(log.routines[0])
  delete log.active.routineName
  log.active.movements[0].sets.push({ id: id(), pounds: 155, reps: 8 })
  const original = structuredClone(log)
  const first = db.save({ id: id(), log, base: null })
  const goal = { lift: 'bench', kind: 'set', pounds: 155, reps: 8 }
  saveGoal(log, 'bench', goal)
  startSeason(log, { name: 'Push', weeks: 6, count: 1 }, [goal])
  finishSession(log)
  keepAwards(log, tally(log))
  assert.deepEqual(log.history[0].movements[0], original.active.movements[0])
  db.save({ base: first.id, id: id(), log })
  const restarted = archive(folder)
  assert.deepEqual(restarted.get(first.id).log, original)
  assert.deepEqual(restarted.get('latest').log, log)
  const corrupted = structuredClone(log)
  corrupted.seasons[0].goals[0].reps = -1
  assert.throws(() => restarted.save({ base: restarted.head().id, id: id(), log: corrupted }))
  assert.deepEqual(restarted.get('latest').log, log)
})
