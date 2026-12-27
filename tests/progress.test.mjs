import test from 'node:test'
import assert from 'node:assert/strict'
import { library } from '../dist/catalog.js'
import { freshLog, id, startWorkout } from '../dist/model.js'
import { trainingSeries, chartData, progress, workoutScope, selectedLifts } from '../dist/progress.js'
import { chart, scale } from '../dist/chart.js'

const day = 86400
const now = 100 * day
function session(date, exercises) {
  const workout = startWorkout()
  workout.date = date
  workout.finished = date + 15
  workout.movements = Object.entries(exercises).map(([key, weights]) => ({
    exercise: library.find((e) => e.id === key),
    sets: weights.map((pounds) => ({ id: id(), pounds, reps: 8 })),
  }))
  return workout
}
function sample() {
  const log = freshLog()
  log.history = [
    session(now - day, { bench: [175, 205, 195], dbBench: [75], pullUp: [0] }),
    session(now - 55 * day, { bench: [185], deadlift: [255] }),
    session(now - 12 * day, { bench: [175, 190], squat: [215], dbBench: [70] }),
  ]
  return log
}

test('each point uses the heaviest logged set in a finished session and respects equipment variants', () => {
  const log = sample()
  log.active = startWorkout(log.routines[0])
  log.active.movements[0].sets.push({ pounds: 400, reps: 2, id: id() })
  const copy = structuredClone(log)
  const lifts = trainingSeries(log)
  const { lines } = chartData(log, lifts, { ids: ['bench', 'dbBench'] }, now)
  assert.deepEqual(
    lines.map((l) => l.points.map((p) => p.value)),
    [
      [185, 190, 205],
      [70, 75],
    ]
  )
  assert.equal(lines[1].unit, 'lb each')
  assert.equal(lines[0].points[1].date, lines[1].points[0].date)
  assert.deepEqual(log, copy)
})
test('multi-lift comparison shares dates and pounds, skips missing values and limits selections', () => {
  const log = sample()
  const lifts = trainingSeries(log)
  const { metric, lines } = chartData(
    log,
    lifts,
    {
      ids: ['missing', 'bench', 'bench', 'squat', 'pullUp', 'deadlift', 'dbBench'],
      range: '1M',
      metric: 'Reps',
    },
    now
  )
  assert.equal(metric, 'Weight')
  assert.deepEqual(
    lines.map((l) => l.points.map((p) => p.value)),
    [[190, 205], [215], [0], []]
  )
  assert.equal(lines[2].unit, 'lb added')
  const html = chart(lines)
  assert.equal((html.match(/class="curve /g) ?? []).length, 3)
  assert.doesNotMatch(html, /NaN|Infinity/)
})
test('a single session has a visible point and empty ranges do not invent sessions', () => {
  const log = sample()
  const lifts = trainingSeries(log)
  const single = chartData(log, lifts, { ids: ['squat'] }, now)
  assert.match(chart(single.lines), /<circle/)
  assert.match(chart(single.lines), /215 lb/)
  assert.match(
    chart(chartData(log, lifts, { ids: ['deadlift'], range: '1M' }, now).lines),
    /No matching/
  )
  assert.match(progress(freshLog()), /No lifts yet/)
  for (const values of [[0], [30], [37.5, 37.75], [0.4, 0.41], [137.5, 225], [0, 3000]]) {
    const axis = scale(values)
    assert.ok(axis[0] >= 0 && axis[0] <= Math.min(...values))
    assert.ok(axis.at(-1) >= Math.max(...values))
    assert.ok(axis.every((v, i) => Number.isFinite(v) && (!i || v > axis[i - 1])))
  }
})
test('secondary metrics are optional, including estimated max and historical relative strength', () => {
  const log = sample()
  log.profile = {
    weight: 200,
    weighIns: [
      { date: 0, pounds: 150 },
      { date: now - 30 * day, pounds: 200 },
    ],
  }
  const lifts = trainingSeries(log)
  const points = (metric) =>
    chartData(log, lifts, { ids: ['bench'], metric }, now).lines[0].points.map((p) => p.value)
  assert.deepEqual(points('Reps'), [8, 8, 8])
  assert.deepEqual(points('× BW'), [185 / 150, 190 / 200, 205 / 200])
  assert.deepEqual(points('Est. max'), [234, 241, 260])
  const added = chartData(log, lifts, { ids: ['pullUp'] }, now)
  assert.equal(added.metric, 'Weight')
  assert.equal(added.lines[0].points[0].value, 0)
})
test('chart labels are escaped for custom lifts, with a valid fallback after a restored log', () => {
  const log = sample()
  log.custom.push({ ...library[0], id: id(), name: 'Paused "A" <bench>' })
  log.history[0].movements[0].exercise = log.custom[0]
  const html = progress(log, { ids: ['missing'] })
  assert.match(html, /Paused &quot;A&quot; &lt;bench&gt;/)
  assert.doesNotMatch(html, /<bench>/)
})

test('a workout shows all its logged lifts, including swaps beyond the fourth exercise', () => {
  const log = freshLog()
  const push = session(now - day, {
    bench: [135],
    incline: [50],
    pushdown: [60],
    ropeOverhead: [35],
    cableRaise: [15],
  })
  push.name = '  pUsH  '
  log.history = [push]
  const copy = structuredClone(log)
  const { lifts, missing, group, workouts } = workoutScope(log, 'push')
  assert.equal(workouts.filter((w) => w.key === 'push').length, 1)
  assert.deepEqual(
    missing.map((e) => e.id),
    ['sideRaise']
  )
  assert.equal(lifts.length, 5)
  const { lines } = chartData(log, lifts, { group }, now)
  assert.equal(lines.length, 5)
  const html = progress(log, { group })
  assert.equal((html.match(/class="trace"/g) ?? []).length, 5)
  assert.equal((html.match(/data-line="/g) ?? []).length, 5)
  assert.doesNotMatch(html, /<rect|curve bar/)
  assert.match(html, /two sessions for the same lift/)
  assert.match(html, /Show only Lateral raise, Cable/)
  assert.match(html, /No sessions yet/)
  assert.doesNotMatch(html, /Show only Lateral raise, Dumbbell/)
  assert.deepEqual(log, copy)
})
test('a past workout without a template stays searchable and preserves cross-workout history', () => {
  const log = freshLog()
  log.routines = log.routines.filter((r) => r.name !== 'Pull')
  const pull = session(now - 5 * day, { row: [95], preacher: [50] })
  pull.name = 'Pull'
  const swap = session(now - 3 * day, { wideGripRow: [105], preacher: [55] })
  swap.name = 'Friday'
  swap.routineName = 'Pull'
  const arms = session(now - day, { preacher: [60], curl: [35] })
  arms.name = 'Arms'
  log.history = [arms, swap, pull]
  const { workouts, lifts, group } = workoutScope(log, 'pull')
  assert.equal(
    workouts.some((w) => w.name === 'Friday'),
    false
  )
  assert.equal(lifts.length, 3)
  assert.ok(!lifts.some((l) => l.exercise.id === 'curl'))
  const single = selectedLifts(lifts, ['preacher', 'curl'], group)
  assert.equal(single.length, 1)
  assert.deepEqual(
    single[0].sessions.map((s) => s.pounds),
    [50, 55, 60]
  )
  const html = progress(log, { group })
  assert.match(html, /aria-label="Search exercises"/)
  assert.match(html, /aria-pressed="true">Pull/)
  assert.doesNotMatch(html, /class="curve bar"/)
})
test('an untrained routine has no unrelated chart and user-defined names are escaped', () => {
  const log = sample()
  const routine = log.routines.find((r) => r.name === 'Arms')
  routine.name = 'Arms "A" <gym>'
  const html = progress(log, { group: 'arms "a" <gym>' })
  assert.match(html, /Arms &quot;A&quot; &lt;gym&gt;/)
  assert.match(html, /Preacher curl/)
  assert.doesNotMatch(html, /trend-plot|<gym>|Show Bench press/)
  assert.match(progress(log, { group: 'missing' }), /data-key="" aria-pressed="true">All workouts/)
})

test('routine dots stay distinct at the same weight and connect only within each lift', () => {
  const log = freshLog()
  const pull = session(now - day, { row: [95], wideGripRow: [95], curl: [30] })
  pull.name = 'Pull'
  log.history = [pull]
  const first = progress(log, { group: 'pull' })
  const dots = [...first.matchAll(/data-x="([^"]+)" data-y="([^"]+)" data-line="/g)]
  assert.equal(dots.length, 3)
  assert.equal(new Set(dots.map(([, x, y]) => x + ',' + y)).size, 3)
  const matchingRows = [...first.matchAll(/data-y="([^"]+)"[^>]+data-detail="95 lb"/g)]
  assert.equal(matchingRows.length, 2)
  assert.equal(matchingRows[0][1], matchingRows[1][1])
  assert.doesNotMatch(first, /<rect|class="trace" d="[^"]*L/)
  const previous = session(now - 7 * day, { row: [85], curl: [25] })
  previous.name = 'Pull'
  log.history.push(previous)
  const trend = progress(log, { group: 'pull' })
  assert.equal((trend.match(/class="trace" d="[^"]*L/g) ?? []).length, 2)
  assert.equal((trend.match(/data-line="/g) ?? []).length, 5)
  assert.doesNotMatch(trend, /<rect|two sessions for the same lift/)
  const filtered = chartData(
    log,
    workoutScope(log, 'pull').lifts,
    { group: 'pull', range: '1M' },
    now + 28 * day
  )
  const oneDate = chart(filtered.lines)
  assert.equal((oneDate.match(/data-line="/g) ?? []).length, 3)
  assert.doesNotMatch(oneDate, /<rect|class="trace" d="[^"]*L/)
})
