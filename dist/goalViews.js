import { library } from './catalog.js'
import { measure } from './model.js'
import { activeSeason, nextSet, plan, seasonStats, seasonWeek } from './goals.js'
import { points } from './rewards.js'
import { levelCard, collection, recordsList } from './trophies.js'
import { back, button, dateLabel, esc, icon, number, setLabel, exerciseLabel, matches } from './ui.js'
import { submit } from './forms.js'

const exercises = (log) => [...library, ...log.custom]
const getLift = (log, key) => exercises(log).find((e) => e.id === key)
const bar = (value, total = 1) =>
  `<progress class="track" max="${total}" value="${value}" aria-label="Goal progress"></progress>`
function label(goal) {
  if (goal.kind === 'relative') return `${number(goal.ratio)}× BW`
  return setLabel(goal)
}

function resultText(result) {
  const { goal, best, achieved } = result
  if (achieved != null) return 'Reached ' + dateLabel(achieved, false)
  if (!best) return 'No sets yet'
  if (goal.kind === 'relative') return `Best ${number(best.ratio)}× BW${best.estimated ? '*' : ''}`
  return 'Best ' + (goal.kind === 'reps' ? best.reps + ' reps' : setLabel(best))
}

function goalRow(log, result, editable = true) {
  const { goal, progress, achieved } = result
  const exercise = getLift(log, goal.lift)
  const title = esc(exercise.name)
  const percent = achieved != null ? 'Reached' : Math.floor(100 * progress) + '%'
  const body = `<span class="flex"><b>${title}</b><small>${exercise.equipment}</small></span>
   <span class="flex goal-value"><strong>${label(goal)}</strong><b>${percent}${achieved != null ? icon('check') : ''}</b></span>
   ${bar(progress)}
   <small>${resultText(result)}</small>`
  const cls = 'goal-row wide' + (achieved != null ? ' reached' : '')
  return editable
    ? button('goal', body, cls, 'Edit ' + exercise.name + ', ' + exercise.equipment + ' goal', goal.lift)
    : `<div class="${cls}">${body}</div>`
}

export function dashboard(log, stats) {
  const season = activeSeason(log)
  let focus = ''
  if (season) {
    const report = seasonStats(log, stats, season)
    focus = button(
      'season',
      `<span class="grow"><b>${esc(season.name)}</b><small>Week ${seasonWeek(season)} of ${season.weeks} · ${report.complete}/${season.goals.length + 1} ${season.goals.length ? 'goals' : 'goal'}</small></span>${icon('trophy')}`,
      'line wide focus',
      'Current season',
      season.id
    )
  } else if (log.workoutGoal) {
    focus = countCard(log)
  } else {
    const results = Array.from(plan(log, stats).values())
    const goal = results.find((g) => g.achieved == null) ?? results[0]
    if (goal) {
      const e = getLift(log, goal.goal.lift)
      focus = button(
        'goals',
        `<span class="grow"><small>${goal.source === 'Auto' ? 'Next target' : 'My goal'} · ${e.equipment}</small><b>${esc(e.name)}</b></span><b>${label(goal.goal)}</b>`,
        'line wide focus',
        'View goals'
      )
    }
  }
  return `<section class="dashboard">${levelCard(stats)}${focus}</section>`
}

export function coaching(exercise, previous, sets, custom) {
  const next = nextSet(exercise, previous[sets.length], previous)
  const goal = custom
    ? (custom.achieved != null ? 'Reached' : custom.source === 'Auto' ? 'Next' : 'Goal') +
      ' · ' +
      label(custom.goal)
    : 'Set a goal'
  const action = next
    ? button(
        'use-target',
        'Try ' + setLabel(next),
        'pill compact',
        'Use ' + setLabel(next) + ' for ' + exercise.name,
        exercise.id
      )
    : ''
  return `<div class="flex coaching">${button('goal', goal, 'text', 'Edit ' + exercise.name + ' goal', exercise.id)}${action}</div>`
}

function countCard(log) {
  const { start, count } = log.workoutGoal
  const done = log.history.filter((w) => w.finished >= start).length
  return button(
    'count-goal',
    `<span class="grow"><b>${done} / ${count} ${count === 1 ? 'workout' : 'workouts'}</b><small>${done >= count ? 'Reached · ' : ''}Since ${dateLabel(start)}</small></span>${icon(done >= count ? 'check' : 'calendar')}`,
    'line wide focus',
    'Edit workout goal'
  )
}

function search(initial = '') {
  return `<label class="search">${icon('search')}<input type="search" id="goal-query" placeholder="Find any exercise" aria-label="Find an exercise for a goal"></label><div id="goal-results" ${initial ? '' : 'hidden'}>${initial}</div>`
}

export function goalMatches(log, query) {
  const found = exercises(log).filter((e) => matches(e, query))
  return (
    found
      .map((e) =>
        button(
          'goal',
          exerciseLabel(e) + icon('plus'),
          'row wide',
          'Set goal for ' + e.name + ', ' + e.equipment,
          e.id
        )
      )
      .join('') || '<p class="hint">No matching exercises.</p>'
  )
}

function targetsPage(log, stats) {
  const goals = Array.from(plan(log, stats).values())
  const fixed = goals.filter((g) => g.source !== 'Auto')
  const suggested = goals.filter((g) => g.source === 'Auto')
  const season = activeSeason(log)
  return `${search()}
 <div id="targets">
 ${season ? seasonCard(log, stats, season) : ''}
 ${log.workoutGoal ? countCard(log) : ''}
 ${fixed.length ? '<h2 class="section">My goals</h2>' + fixed.map((r) => goalRow(log, r)).join('') : ''}
 <details class="rules"><summary>How targets work</summary>
 <p>Each lift gets a target after your first workout. Add one rep to your heaviest set. At 12 reps, try 8 reps with 5 lb more, or 2.5 lb more per dumbbell. Bodyweight goals add a rep instead.</p>
 <p>Both weight and reps must come from one set. The bar shows the smaller fraction of the two. Personal bests use your full history. Season goals count only sets finished in that season.</p>
 <p>Tap a target to change it. During a workout, Try fills in the next suggested set based on last time. You can adjust it before logging.</p></details>
 ${suggested.length ? '<h2 class="section">Next targets</h2>' + suggested.map((r) => goalRow(log, r)).join('') : !fixed.length ? '<p class="hint">Finish a workout to see automatic targets, or choose a lift above.</p>' : ''}
 </div>`
}

export function goalsPage(log, stats, tab) {
  const sections = ['Targets', 'Badges', 'Seasons']
  const tabs = sections
    .map((name) => button('goal-section', name, name === tab ? 'on' : '', name, name))
    .join('')
  const content =
    tab === 'Badges'
      ? collection(stats)
      : tab === 'Seasons'
        ? seasonsPage(log, stats)
        : targetsPage(log, stats)
  return `<div class="flex"><h1>Goals</h1>${button('new-goal', icon('plus') + ' New', 'pill outline', 'New goal')}</div>
 ${levelCard(stats)}
 <div class="segments goal-tabs">${tabs}</div>${content}`
}

export function newGoal(log) {
  return (
    back('New goal') +
    button(
      'count-goal',
      icon('calendar') + (log.workoutGoal ? ' Edit workout count' : ' Workout count'),
      'pill outline wide'
    ) +
    `<h2 class="section">Choose a lift</h2>${search(goalMatches(log, ''))}`
  )
}

const input = (name, title, value, mode = 'numeric') =>
  `<label class="field"><span>${title}</span><input name="${name}" inputmode="${mode}" value="${esc(value)}"></label>`
export function goalForm(log, stats, exercise) {
  const season = activeSeason(log)
  const result = plan(log, stats).get(exercise.id)
  const goal = result?.goal
  const inSeason = result?.source === 'Season'
  const kind = goal?.kind ?? (exercise.equipment === 'Bodyweight' ? 'reps' : 'set')
  const types = [
    ['set', 'Weight & reps'],
    ['reps', 'Reps only'],
  ]
  if (log.profile && measure(exercise) !== 'reps') types.push(['relative', 'Bodyweight ×'])
  const weight =
    exercise.equipment === 'Dumbbell'
      ? 'Lb each'
      : exercise.equipment === 'Bodyweight'
        ? 'Added lb'
        : exercise.id === 'singlePushdown'
          ? 'Lb per arm'
          : 'Weight (lb)'
  const best = stats.lifts.get(exercise.id)?.best
  const clear = inSeason
    ? 'Remove from season'
    : result?.source === 'Personal'
      ? 'Use automatic target'
      : ''
  return `<form data-form="goal" data-lift="${exercise.id}" data-season="${season?.id ?? ''}">
 <div class="row">${exerciseLabel(exercise)}</div>
 ${best ? `<p class="hint">Best set · ${setLabel(best)}${result?.source === 'Auto' ? ' · Automatic target' : ''}</p>` : ''}
 <label class="field">Target<select name="kind" id="goal-kind">${types.map(([value, text]) => `<option value="${value}" ${kind === value ? 'selected' : ''}>${text}</option>`).join('')}</select></label>
 ${input('pounds', weight, goal?.pounds ?? best?.pounds ?? (exercise.equipment === 'Bodyweight' ? 0 : ''), 'decimal')}
 ${input('reps', 'Reps', goal?.reps ?? 8)}
 ${input('ratio', '× bodyweight', goal?.ratio ?? 1, 'decimal')}
 <p class="hint" id="goal-help"></p>
 ${season ? `<label class="row"><input type="checkbox" name="season" ${inSeason ? 'checked disabled' : ''}>${inSeason ? 'Season goal' : 'Track in'} · ${esc(season.name)}</label>` : ''}
 ${submit(inSeason ? 'Save season goal' : 'Save goal')}
 ${clear ? button('clear-goal', clear, 'text wide', '', exercise.id) : ''}</form>`
}

export function countForm(goal) {
  return `<form data-form="workout-goal">${input('count', 'Workouts', goal?.count ?? 10)}
 <p class="hint">${goal ? 'Counting workouts since ' + dateLabel(goal.start) + '.' : 'Count workouts finished from now on, with no deadline.'}</p>
 ${submit('Save workout goal')}${goal ? button('restart-count', 'Start again from today', 'text wide') + button('clear-count', 'Remove goal', 'text wide danger') : ''}</form>`
}

function seasonCard(log, stats, season) {
  const result = seasonStats(log, stats, season)
  const current = season.id === activeSeason(log)?.id
  return button(
    'season',
    `<span class="eyebrow">${current ? 'Week ' + seasonWeek(season) + ' of ' + season.weeks : 'Season recap'}</span><strong>${esc(season.name)}</strong>
 <small>${dateLabel(season.start, false)} to ${dateLabel(season.end)} · ${result.complete}/${season.goals.length + 1} ${season.goals.length ? 'goals' : 'goal'}</small>
 ${bar(result.count, season.count)} <small>${result.count} / ${season.count} ${season.count === 1 ? 'workout' : 'workouts'}</small>`,
    'card wide season-card',
    'Open ' + season.name,
    season.id
  )
}
function seasonsPage(log, stats) {
  const current = activeSeason(log)
  const past = (log.seasons ?? []).filter((s) => s !== current)
  return `${current ? seasonCard(log, stats, current) : `<section class="card season-intro"><div class="eyebrow">Optional seasons</div><h2>Pick your finish line</h2><p>Choose a workout count and a few lift targets. Get a recap when the season ends. Your regular goals stay in place.</p>${button('new-season', 'Create season', 'pill black wide')}</section>`}
 ${past.length ? '<h2 class="section">Past seasons</h2>' + past.map((s) => seasonCard(log, stats, s)).join('') : ''}`
}

export function seasonForm(log, stats) {
  const goals = Array.from(plan(log, stats).values())
  return (
    back('Create season') +
    `<form data-form="season">
 <label class="field">Name<input name="name" value="Season ${(log.seasons?.length ?? 0) + 1}" required maxlength="40"></label>
 ${input('weeks', 'Weeks', 8)}${input('count', 'Workout target', 24)}
 <h2 class="section">Lift targets</h2>
 <p class="hint">Choose any to keep fixed for this season. Only new workouts count. You can add or edit goals later.</p>
 ${goals.map(({ goal }) => `<label class="row"><input type="checkbox" name="lifts" value="${goal.lift}">${exerciseLabel(getLift(log, goal.lift))}<b>${label(goal)}</b></label>`).join('')}
 ${submit('Start season')}</form>`
  )
}

export function seasonPage(log, stats, key) {
  const season = log.seasons.find((s) => s.id === key)
  const current = season === activeSeason(log)
  const { count, goals, complete, records, badges } = seasonStats(log, stats, season)
  const xp = count * points.workout + records.length * points.record + badges.length * points.badge
  return (
    back(current ? 'Active season' : 'Season recap') +
    `<h1>${esc(season.name)}</h1>
 <section class="card">
 <p class="eyebrow">${current ? 'Week ' + seasonWeek(season) + ' of ' + season.weeks : 'Completed'} · ${dateLabel(season.start, false)} to ${dateLabel(season.end, false)}</p>
 <div class="stat"><b class="display">${count} / ${season.count}</b> ${season.count === 1 ? 'workout' : 'workouts'}</div>
 ${bar(count, season.count)}
 <p>${complete} / ${goals.length + 1} ${goals.length ? 'goals' : 'goal'} · ${records.length} ${records.length === 1 ? 'PR' : 'PRs'} · ${xp} XP</p></section>
 <div class="flex section"><h2>Lift targets</h2>${current ? button('new-goal', 'Add goal', 'text') : ''}</div>
 ${goals.map((r) => goalRow(log, r, current)).join('') || '<p class="hint">Workout count only</p>'}
 <h2 class="section">Badges earned</h2>${badges.map((b) => button('badge', icon('trophy') + b.name, 'row wide', '', b.key)).join('') || '<p class="hint">No new badges this season.</p>'}
 <h2 class="section">Personal records</h2>${recordsList(records) || '<p class="hint">No new records this season.</p>'}
 ${current ? button('end-season', 'Finish season early', 'text wide danger', '', key) : ''}`
  )
}
