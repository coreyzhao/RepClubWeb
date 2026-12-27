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
import { chart, sparkline, bindChart, seriesStyle } from './chart.js'

const maxLines = 4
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

export function workoutScope(log, key = '') {
  const groups = new Map()
  function groupFor(name) {
    const label = name.trim().replace(/\s+/g, ' ')
    const id = label.toLowerCase()
    if (!groups.has(id)) groups.set(id, { key: id, name: label, exercises: new Map() })
    return groups.get(id)
  }
  for (const routine of log.routines) {
    const group = groupFor(routine.name)
    for (const exercise of routine.exercises) group.exercises.set(exercise.id, exercise)
  }
  for (const workout of log.history) {
    const group = groupFor(workout.routineName?.trim() || workout.name)
    group.last = Math.max(group.last ?? -Infinity, workout.finished)
    for (const { exercise, sets } of workout.movements) {
      if (sets.length) group.exercises.set(exercise.id, exercise)
    }
  }
  const workouts = [...groups.values()].sort((a, b) =>
    a.last === b.last ? 0 : (b.last ?? -Infinity) - (a.last ?? -Infinity)
  )
  const active = groups.get(key)
  const all = trainingSeries(log)
  if (!active) return { workouts, lifts: all, missing: [], group: '', limit: maxLines }
  const logged = new Map(all.map((l) => [l.exercise.id, l]))
  const lifts = [],
    missing = []
  for (const exercise of active.exercises.values()) {
    const series = logged.get(exercise.id)
    if (series) lifts.push(series)
    else missing.push(exercise)
  }
  return { workouts, lifts, missing, group: active.key, limit: lifts.length }
}

export function selectedLifts(lifts, ids, group = '') {
  const selected = [...new Set(ids)]
    .map((id) => lifts.find((l) => l.exercise.id === id))
    .filter(Boolean)
    .slice(0, group ? lifts.length : maxLines)
  if (selected.length) return selected
  return group ? lifts : lifts.slice(0, 1)
}

export function chartData(log, lifts, state, now = timestamp()) {
  const season = activeSeason(log, now)
  const windows = Object.keys(ranges)
  if (season) windows.push('This season')
  const range = windows.includes(state.range) ? state.range : 'All'
  const start = range === 'This season' ? season.start : now - ranges[range] * 86400
  const selected = selectedLifts(lifts, state.ids, state.group)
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
  const hint =
    lines.some((l) => l.points.length) && lines.every((l) => l.points.length < 2)
      ? 'A line appears after two sessions for the same lift.'
      : 'Latest weights in range · Tap a lift to view it alone'
  return `<div class="legend">${lines
    .map(({ exercise, points, unit }, i) => {
      const last = points.at(-1)
      const label = exercise.name + ', ' + exercise.equipment
      return `<div class="line" ${seriesStyle(i)}>
    ${button('show-lift', `<span class="key"></span><span class="grow"><b>${esc(exercise.name)}</b><small>${exercise.equipment}</small></span><b>${last ? number(last.value) + ' ' + unit : 'No data'}</b>`, 'grow line', 'Show only ' + label, exercise.id)}
    ${button('toggle-line', icon('close'), 'round', 'Remove ' + label, exercise.id)}
   </div>`
    })
    .join('')}</div><small class="compare-hint">${hint}</small>`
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

function exerciseRows(lifts, ids, limit) {
  return lifts
    .map(({ exercise, sessions }) => {
      const i = ids.indexOf(exercise.id)
      const name = exercise.name + ', ' + exercise.equipment
      const key = exercise.id
      const value = number(sessions.at(-1).pounds) + ' lb'
      const toggle = i >= 0 ? 'Stop comparing ' + name : 'Compare ' + name
      const control =
        (i < 0 && ids.length < limit) || (i >= 0 && ids.length > 1)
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
      return `<div class="line quick-lift" ${i >= 0 ? seriesStyle(i) : ''}>${row}${control}</div>`
    })
    .join('')
}

function controls({ group, workouts }) {
  const chips = [{ key: '', name: 'All workouts' }, ...workouts].map(
    ({ key, name }) =>
      `<button type="button" class="pill" data-do="workout-filter" data-key="${esc(key)}" aria-pressed="${group === key}">${esc(name)}</button>`
  )
  return `<div class="workout-filter">
    <div class="chips" role="group" aria-label="Filter by workout">${chips.join('')}</div>
    <label class="search">${icon('search')}<input type="search" id="progress-search" enterkeyhint="search" placeholder="Search exercises" aria-label="Search exercises"></label>
    <div id="progress-results" hidden></div>
  </div>`
}

function untrained(exercises) {
  if (!exercises.length) return ''
  return `<section class="untrained"><h3>No sessions yet</h3>${exercises.map((e) => `<div class="row">${exerciseLabel(e)}</div>`).join('')}</section>`
}

export function progress(log, state = {}) {
  const scope = workoutScope(log, state.group)
  const { lifts, group, missing, limit } = scope
  const filters = controls(scope)
  if (!lifts.length) {
    const content = missing.length
      ? `<p class="hint">Finish a workout with one of these exercises to plot it.</p>${untrained(missing)}`
      : empty('No lifts yet', 'Finish a workout to graph your first session.', 'Dumbbell')
    return `<h1>Progress</h1>${filters}<div id="progress-body">${content}</div>`
  }
  const { lines, windows, range, metric, metrics } = chartData(log, lifts, { ...state, group })
  const solo = lines.length === 1
  const ids = lines.map((l) => l.exercise.id)
  const compare =
    lifts.length > 1
      ? button('compare', icon('plus') + (solo ? ' Compare' : ' Edit lifts'), 'pill outline')
      : ''
  const header = solo
    ? exerciseHeader(lines[0].exercise, lifts.length > 1) + headline(lines[0], metric, metrics)
    : `<div class="flex graph-caption"><b>${lines.length} exercises</b><small>Heaviest set · lb</small></div>`
  const remaining = solo ? lifts : lifts.filter((l) => !ids.includes(l.exercise.id))
  const list = button('all-lifts', 'All lifts', 'text')
  return `<div class="flex"><h1>Progress</h1>${compare}</div>
  ${filters}
  <div id="progress-body">
  <section class="card trends">
   ${header}
   ${chart(lines)}
   ${timeWindow(windows, range)}
   ${solo ? details(lines[0], metric) : legend(lines)}
  </section>
  ${remaining.length ? `<div class="flex section"><h2>${solo ? 'Exercises' : 'More exercises'}</h2>${list}</div>` : ''}
  ${exerciseRows(remaining, ids, limit)}
  ${untrained(missing)}
  ${remaining.length ? '' : button('all-lifts', 'View all lifts', 'text wide')}
  </div>`
}

function chooser(lifts, ids, compare, limit) {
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
   ${compare ? `<p class="hint">Choose up to ${limit} exercises to compare by weight.</p>` : ''}
   <label class="search">${icon('search')}<input type="search" id="lift-filter" placeholder="Name, equipment or muscle" aria-label="Search logged exercises"></label>
   <div class="lift-picker">${rows.join('')}<p hidden>No matching exercises.</p></div>
   ${compare ? '<button type="submit" class="pill black wide">Show on graph</button>' : ''}
 </form>`
}

export function openLifts({ lifts, ids, limit }, compare, showLifts) {
  modal(compare ? 'Compare exercises' : 'Choose exercise', chooser(lifts, ids, compare, limit))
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
  function updateLimit() {
    for (const field of fields) field.disabled = !field.checked && selected.length >= limit
    submit.textContent = 'Show on graph (' + selected.length + ')'
    submit.disabled = !selected.length
  }
  query.form.onchange = (event) => {
    if (event.target.type !== 'checkbox') return
    const { checked, value } = event.target
    if (checked) selected.push(value)
    else selected.splice(selected.indexOf(value), 1)
    updateLimit()
  }
  query.form.onsubmit = (event) => {
    event.preventDefault()
    event.stopPropagation()
    if (selected.length) showLifts(selected)
  }
  updateLimit()
}

export function bindProgress(selection) {
  const strip = $('.workout-filter .chips')
  const active = strip.querySelector('[aria-pressed="true"]')
  strip.scrollLeft = active.offsetLeft - strip.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2

  const search = $('#progress-search')
  const results = $('#progress-results')
  const body = $('#progress-body')
  let scope
  search.oninput = () => {
    const query = search.value.trim()
    results.hidden = !query
    body.hidden = !!query
    if (!query) return
    scope ??= selection()
    const { lifts, missing, ids, limit } = scope
    const found = lifts.filter((l) => matches(l.exercise, query))
    const pending = missing.filter((e) => matches(e, query))
    results.innerHTML =
      exerciseRows(found, ids, limit) + untrained(pending) ||
      '<p class="hint" role="status">No matching exercises.</p>'
  }
  search.onkeydown = (event) => {
    if (event.key === 'Enter' && search.value.trim()) {
      event.preventDefault()
      results.querySelector('button[data-do="show-lift"]')?.click()
    }
  }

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
