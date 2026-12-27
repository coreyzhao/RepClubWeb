import { activeSeason } from './goals.js'
import { measure, maxEstimate, relative, timestamp } from './model.js'
import {
  $,
  matches,
  modal,
  button,
  dateLabel,
  empty,
  esc,
  exerciseLabel,
  icon,
  number,
  options,
  setLabel,
} from './ui.js'
import { chart, sparkline, bindChart } from './chart.js'

export const maxLines = 4
const ranges = { '1M': 30, '3M': 90, '6M': 180, '1Y': 365, All: Infinity }

export function trainingSeries(log) {
  const lifts = new Map()
  for (const workout of log.history) {
    for (const movement of workout.movements) {
      const { exercise, sets } = movement
      if (!sets.length) continue
      if (!lifts.has(exercise.id)) lifts.set(exercise.id, { exercise, sessions: [] })
      const pounds = sets.reduce((best, set) => Math.max(best, set.pounds), 0)
      lifts.get(exercise.id).sessions.push({
        date: workout.date,
        finished: workout.finished,
        pounds,
        sets,
        workout,
        movement,
      })
    }
  }
  for (const lift of lifts.values()) lift.sessions.sort((a, b) => a.date - b.date)
  return [...lifts.values()].sort((a, b) => b.sessions.at(-1).date - a.sessions.at(-1).date)
}

function valueFor(session, metric, profile) {
  const { workout, movement, sets, pounds } = session
  switch (metric) {
    case '× BW':
      return relative(profile, workout, movement)?.ratio
    case 'Est. max':
      return (
        sets.reduce(
          (max, s) => (s.reps > 10 ? max : Math.max(max, Math.round(maxEstimate(s.pounds, s.reps)))),
          0
        ) || null
      )
    case 'Reps':
      return sets.reduce((max, s) => Math.max(max, s.reps), 0)
    default:
      return pounds
  }
}

function unitFor(exercise, metric) {
  if (metric === '× BW') return '× BW'
  if (metric === 'Reps') return 'reps'
  if (exercise.equipment === 'Bodyweight') return 'lb added'
  if (exercise.equipment === 'Dumbbell') return 'lb each'
  if (exercise.id === 'singlePushdown') return 'lb per arm'
  return 'lb'
}

export function selectedLifts(lifts, ids) {
  const selected = [...new Set(ids)]
    .map((id) => lifts.find((l) => l.exercise.id === id))
    .filter(Boolean)
    .slice(0, maxLines)
  if (!selected.length && lifts.length) selected.push(lifts[0])
  return selected
}

export function chartData(log, lifts, state, now = timestamp()) {
  const season = activeSeason(log, now)
  const windows = Object.keys(ranges)
  if (season) windows.push('This season')
  const range = windows.includes(state.range) ? state.range : 'All'
  const start = range === 'This season' ? season.start : now - ranges[range] * 86400
  const selected = selectedLifts(lifts, state.ids)
  const metrics = ['Weight']
  if (selected.length === 1) {
    const { exercise } = selected[0]
    metrics.push('Reps')
    if (exercise.equipment !== 'Bodyweight') metrics.push('Est. max')
    if (log.profile && measure(exercise) !== 'reps') metrics.push('× BW')
  }
  const metric = metrics.includes(state.metric) ? state.metric : 'Weight'
  const lines = selected.map(({ exercise, sessions }) => {
    const points = []
    for (const session of sessions) {
      if (session.finished < start) continue
      const value = valueFor(session, metric, log.profile)
      if (value != null) points.push({ ...session, value })
    }
    return { exercise, points, unit: unitFor(exercise, metric) }
  })
  return { lines, windows, range, metric, metrics }
}

function headline(line, metric, metrics) {
  const { points, unit } = line
  const last = points.at(-1)
  const delta = last ? last.value - points[0].value : 0
  const select = `<select id="trend-metric" aria-label="Chart metric">${options(metrics, metric)}</select>`
  if (!last) return `<div class="flex readout"><b>No data</b>${select}</div>`
  const gain = delta
    ? `<span class="change ${delta > 0 ? 'up' : ''}">${delta > 0 ? '+' : ''}${number(delta)} ${unit}</span>`
    : ''
  return `<div class="flex readout">
   <div class="grow">
    <div class="eyebrow">${metric === 'Weight' ? 'Latest top set' : 'Latest'} · ${dateLabel(last.date, false)}</div>
    <div class="line measure"><span><b class="display">${number(last.value)}</b> ${unit}</span>${gain}</div>
   </div>${select}
  </div>`
}

function legend(lines) {
  return `<div class="legend">${lines
    .map(({ exercise, points, unit }, i) => {
      const last = points.at(-1)
      const label = exercise.name + ', ' + exercise.equipment
      return `<div class="line ink-${i}">
    ${button('show-lift', `<span class="key"></span><span class="grow"><b>${esc(exercise.name)}</b><small>${exercise.equipment}</small></span><b>${last ? number(last.value) + ' ' + unit : 'No data'}</b>`, 'grow line', 'Show only ' + label, exercise.id)}
    ${button('toggle-line', icon('close'), 'round', 'Remove ' + label, exercise.id)}
   </div>`
    })
    .join('')}</div>`
}

function timeWindow(windows, range) {
  return `<div class="segments ranges" aria-label="Chart range">${windows.map((name) => `<button type="button" data-do="range" data-key="${name}" class="${name === range ? 'on' : ''}" aria-pressed="${name === range}">${name}</button>`).join('')}</div>`
}

function exerciseHeader(exercise, multiple) {
  const title = button(
    'pick-lift',
    exerciseLabel(exercise) + icon('down'),
    'line grow',
    'Switch exercise, ' + exercise.name + ', ' + exercise.equipment
  )
  const step = (key, word) => button('step-lift', icon('down'), 'round shift', word + ' exercise', key)
  return `<div class="flex lift-title">${title}${multiple ? `<span>${step(-1, 'Previous')}${step(1, 'Next')}</span>` : ''}</div>`
}

function details(line, metric) {
  const { exercise, points, unit } = line
  const rows = points
    .slice()
    .reverse()
    .map(({ date, workout, sets, value }) =>
      button(
        'history-detail',
        `<span class="grow"><b>${dateLabel(date)}</b><small>${sets.map(setLabel).join(' · ')}</small></span><b>${number(value)} ${unit}</b>`,
        'row wide',
        '',
        workout.id
      )
    )
    .join('')
  const latest = points.at(-1)
  let hint = ''
  if (metric === 'Est. max') hint = 'Estimated from sets of 1 to 10 reps.'
  if (metric === '× BW')
    hint =
      'Uses your weight on the workout date, or your current weight when no earlier weigh-in is available.'
  if (metric === 'Weight' && exercise.equipment === 'Bodyweight')
    hint = 'Only added weight counts. For unweighted sets, switch Weight to Reps.'
  const best = points.reduce((best, p) => Math.max(best, p.value), 0)
  const summary = latest
    ? `${points.length} ${points.length === 1 ? 'session' : 'sessions'} · Best ${number(best)} ${unit}`
    : 'Sessions'
  const span =
    points.length > 1
      ? `<p class="hint">${number(points[0].value)} → ${number(latest.value)} ${unit} · ${dateLabel(points[0].date, false)} to ${dateLabel(latest.date, false)}</p>`
      : ''
  return `${hint ? `<p class="hint">${hint}</p>` : ''}
 <div class="flex session-tools">
   <details><summary>${summary}</summary>${span}${rows}</details>
   ${button('goal', 'Edit goal', 'text', 'Edit lift goal', exercise.id)}
 </div>`
}

function exerciseRows(lifts, ids) {
  return lifts
    .map(({ exercise, sessions }) => {
      const i = ids.indexOf(exercise.id)
      const name = exercise.name + ', ' + exercise.equipment
      const key = exercise.id
      const value = number(sessions.at(-1).pounds) + ' lb'
      const toggle = i >= 0 ? 'Stop comparing ' + name : 'Compare ' + name
      const control =
        (i < 0 && ids.length < maxLines) || (i >= 0 && ids.length > 1)
          ? button(
              'toggle-line',
              icon(i >= 0 ? 'minus' : 'plus'),
              'round track-toggle' + (i >= 0 ? ' selected' : ''),
              toggle,
              key
            )
          : '<span class="toggle-space">' + (i >= 0 ? icon('check') : '') + '</span>'
      const row = button(
        'show-lift',
        exerciseLabel(exercise) + sparkline(sessions) + `<b>${value}</b>`,
        'line grow',
        'Show ' + name,
        key
      )
      return `<div class="line quick-lift${i >= 0 ? ' ink-' + i : ''}">${row}${control}</div>`
    })
    .join('')
}

export function progress(log, state = {}) {
  const lifts = trainingSeries(log)
  if (!lifts.length)
    return (
      '<h1>Progress</h1>' +
      empty('No lifts yet', 'Finish a workout to graph your first session.', 'Dumbbell')
    )
  const { lines, windows, range, metric, metrics } = chartData(log, lifts, state)
  const solo = lines.length === 1
  const ids = lines.map((l) => l.exercise.id)
  const compare =
    lifts.length > 1
      ? button('compare', icon('plus') + (solo ? ' Compare' : ' Edit lifts'), 'pill outline')
      : ''
  const header = solo
    ? exerciseHeader(lines[0].exercise, lifts.length > 1) + headline(lines[0], metric, metrics)
    : legend(lines)
  const list = button('all-lifts', 'All lifts', 'text')
  return `<div class="flex"><h1>Progress</h1>${compare}</div>
  <section class="card trends">
   ${header}
   ${chart(lines)}
   ${timeWindow(windows, range)}
   ${solo ? details(lines[0], metric) : '<small class="compare-hint">Latest weights in range · Tap a lift to view it alone</small>'}
  </section>
  <div class="flex section"><h2>Exercises</h2>${list}</div>
  ${exerciseRows(lifts, ids)}`
}

function chooser(lifts, ids, compare) {
  const rows = lifts.map(({ exercise }) => {
    if (!compare)
      return button(
        'show-lift',
        exerciseLabel(exercise) + (ids.includes(exercise.id) ? icon('check') : ''),
        'row wide',
        'Choose ' + exercise.name + ', ' + exercise.equipment,
        exercise.id
      )
    return `<label class="row"><input type="checkbox" name="lifts" value="${exercise.id}" ${ids.includes(exercise.id) ? 'checked' : ''}>${exerciseLabel(exercise)}</label>`
  })
  return `<form data-form="chart-selection">
   ${compare ? `<p class="hint">Choose up to ${maxLines} exercises to compare by weight.</p>` : ''}
   <label class="search">${icon('search')}<input type="search" id="lift-filter" placeholder="Name, equipment or muscle" aria-label="Search logged exercises"></label>
   <div class="lift-picker">${rows.join('')}<p hidden>No matching exercises.</p></div>
   ${compare ? '<button type="submit" class="pill black wide">Show on graph</button>' : ''}
 </form>`
}

export function openLifts({ lifts, ids }, compare, showLifts) {
  modal(compare ? 'Compare exercises' : 'Choose exercise', chooser(lifts, ids, compare))
  const query = $('#lift-filter')
  const list = $('.lift-picker')
  query.oninput = () => {
    let found = false
    for (const [i, lift] of lifts.entries()) {
      const match = matches(lift.exercise, query.value)
      list.children[i].hidden = !match
      found ||= match
    }
    list.lastElementChild.hidden = found
    list.scrollTop = 0
  }
  if (!compare) {
    query.form.onsubmit = (event) => {
      event.preventDefault()
      event.stopPropagation()
      list.querySelector('button:not([hidden])')?.click()
    }
    return
  }
  const fields = query.form.querySelectorAll('input[type="checkbox"]')
  const selected = ids.slice()
  const submit = query.form.querySelector('button[type="submit"]')
  function limit() {
    for (const field of fields) field.disabled = !field.checked && selected.length >= maxLines
    submit.textContent = 'Show on graph (' + selected.length + ')'
    submit.disabled = !selected.length
  }
  query.form.onchange = (event) => {
    if (event.target.type !== 'checkbox') return
    const { checked, value } = event.target
    if (checked) selected.push(value)
    else selected.splice(selected.indexOf(value), 1)
    limit()
  }
  query.form.onsubmit = (event) => {
    event.preventDefault()
    event.stopPropagation()
    if (selected.length) showLifts(selected)
  }
  limit()
}

export function bindProgress() {
  bindChart($('.trend-plot'))
  const header = $('.lift-title')
  if (!header?.querySelector('.shift')) return
  let start
  header.ontouchstart = (event) => {
    start = event.touches.length === 1 ? event.touches[0] : null
  }
  header.ontouchend = (event) => {
    if (!start || event.touches.length) return
    const end = event.changedTouches[0]
    const dx = end.clientX - start.clientX
    if (Math.abs(dx) < 48 || Math.abs(dx) < 2 * Math.abs(end.clientY - start.clientY)) return
    if (event.cancelable) event.preventDefault()
    header.querySelector(`.shift[data-key="${dx < 0 ? 1 : -1}"]`).click()
  }
}
