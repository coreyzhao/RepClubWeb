import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { library, regulars, catalog } from '../dist/catalog.js'
import { choices } from '../dist/forms.js'
import { matches } from '../dist/ui.js'
import { rankings, rank, ageBand } from '../dist/ranks.js'
import { validate, parseSet } from '../dist/validation.js'
import {
  changeWeight,
  updateProfile,
  saveRoutine,
  removeSet,
  freshLog,
  startWorkout,
  finishWorkout,
  swap,
  id,
  weigh,
  relative,
} from '../dist/model.js'

const json = (file) => JSON.parse(readFileSync(new URL('../dist/' + file + '.json', import.meta.url)))
const tables = { peers: json('Benchmarks'), gym: json('GymStandards') }
const user = () => ({ division: 'M', weight: 170, inches: 70 })
const set = (pounds, reps = 8) => ({ id: id(), pounds, reps })

test('the full training split is editable and session swaps preserve previous sets', () => {
  const data = freshLog()
  assert.deepEqual(
    data.routines.map((r) => r.name),
    ['Push', 'Pull', 'Chest & Back', 'Arms', 'Legs']
  )
  const workout = startWorkout(data.routines[0])
  data.active = workout
  swap(
    workout.movements,
    'bench',
    library.find((e) => e.id === 'dbBench')
  )
  assert.equal(workout.movements[0].exercise.id, 'dbBench')
  workout.movements[0].sets.push(set(25))
  swap(workout.movements, 'dbBench', library[0])
  assert.equal(workout.movements[1].sets[0].pounds, 25)
  assert.equal(workout.movements[0].sets.length, 0)
  assert.equal(data.routines[0].exercises[0].id, 'bench')
  finishWorkout(data)
  assert.equal(validate(data).history[0].movements.length, 1)
})

test('all library lifts count once in both divisions', () => {
  for (const division of ['M', 'F']) {
    const data = freshLog()
    data.profile = { ...user(), division }
    data.active = startWorkout()
    for (const exercise of library) {
      const weight = exercise.equipment === 'Bodyweight' ? 0 : 35
      data.active.movements.push({ exercise, sets: [set(weight, 12), set(weight, 12)] })
    }
    assert.equal(rankings(data, tables).count, 0)
    finishWorkout(data)
    const summary = rankings(validate(data), tables)
    assert.equal(summary.count, library.length)
    const rows = [...summary.lifts.values()]
    assert.deepEqual(
      ['Peer results', 'Gym standard', 'Game target'].map(
        (type) => rows.filter((s) => s.type === type).length
      ),
      [6, 8, 52]
    )
    for (const s of rows)
      if (s.promotion) {
        assert.ok(s.promotion.score > s.score)
        assert.ok(s.rate(s.promotion.score - 1) < s.current.next)
        assert.ok(s.rate(s.promotion.score) >= s.current.next)
      }
  }
})

test('bench, squat and age-matched results reproduce native ranks', () => {
  const data = freshLog()
  data.profile = user()
  data.active = startWorkout()
  data.active.movements = [
    { exercise: library[0], sets: [set(220)] },
    { exercise: library[1], sets: [set(290)] },
  ]
  finishWorkout(data)
  const regular = rankings(data, tables)
  assert.equal(regular.overall.name, 'Gold I')
  assert.equal(regular.overall.lp, 77)
  const bench = regular.lifts.get('bench')
  assert.equal(bench.current.lp, 57)
  assert.equal(bench.promotion.score, 282)
  data.profile.age = 25
  const age = rankings(data, tables).lifts.get('bench')
  assert.equal(age.current.lp, 33)
  assert.equal(age.total, 3628)
  assert.equal(age.promotion.score, 288)
  assert.equal(ageBand(17), null)
  assert.equal(ageBand(75), 75)
  assert.equal(rank(99.9).tier, 'Challenger')
})

test('weights follow training dates and corrections replace same-day entries', () => {
  const p = user()
  weigh(p, 175, '2025-01-05')
  weigh(p, 151, '2025-01-01')
  weigh(p, 150, '2025-01-01')
  assert.equal(p.weight, 175)
  assert.equal(p.weighIns.length, 2)
  assert.equal(
    relative(p, { date: p.weighIns[0].date }, { exercise: library[0], sets: [set(225)] }).ratio,
    1.5
  )
})

test('malformed imports, duplicate records and invalid versions are refused', () => {
  const data = freshLog()
  data.routines[0].exercises.push(data.routines[0].exercises[0])
  assert.throws(() => validate(data))
  assert.throws(() => validate({ ...freshLog(), routineVersion: 10 }))
  assert.throws(() => validate({ ...freshLog(), profile: { ...user(), weight: -1 } }))
})

test('Regulars covers every variant and supports alternate gym names', () => {
  const queries = {
    'chest supported t bar row': 'tBarRow',
    'wide grip cable row': 'wideGripRow',
    'face pulls (rear delts)': 'facePull',
    'rear delt fly machine': 'rearDelt',
    'machine preacher curl': 'preacher',
    'preacher curl barbell': 'barPreacher',
    'two arm dumbbell preacher curl': 'dbPreacher',
    'preacher curl onehanded': 'singlePreacher',
    'hammer incline bench seated curl': 'inclineHammer',
    'tricep overhead extension rope cable': 'ropeOverhead',
    'tricpe pushdown cable': 'pushdown',
    'tricep single arm pushdown cable extension': 'singlePushdown',
    'lateral raise cable': 'cableRaise',
    'lateral raise free weights': 'sideRaise',
    'forearm reverse curls (cable)': 'reverseCableCurl',
    'forearm wrist flexions (calble)': 'wristFlexion',
  }
  assert.deepEqual(regulars, Object.values(queries))
  assert.equal(new Set(library.map((e) => e.id)).size, 66)
  for (const [query, key] of Object.entries(queries)) {
    assert.ok(
      library.some((e) => e.id === key && matches(e, query)),
      query
    )
    assert.ok(catalog[key].target > 0)
  }
  assert.equal(library.filter((e) => matches(e, 'regulars')).length, 16)
})

test('Regulars keeps pins, excludes current movements and suggests other rows first', () => {
  const picker = { filter: 'Regulars', query: '', selected: [], used: ['wideGripRow'] }
  const html = choices(picker, library, ['preacher'])
  assert.equal(html.match(/data-do="choose"/g).length, 15)
  assert.ok(!html.includes('data-key="wideGripRow"'))
  assert.ok(html.indexOf('data-key="preacher"') < html.indexOf('data-key="tBarRow"'))
  const row = library.find((e) => e.id === 'row')
  const swaps = choices({ ...picker, original: row }, library, [])
  assert.ok(swaps.includes('Suggested · Back'))
  assert.ok(swaps.indexOf('data-key="tBarRow"') < swaps.indexOf('Other exercises'))
})

test('preacher variations survive a backup round trip with independent weights and ranks', () => {
  const data = freshLog()
  data.profile = user()
  data.active = startWorkout()
  data.active.movements = library
    .filter((e) => matches(e, 'preacher curl'))
    .map((exercise, i) => ({
      exercise,
      sets: [set([70, 60, 25, 20][i])],
    }))
  finishWorkout(data)
  const restored = validate(JSON.parse(JSON.stringify(data)))
  const summary = rankings(restored, tables)
  assert.equal(summary.count, 4)
  assert.deepEqual(
    ['preacher', 'barPreacher', 'dbPreacher', 'singlePreacher'].map(
      (key) => summary.lifts.get(key).score
    ),
    [89, 76, 32, 25]
  )
})

test('profile edits preserve earlier weigh-ins and reject invalid dates', () => {
  const data = freshLog()
  const fields = {
    division: 'M',
    weight: '170',
    feet: '5',
    inches: '10',
    age: '25',
    experience: 'Not set',
  }
  updateProfile(data, fields)
  changeWeight(data.profile, { day: '2025-01-01', pounds: '155' })
  updateProfile(data, { ...fields, age: '26' })
  assert.equal(data.profile.weight, 170)
  assert.equal(data.profile.weighIns.length, 2)
  assert.equal(data.profile.age, 26)
  assert.throws(() => weigh(data.profile, 160, '2025-02-29'))
  assert.equal(validate(data), data)
})

test('set entry uses the same limits as backup validation', () => {
  const bench = library.find((exercise) => exercise.id === 'bench')
  const pullUp = library.find((exercise) => exercise.id === 'pullUp')
  assert.deepEqual(parseSet({ pounds: '57,5', reps: '8' }, bench), { pounds: 57.5, reps: 8 })
  assert.throws(() => parseSet({ pounds: '0', reps: '1' }, bench))
  assert.throws(() => parseSet({ pounds: '20', reps: '1.5' }, bench))
  assert.deepEqual(parseSet({ pounds: '0', reps: '12' }, pullUp), { pounds: 0, reps: 12 })
})

test('routine changes do not edit finished sets or delete the only set', () => {
  const data = freshLog()
  const draft = structuredClone(data.routines[0])
  data.active = startWorkout(draft)
  data.active.movements[0].sets.push(set(90))
  data.active.movements[1].sets.push(set(30))
  finishWorkout(data)
  saveRoutine(data, { ...draft, name: ' Push A ', exercises: draft.exercises.slice(1) })
  assert.equal(data.routines[0].name, 'Push A')
  const workout = data.history[0]
  assert.equal(workout.movements[0].sets[0].pounds, 90)
  removeSet(workout, 0, 0)
  assert.throws(() => removeSet(workout, 0, 0))
  assert.equal(validate(data).history[0].movements[0].sets[0].pounds, 30)
})

test('malformed nested records produce a clear import error', () => {
  for (const bad of [
    { active: false },
    { history: [null] },
    { custom: [null] },
    { profile: { ...user(), gymComparisons: [null] } },
  ]) {
    assert.throws(() => validate({ ...freshLog(), ...bad }), /Invalid Rep Club/)
  }
})
