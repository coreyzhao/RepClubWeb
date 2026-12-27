import test from 'node:test'
import assert from 'node:assert/strict'
import { library } from '../dist/catalog.js'
import { freshLog, id, startWorkout } from '../dist/model.js'
import { trainingSeries, chartData, progress } from '../dist/progress.js'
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
