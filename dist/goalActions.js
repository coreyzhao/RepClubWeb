import * as store from './storage.js'
import { library } from './catalog.js'
import { timestamp } from './model.js'
import { plan, readGoal, saveGoal, workoutCount, startSeason, endSeason } from './goals.js'
import { tally } from './rewards.js'
import { badgeDetail, xpDetails } from './trophies.js'
import { countForm, goalForm, goalMatches } from './goalViews.js'
import { $, modal, confirmChange, toast } from './ui.js'

const log = store.current
const exercise = (key) => [...library, ...log().custom].find((e) => e.id === key)

export function filterGoals(query) {
  const results = $('#goal-results')
  const list = $('#targets')
  results.hidden = !!list && !query.trim()
  if (list) list.hidden = !results.hidden
  results.innerHTML = results.hidden ? '' : goalMatches(log(), query)
}

export function updateGoalFields(form) {
  const kind = form.elements.kind.value
  form.elements.pounds.closest('label').hidden = kind !== 'set'
  form.elements.reps.closest('label').hidden = kind === 'relative'
  form.elements.ratio.closest('label').hidden = kind !== 'relative'
  $('#goal-help').textContent = {
    set: 'Hit both numbers in one set. Choose 1 rep for a weight-only goal.',
    reps: 'Reach this many reps in a single set at any weight.',
    relative:
      'Use the weight on the day you trained. Pull-ups, chin-ups and dips include bodyweight. An asterisk marks an estimated ratio.',
  }[kind]
}

export function goalActions({ go, back, root, page, render }) {
  function showGoals(section) {
    $('#sheet').close()
    root('Goals', { section })
  }
  function refresh() {
    $('#sheet').close()
    if (page().kind === 'new-goal' && !page().inSeason) showGoals('Targets')
    else if (page().kind === 'new-goal') back()
    else render()
  }
  async function countChange(goal) {
    await store.save((data) => {
      if (goal) data.workoutGoal = goal
      else delete data.workoutGoal
    })
    refresh()
  }
  const actions = {
    goals: () => showGoals('Targets'),
    collection: () => showGoals('Badges'),
    'goal-section': showGoals,
    xp: () => modal('How XP works', xpDetails(tally(log()))),
    badge(key) {
      const badge = tally(log()).badges.find((b) => b.key === key)
      modal(badge.name, badgeDetail(badge))
    },
    'new-goal': () => go('new-goal', { inSeason: page().kind === 'season' }),
    goal(key) {
      modal('Lift goal', goalForm(log(), tally(log()), exercise(key)))
      const form = $('#goal-kind').form
      if (page().inSeason && form.elements.season) form.elements.season.checked = true
      updateGoalFields(form)
    },
    async 'clear-goal'(key) {
      const form = $('#goal-kind').form
      const season = form.elements.season?.disabled ? form.dataset.season : null
      await store.save((data) => saveGoal(data, key, null, season))
      refresh()
      toast(season ? 'Removed from season' : 'Automatic targets restored')
    },
    'count-goal': () => modal('Workout count', countForm(log().workoutGoal)),
    'clear-count': () => countChange(null),
    'restart-count': () =>
      countChange({ start: timestamp(), count: workoutCount($('#sheet form').elements.count.value) }),
    'new-season': () => go('new-season'),
    season: (key) => go('season', { key }),
    'end-season'(key) {
      confirmChange(
        'Finish season?',
        'Your recap will stay in past seasons. Your workout history and personal goals stay in place.',
        'Finish season',
        async () => {
          await store.save((data) => endSeason(data, key))
          render()
        }
      )
    },
  }
  const forms = {
    async goal(form, values) {
      const { lift, season } = form.dataset
      const target = readGoal(exercise(lift), values, log().profile)
      const scoped = form.elements.season?.checked
      await store.save((data) => saveGoal(data, lift, target, scoped ? season : null))
      refresh()
      toast(scoped ? 'Season goal saved' : 'Goal saved')
    },
    'workout-goal': (form, values) =>
      countChange({ start: log().workoutGoal?.start ?? timestamp(), count: workoutCount(values.count) }),
    async season(form, values) {
      const available = plan(log(), tally(log()))
      const goals = new FormData(form).getAll('lifts').map((key) => available.get(key).goal)
      await store.save((data) => startSeason(data, values, goals))
      showGoals('Seasons')
      toast('Season started')
    },
  }
  return { actions, forms }
}
