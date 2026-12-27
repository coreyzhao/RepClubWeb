import { asDate, finishWorkout, relative } from './model.js'
import { activeSeason, automatic, bestSet, goalResult, seasonStats, stronger } from './goals.js'

export const points = { workout: 50, record: 10, badge: 50, level: 250 }

const collection = [
  ['debut', 'First session', 'Finish one workout.', 1, 'Dumbbell'],
  ['best', 'Personal best', 'Beat a previous best set.', 1, 'Arm'],
  ['target', 'On target', 'Hit a suggested lift goal in a later workout.', 1, 'Plate'],
  ['personal', 'Goal getter', 'Reach a personal or season target during a workout.', 1, 'Kettlebell'],
  [
    'sweep',
    'Clean sweep',
    'Reach your workout count and every selected lift goal in a season.',
    1,
    'Mascot',
  ],
  ['split', 'Full rotation', 'Finish Push, Pull, Chest & Back, Arms and Legs.', 5, 'Cable'],
  ['week', 'Hat trick', 'Train on three different days in a Sunday to Saturday week.', 3, 'Shoe'],
  ['ten', 'Double digits', 'Finish 10 workouts.', 10, 'Kettlebell'],
  ['variety', 'All rounder', 'Train 20 different exercises.', 20, 'Machine'],
  ['plate', 'First plate', 'Bench 135 lb with a barbell.', 135, 'Plate'],
  ['two', 'Two plates', 'Bench 225 lb with a barbell.', 225, 'Barbell'],
  ['squat', 'Three plates', 'Back squat 315 lb.', 315, 'Barbell'],
  ['relative', 'Pound for pound', 'Bench your bodyweight with a barbell.', 1, 'Arm'],
  ['pull', 'Gravity defied', 'Do 10 pull-ups in one set.', 10, 'Rings'],
  ['break', 'Breakthrough', 'Beat a personal best that stood for 30 days.', 30, 'Dumbbell'],
  ['century', 'Centurion', 'Finish 100 workouts.', 100, 'Shoe'],
]
const split = ['push', 'pull', 'chest & back', 'arms', 'legs']

export function tally(log) {
  const earned = new Map((log.awards ?? []).map((b) => [b.key, b.date]))
  const progress = new Map()
  const lifts = new Map()
  const sessions = []
  const routines = new Set(),
    days = new Map()
  const badges = collection.map(([key, name, description, total, art]) => ({
    key,
    name,
    description,
    total,
    art,
  }))
  const byKey = new Map(badges.map((b) => [b.key, b]))
  function credit(key, value, date) {
    progress.set(key, Math.max(progress.get(key) ?? 0, value))
    if (value >= byKey.get(key).total && !earned.has(key)) earned.set(key, date)
  }
  const history = [...log.history].sort((a, b) => a.finished - b.finished)
  let prs = 0
  for (const workout of history) {
    const date = workout.finished
    const records = [],
      hits = []
    const day = asDate(date)
    const weekday = day.getDay()
    day.setDate(day.getDate() - weekday)
    const week = day.toDateString()
    if (!days.has(week)) days.set(week, new Set())
    days.get(week).add(weekday)
    credit('week', days.get(week).size, date)
    const routine = (workout.routineName ?? workout.name).toLowerCase().trim()
    if (split.includes(routine)) routines.add(routine)
    credit('split', routines.size, date)

    for (const movement of workout.movements) {
      const { exercise, sets } = movement
      if (!sets.length) continue
      const key = exercise.id
      const lift = lifts.get(key) ?? { exercise, entries: [] }
      const best = bestSet(sets)
      const entry = { workout, movement }
      if (lift.best) {
        const suggested = automatic(exercise, lift.best)
        if (goalResult(suggested, [entry], log.profile).achieved != null) {
          hits.push(exercise)
          credit('target', 1, date)
        }
        if (stronger(best, lift.best) > 0) {
          records.push({ exercise, set: best, previous: lift.best })
          credit('best', 1, date)
          credit('break', Math.floor((date - lift.since) / 86400), date)
        }
      }
      if (!lift.best || stronger(best, lift.best) > 0) {
        lift.best = best
        lift.since = date
      }
      lift.last = date
      lift.entries.push(entry)
      lifts.set(key, lift)
      if (key === 'bench') {
        credit('plate', best.pounds, date)
        credit('two', best.pounds, date)
        credit('relative', relative(log.profile, workout, movement)?.ratio ?? 0, date)
      }
      if (key === 'squat') credit('squat', best.pounds, date)
      if (key === 'pullUp') credit('pull', Math.max(...sets.map((s) => s.reps)), date)
    }
    prs += records.length
    sessions.push({ id: workout.id, date, records, hits })
    credit('debut', sessions.length, date)
    credit('ten', sessions.length, date)
    credit('century', sessions.length, date)
    credit('variety', lifts.size, date)
  }
  for (const badge of badges) {
    badge.date = earned.get(badge.key)
    badge.value = badge.date != null ? badge.total : (progress.get(badge.key) ?? 0)
  }
  const unlocked = badges.filter((b) => b.date != null).sort((a, b) => b.date - a.date)
  const xp = sessions.length * points.workout + prs * points.record + unlocked.length * points.badge
  return { lifts, sessions, prs, badges, unlocked, xp, level: 1 + Math.floor(xp / points.level) }
}

export function keepAwards(log, stats) {
  if (stats.unlocked.length) log.awards = stats.unlocked.map(({ key, date }) => ({ key, date }))
}

export function finishSession(log, before = tally(log)) {
  finishWorkout(log)
  const workout = log.history[0]
  const date = workout.finished
  const season = activeSeason(log, date)
  const reached = new Set()
  function unlock(key) {
    log.awards ??= []
    if (!log.awards.some((b) => b.key === key)) log.awards.push({ key, date })
  }
  function checkGoals(scope) {
    for (const goal of scope?.goals ?? []) {
      const movement = workout.movements.find((m) => m.exercise.id === goal.lift)
      if (!movement) continue
      const entries = before.lifts.get(goal.lift)?.entries ?? []
      const prior =
        scope === season ? entries.filter((e) => e.workout.finished >= season.start) : entries
      if (goalResult(goal, prior, log.profile).achieved != null) continue
      if (goalResult(goal, [{ movement, workout }], log.profile).achieved != null)
        reached.add(movement.exercise.name)
    }
  }
  checkGoals(log)
  checkGoals(season)
  for (const goal of [log.workoutGoal, season]) {
    if (!goal || date < goal.start) continue
    const count = before.sessions.filter((s) => s.date >= goal.start).length
    if (count + 1 === goal.count) reached.add(goal.count === 1 ? '1 workout' : goal.count + ' workouts')
  }
  if (reached.size) unlock('personal')
  if (
    season &&
    reached.size &&
    seasonStats(log, tally(log), season).complete === season.goals.length + 1
  )
    unlock('sweep')
  return [...reached]
}
