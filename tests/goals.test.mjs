import test from 'node:test'
import assert from 'node:assert/strict'
import { library } from '../dist/catalog.js'
import { freshLog, id, startWorkout, finishWorkout } from '../dist/model.js'
import { validate } from '../dist/validation.js'
import {
  nextSet,
  automatic,
  plan,
  saveGoal,
  readGoal,
  startSeason,
  activeSeason,
  endSeason,
  seasonStats,
  seasonWeek,
  workoutCount,
} from '../dist/goals.js'
import { tally, keepAwards } from '../dist/rewards.js'

const lift = (key) => library.find((e) => e.id === key)
const bench = lift('bench')
const day = 86400
function record(log, time, exercise = bench, sets = [[135, 8]], routine = 'Push') {
  log.active = startWorkout({ name: routine, exercises: [exercise] })
  log.active.date = time - 1
  log.active.movements[0].sets = sets.map(([pounds, reps]) => ({ pounds, reps, id: id() }))
  finishWorkout(log)
  log.history[0].finished = time
  return validate(log)
}
test('unmodified logs get credit immediately, including previously finished sessions only', () => {
  const log = record(freshLog(), day)
  log.active = startWorkout(log.routines[0])
  log.active.movements[0].sets.push({ id: id(), pounds: 200, reps: 2 })
  const unchanged = JSON.stringify(log)
  const stats = tally(log)
  assert.equal(stats.sessions.length, 1)
  assert.equal(stats.xp, 150)
  assert.equal(stats.prs, 0)
  assert.equal(plan(log, stats).get('bench').goal.reps, 9)
  assert.equal(JSON.stringify(log), unchanged)
})
test('each lift uses its own history, including custom exercises, and steps stay optional', () => {
  const log = freshLog()
  log.custom.push({ ...bench, id: id(), name: 'Paused bench' })
  for (const e of [...library, ...log.custom]) {
    record(log, day, e, [[e.equipment === 'Bodyweight' ? 0 : 30, 10]])
  }
  const goals = plan(log, tally(log))
  assert.equal(goals.size, 67)
  assert.equal(goals.get('pullUp').goal.reps, 11)
  assert.deepEqual(nextSet(bench, { pounds: 135, reps: 12 }), { pounds: 140, reps: 8 })
  assert.deepEqual(nextSet(lift('dbBench'), { pounds: 40, reps: 12 }), { pounds: 42.5, reps: 8 })
  assert.equal(nextSet(bench, { pounds: 135, reps: 12 }, [{ pounds: 135, reps: 9 }]).pounds, 135)
  assert.equal(automatic(lift('pullUp'), { pounds: 0, reps: 12 }).reps, 13)
})
test('one set must satisfy both parts of a goal and clearing it restores the suggestion', () => {
  const log = record(freshLog(), day, bench, [
    [185, 3],
    [135, 10],
  ])
  const target = readGoal(bench, { kind: 'set', pounds: '185', reps: '8' })
  saveGoal(log, 'bench', target)
  const first = plan(log, tally(log)).get('bench')
  assert.equal(first.source, 'Personal')
  assert.equal(first.achieved, null)
  assert.equal(first.best.pounds, 135)
  record(log, 2 * day, bench, [
    [185, 8],
    [185, 9],
  ])
  const stats = tally(log)
  assert.equal(stats.prs, 1)
  assert.equal(plan(log, stats).get('bench').achieved, 2 * day)
  saveGoal(log, 'bench', null)
  assert.equal(plan(log, stats).get('bench').goal.reps, 10)
})
test('bodyweight goals use dated weights and include bodyweight on loaded pull-ups', () => {
  const log = record(freshLog(), day, lift('pullUp'), [[40, 6]])
  log.profile = {
    weight: 200,
    division: 'M',
    inches: 70,
    weighIns: [
      { pounds: 160, date: 0 },
      { pounds: 200, date: day * 2 },
    ],
  }
  saveGoal(log, 'pullUp', readGoal(lift('pullUp'), { kind: 'relative', ratio: '1.25' }, log.profile))
  assert.equal(plan(log, tally(log)).get('pullUp').achieved, day)
  assert.throws(() => readGoal(bench, { kind: 'relative', ratio: '1.25' }))
  assert.throws(() => workoutCount('0'))
})
test('seasons freeze goals, count only workouts finished inside the window and keep past results', () => {
  const log = record(freshLog(), day)
  const target = plan(log, tally(log)).get('bench').goal
  startSeason(log, { name: 'First', weeks: 8, count: 1 }, [target], day * 2)
  const first = activeSeason(log, day * 3)
  assert.equal(seasonWeek(first, day * 10), 2)
  assert.throws(() => startSeason(log, { name: 'Second', weeks: 8, count: 2 }, [], day * 3))
  assert.equal(seasonStats(log, tally(log), first).count, 0)
  record(log, day * 4, bench, [[135, 9]])
  assert.equal(plan(log, tally(log), day * 5).get('bench').goal.reps, 9)
  endSeason(log, first.id, day * 6)
  record(log, day * 7, bench, [[155, 7]])
  assert.equal(activeSeason(log, day * 7), undefined)
  const recap = seasonStats(log, tally(log), first)
  assert.equal(recap.complete, 2)
  assert.equal(recap.count, 1)
  assert.equal(recap.records.length, 1)
  assert.equal(recap.goals[0].best.pounds, 135)
  assert.equal(plan(log, tally(log), day * 7).get('bench').goal.pounds, 155)
  startSeason(log, { name: 'Second', weeks: 1, count: 3 }, [], day * 8)
  assert.equal(activeSeason(log, day * 16), undefined)
  assert.deepEqual(validate(JSON.parse(JSON.stringify(log))), log)
})
test('badges unlock once, survive corrections and a restore, and do not double award XP', () => {
  const log = record(freshLog(), day)
  record(log, day * 35, bench, [[225, 1]])
  const before = tally(log)
  keepAwards(log, before)
  const restored = validate(JSON.parse(JSON.stringify(log)))
  assert.equal(tally(restored).xp, before.xp)
  assert.ok(before.unlocked.some((b) => b.key === 'break'))
  restored.history.shift()
  const corrected = tally(restored)
  assert.equal(corrected.unlocked.find((b) => b.key === 'two').date, day * 35)
  assert.equal(corrected.prs, 0)
  assert.equal(corrected.xp, before.xp - 60)
})
test('corrupt goal, season or badge data cannot replace the saved log', () => {
  for (const fields of [
    { awards: [null] },
    { goals: [{ lift: 'missing', kind: 'reps', reps: 8 }] },
    { goals: [{ lift: 'bench', kind: 'set', pounds: 0, reps: 5 }] },
    { workoutGoal: { count: -1, start: 1 } },
    { seasons: [{}] },
  ]) {
    assert.throws(() => validate({ ...freshLog(), ...fields }))
  }
})
