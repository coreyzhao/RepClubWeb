import { library } from './catalog.js'
import {
  id,
  asDate,
  startWorkout,
  swap,
  updateProfile,
  changeWeight,
  saveRoutine,
  removeSet,
} from './model.js'
import { parseSet } from './validation.js'
import { finishSession, tally } from './rewards.js'
import { nextSet } from './goals.js'
import { goalActions, filterGoals, updateGoalFields } from './goalActions.js'
import * as goals from './goalViews.js'
import { collection, recap } from './trophies.js'
import { rankings } from './ranks.js'
import * as store from './storage.js'
import * as view from './views.js'
import * as insights from './insights.js'
import * as trends from './progress.js'
import * as forms from './forms.js'
import { $, button, dateLabel, matches, modal, error, confirmChange, confirmPending } from './ui.js'
import { renderStatus, backupActions, backupPage, welcome, importFile, pair } from './backups.js'

const app = $('#app')
const sheet = $('#sheet')
const nav = $('#tabs')
const log = store.current
const exercises = () => [...library, ...log().custom]
const exerciseById = (id) => exercises().find((exercise) => exercise.id === id)
const page = () => stack.at(-1)

let stack = [{ kind: 'Workout' }]
let tables
let rankedLog
let summary
let progress = {}
let drafts = {}
let busy = false

function workout(data) {
  const { workoutId } = page()
  return workoutId ? data.history.find((w) => w.id === workoutId) : data.active
}

const screens = {
  Workout: (data) => view.home(data, tally(data)),
  Goals: (data) => goals.goalsPage(data, tally(data), page().section ?? 'Targets'),
  'new-goal': goals.newGoal,
  'new-season': (data) => goals.seasonForm(data, tally(data)),
  season: (data) => goals.seasonPage(data, tally(data), page().key),
  History: view.historyPage,
  Progress: (data) => trends.progress(data, progress),
  'all-lifts': (data) => insights.allLifts(data, tally(data), progress.period),
  Ranks: (data) => insights.ranksPage(data, summary),
  Profile: (data) => insights.profilePage(data) + collection(tally(data), true),
  rank: (data) => insights.rankDetail(data, exerciseById(page().lift), summary.lifts.get(page().lift)),
  ladder: insights.ladder,
  weights: (data) => insights.weightPage(data.profile),
  backups: backupPage,
  routine: () => forms.routinePage(page().routine),
  picker: () => forms.pickerPage(page().picker),
  session: (data) => view.workout(data, workout(data), drafts),
}

function render() {
  const data = log()
  const { kind } = page()
  nav.hidden = !data || stack.length !== 1
  nav.innerHTML = nav.hidden ? '' : view.tabs(kind)
  if (!data) {
    app.innerHTML = welcome()
    renderStatus()
    return
  }
  if (rankedLog !== data && ['Ranks', 'rank'].includes(kind)) {
    summary = rankings(data, tables)
    rankedLog = data
  }
  app.innerHTML = screens[kind](data)
  if (kind === 'Progress') trends.bindProgress(chartSelection)
  if (kind === 'Ranks') renderRanks()
  if (kind === 'picker') renderChoices()
  if (kind === 'session') tick()
  renderStatus()
}

function root(kind = 'Workout', details = {}) {
  stack = [{ kind, ...details }]
  render()
  window.scrollTo(0, 0)
}

function go(kind, details = {}) {
  page().scroll = scrollY
  stack.push({ kind, ...details })
  render()
  window.scrollTo(0, 0)
}

function back() {
  if (stack.length === 1) return root()
  stack.pop()
  render()
  window.scrollTo(0, page().scroll ?? 0)
}

function tick() {
  const timer = $('[data-elapsed]')
  if (!timer || !log()?.active) return
  const seconds = Math.max(0, Math.floor((Date.now() - asDate(log().active.date)) / 1000))
  timer.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

function renderRanks() {
  const query = $('#rank-search').value
  $('.rank-intro').hidden = !!query
  const ranked = (exercise) => Number(!!summary.lifts.get(exercise.id)?.current)
  const rows = library.filter((e) => matches(e, query)).sort((a, b) => ranked(b) - ranked(a))
  $('#rank-list').innerHTML = insights.rankRows(rows, summary)
}

function renderChoices() {
  const { picker } = page()
  $('#choices').innerHTML = forms.choices(picker, exercises(), log().pinned)
  const count = picker.selected.length
  $('#selection').innerHTML = count
    ? button('add-selected', `${picker.verb} (${count})`, 'pill black wide')
    : ''
}

function pick(mode, index) {
  const { routine } = page()
  const { active } = log()
  const list = routine?.exercises ?? active?.movements.map((m) => m.exercise) ?? []
  const original = list[index]
  let note = 'Only this workout will change.'
  if (routine) note = 'Save the routine to change future workouts.'
  else if (original && active.movements[index].sets.length) {
    note = 'Your sets stay on the original lift. Its replacement appears above it.'
  }
  const verb = active ? 'Add to workout' : 'Start workout'
  go('picker', {
    picker: {
      mode,
      routine,
      index,
      original,
      note,
      verb: mode === 'library' ? verb : 'Add',
      query: '',
      filter: 'All',
      selected: [],
      used: list.map((e) => e.id),
    },
  })
}

async function acceptSelection(selected) {
  const { routine, index, original, mode } = page().picker
  if (routine) {
    if (original) routine.exercises[index] = selected[0]
    else routine.exercises.push(...selected)
  } else {
    await store.save((data) => {
      data.active ??= startWorkout()
      if (original) swap(data.active.movements, original.id, selected[0])
      else data.active.movements.push(...selected.map((exercise) => ({ exercise, sets: [] })))
    })
    if (original) delete drafts[original.id]
  }
  back()
  if (mode === 'library') go('session')
  if (!routine && original) $('#lift-' + index)?.scrollIntoView({ block: 'center' })
}

function toggle(list, key, pinFirst = false) {
  const index = list.indexOf(key)
  if (index >= 0) list.splice(index, 1)
  else if (pinFirst) list.unshift(key)
  else list.push(key)
}

async function start(routineId) {
  if (log().active) return go('session')
  await store.save((data) => {
    data.active = startWorkout(data.routines.find((r) => r.id === routineId))
  })
  drafts = {}
  go('session')
  if (!routineId) pick('add')
}

function removeLift(index) {
  const { routine } = page()
  if (routine) {
    routine.exercises.splice(index, 1)
    return render()
  }
  const { exercise, sets } = log().active.movements[index]
  const remove = async () => {
    await store.save((data) => data.active.movements.splice(index, 1))
    delete drafts[exercise.id]
    render()
  }
  if (!sets.length) return remove()
  confirmChange(
    `Remove ${exercise.name}?`,
    'This deletes its logged sets from this workout.',
    'Remove',
    remove
  )
}

function saveDraft(form) {
  const { exercise } = workout(log()).movements[form.dataset.index]
  drafts[exercise.id] = Object.fromEntries(new FormData(form))
}

function step(direction, button) {
  const input = button.closest('.counter').querySelector('input')
  const weight = input.name === 'pounds'
  const value = Number(input.value.replace(',', '.')) || 0
  const next = value + Number(direction) * (weight ? 5 : 1)
  input.value = Math.min(weight ? 3000 : 999, Math.max(weight ? 0 : 1, Math.round(next * 100) / 100))
  if (input.form.dataset.form === 'log') saveDraft(input.form)
}

function finish() {
  confirmChange(
    `Finish ${log().active.name}?`,
    'Only logged sets count toward your history, goals and XP.',
    'Save workout',
    async () => {
      const before = tally(log())
      const session = log().active
      let reached
      await store.save((data) => {
        reached = finishSession(data, before)
      })
      drafts = {}
      root()
      const after = tally(log())
      modal('Workout saved', recap(before, after, session, reached))
    }
  )
}

function discard() {
  const { workoutId } = page()
  const verb = workoutId ? 'Delete' : 'Discard'
  confirmChange(verb + ' workout?', 'This removes the workout and all of its sets.', verb, async () => {
    await store.save((data) => {
      if (workoutId) data.history = data.history.filter((w) => w.id !== workoutId)
      else delete data.active
    })
    drafts = {}
    back()
  })
}

function resetLogView() {
  drafts = {}
  progress = {}
  root()
}

function showLifts(ids, metric = 'Weight') {
  sheet.close()
  if (page().kind !== 'Progress') {
    progress = { ids, metric, period: progress.period }
    return root('Progress')
  }
  progress = { ...progress, ids, metric }
  render()
  if (scrollY > 0)
    window.scrollTo({
      top: 0,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
}

function chartSelection() {
  const scope = trends.workoutScope(log(), progress.group)
  const ids = trends.selectedLifts(scope.lifts, progress.ids, scope.group).map((l) => l.exercise.id)
  return { ...scope, ids }
}

const club = goalActions({ go, back, root, page, render })
const actions = {
  ...backupActions(resetLogView),
  ...club.actions,
  tab: (key) => root(key),
  back,
  close: () => sheet.close(),
  confirm: confirmPending,
  reload: () => location.reload(),
  backups: () => go('backups'),
  profile: () => root('Profile'),
  ranks: () => go('Ranks'),
  'rank-detail': (lift) => go('rank', { lift }),
  ladder: () => go('ladder'),
  'edit-profile': () => modal('Athlete profile', forms.profileForm(log().profile)),
  weights: () => go('weights'),
  weigh(key) {
    const entry = log().profile.weighIns?.find((w) => w.date === Number(key))
    modal('Log weight', forms.weightForm(key ? entry : null))
  },
  'delete-weight'(key) {
    const date = Number(key)
    confirmChange('Delete weight?', dateLabel(date), 'Delete', async () => {
      await store.save(({ profile }) => {
        profile.weighIns = profile.weighIns.filter((w) => w.date !== date)
        profile.weight = profile.weighIns.at(-1).pounds
      })
      render()
    })
  },
  'workout-filter'(group) {
    progress.group = group
    showLifts(undefined)
  },
  'all-lifts': () => go('all-lifts'),
  'compare-lift': (lift) => showLifts([lift]),
  'progress-lift': (lift) => showLifts([lift], '× BW'),
  'show-lift': (lift) => showLifts([lift]),
  'pick-lift': () => trends.openLifts(chartSelection(), false, showLifts),
  compare: () => trends.openLifts(chartSelection(), true, showLifts),
  'step-lift'(direction) {
    const { lifts, ids } = chartSelection()
    const index = lifts.findIndex((l) => l.exercise.id === ids[0])
    const next = lifts[(index + Number(direction) + lifts.length) % lifts.length]
    showLifts([next.exercise.id])
    $(`.shift[data-key="${direction}"]`)?.focus({ preventScroll: true })
  },
  'toggle-line'(lift) {
    const { ids, limit } = chartSelection()
    toggle(ids, lift)
    if (ids.length && ids.length <= limit) showLifts(ids)
  },
  range(key) {
    progress.range = key
    render()
    $('.ranges .on')?.focus({ preventScroll: true })
  },
  routine(key) {
    const routine = key
      ? structuredClone(log().routines.find((r) => r.id === key))
      : { id: id(), name: '', exercises: [], fresh: true }
    go('routine', { routine })
  },
  async 'save-routine'() {
    await store.save((data) => saveRoutine(data, page().routine))
    back()
  },
  'delete-routine'() {
    const { id } = page().routine
    confirmChange('Delete routine?', 'Your workout history stays intact.', 'Delete', async () => {
      await store.save((data) => {
        data.routines = data.routines.filter((r) => r.id !== id)
      })
      back()
    })
  },
  move(key) {
    const [from, delta] = key.split(':').map(Number)
    const { exercises } = page().routine
    exercises.splice(from + delta, 0, ...exercises.splice(from, 1))
    render()
  },
  library: () => pick('library'),
  custom() {
    const { query, filter } = page().picker
    modal('New exercise', forms.customForm(query, filter))
  },
  filter(key) {
    page().picker.filter = key
    for (const chip of document.querySelectorAll('.chips button')) {
      chip.setAttribute('aria-pressed', chip.dataset.key === key)
    }
    renderChoices()
    window.scrollTo(0, 0)
  },
  choose(key) {
    const { picker } = page()
    if (picker.original) return acceptSelection([exerciseById(key)])
    toggle(picker.selected, key)
    renderChoices()
  },
  async pin(key) {
    await store.save((data) => toggle(data.pinned, key, true))
    renderChoices()
  },
  'add-selected': () => acceptSelection(page().picker.selected.map(exerciseById)),
  swap: (key) => pick('swap', Number(key)),
  'add-lifts': () => pick('add'),
  quick: () => start(),
  start: (key) => start(key),
  resume: () => go('session'),
  'history-detail': (workoutId) => go('session', { workoutId }),
  rename: () => modal('Workout name', forms.renameForm(workout(log()).name)),
  'remove-lift': (key) => removeLift(Number(key)),
  'use-target'(key, button) {
    const current = log().active.movements.find((m) => m.exercise.id === key)
    const previous = tally(log()).lifts.get(key)?.entries.at(-1)?.movement.sets
    const form = button.closest('article').querySelector('form')
    const target = nextSet(current.exercise, previous?.[current.sets.length], previous)
    if (!target) return
    form.elements.pounds.value = target.pounds
    form.elements.reps.value = target.reps
    saveDraft(form)
  },
  step,
  'edit-set'(key) {
    const [index, set] = key.split(':').map(Number)
    const movement = workout(log()).movements[index]
    modal('Edit set', forms.editSetForm(movement, index, set))
  },
  async 'delete-set'(key) {
    const [index, set] = key.split(':').map(Number)
    await store.save((data) => removeSet(workout(data), index, set))
    sheet.close()
    render()
  },
  finish,
  discard,
}

async function submitSet(form, values) {
  const { index, set, form: action } = form.dataset
  const exercise = workout(log()).movements[index].exercise
  const entry = parseSet(values, exercise)
  await store.save((data) => {
    const { sets } = workout(data).movements[index]
    if (action === 'log') sets.push({ id: id(), ...entry })
    else Object.assign(sets[set], entry)
  })
  delete drafts[exercise.id]
  sheet.close()
  render()
  $('#lift-' + index)?.scrollIntoView({ block: 'nearest' })
}

async function createExercise(values) {
  const name = values.name.trim()
  if (!name) throw new Error('Enter an exercise name.')
  const duplicate = exercises().some(
    (e) => e.equipment === values.equipment && e.name.toLowerCase() === name.toLowerCase()
  )
  if (duplicate) throw new Error('This exercise is already in your library.')
  const exercise = { ...values, name, id: id() }
  await store.save((data) => data.custom.push(exercise))
  const { picker } = page()
  picker.query = ''
  picker.filter = 'All'
  picker.selected.push(exercise.id)
  sheet.close()
  render()
}

async function submitForm(form) {
  const values = Object.fromEntries(new FormData(form))
  if (Object.hasOwn(club.forms, form.dataset.form)) return club.forms[form.dataset.form](form, values)
  switch (form.dataset.form) {
    case 'pair':
      await pair(values.code)
      sheet.close()
      return root()
    case 'log':
    case 'edit':
      return submitSet(form, values)
    case 'custom':
      return createExercise(values)
    case 'rename':
      if (!values.name.trim()) throw new Error('Enter a name.')
      await store.save((data) => {
        workout(data).name = values.name.trim()
      })
      break
    case 'profile':
      await store.save((data) => updateProfile(data, values))
      break
    case 'weight':
      await store.save((data) => changeWeight(data.profile, values, form.dataset.key))
      break
    default:
      throw new Error('Unknown form.')
  }
  sheet.close()
  render()
}

async function run(work) {
  if (busy) return
  busy = true
  try {
    await work()
  } catch (err) {
    error(err)
  } finally {
    busy = false
  }
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-do]')
  if (!button) return
  const { do: action, key } = button.dataset
  if (Object.hasOwn(actions, action)) run(() => actions[action](key, button))
})
document.addEventListener('submit', (event) => {
  event.preventDefault()
  run(() => submitForm(event.target))
})
document.addEventListener('input', ({ target }) => {
  if (target.id === 'routine-name') page().routine.name = target.value
  if (target.id === 'goal-query') filterGoals(target.value)
  if (target.id === 'rank-search') renderRanks()
  if (target.id === 'exercise-search') {
    page().picker.query = target.value
    renderChoices()
  }
  if (target.form?.dataset.form === 'log') saveDraft(target.form)
})
document.addEventListener('change', ({ target }) => {
  if (target.id === 'goal-kind') updateGoalFields(target.form)
  if (target.id === 'progress-period') {
    progress.period = target.value
    render()
  }
  if (target.id === 'trend-metric') {
    progress.metric = target.value
    render()
  }
  if (target.id === 'file' && target.files[0]) {
    const file = target.files[0]
    target.value = ''
    run(() => importFile(file, resetLogView))
  }
})
document.addEventListener('focusin', ({ target }) => {
  if (target.hasAttribute('data-draft')) target.select()
})

setInterval(tick, 1000)
document.addEventListener('visibilitychange', () => {
  if (
    !document.hidden &&
    ['Workout', 'Goals', 'season'].includes(page().kind) &&
    log() &&
    !sheet.open &&
    !$('#goal-query')?.value
  )
    render()
})

async function load() {
  const [peers, gym] = await Promise.all(
    ['Benchmarks', 'GymStandards'].map(async (name) => {
      const response = await fetch('/' + name + '.json')
      if (!response.ok) throw new Error('Could not load offline standards.')
      return response.json()
    })
  )
  tables = { peers, gym }
  await store.startStorage(renderStatus)
  render()
  store.cacheApp().catch(() => {
    if (!navigator.serviceWorker?.controller) {
      if ($('#offline-ready')) $('#offline-ready').textContent = 'Offline files unavailable'
      error('Offline setup incomplete. Reopen with your Mac connected.')
    }
  })
}

load().catch((err) => {
  app.innerHTML = view.loadError(err.message)
})
