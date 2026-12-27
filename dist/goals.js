import { asDate, id, measure, relative, timestamp } from './model.js'
import { parseSet } from './validation.js'

export function stronger(a, b) {
  return a.pounds - b.pounds || a.reps - b.reps
}

export function bestSet(sets) {
  return sets.reduce((best, set) => (!best || stronger(set, best) > 0 ? set : best), null)
}

export function nextSet(exercise, set, series = [set]) {
  if (!set) return null
  const { pounds, reps } = set
  if (exercise.equipment === 'Bodyweight') return { pounds, reps: Math.min(999, reps + 1) }
  const increase = exercise.equipment === 'Dumbbell' ? 2.5 : 5
  if (
    reps >= 12 &&
    pounds + increase <= 3000 &&
    series.every((s) => s.pounds !== pounds || s.reps >= 12)
  ) {
    return { pounds: Math.round((pounds + increase) * 100) / 100, reps: 8 }
  }
  return { pounds, reps: reps < 12 ? reps + 1 : reps }
}

export function automatic(exercise, best) {
  const set = nextSet(exercise, best)
  if (!set) return null
  if (!set.pounds) return { lift: exercise.id, kind: 'reps', reps: set.reps }
  return { lift: exercise.id, kind: 'set', ...set }
}

export function readGoal(exercise, values, profile) {
  const { kind } = values
  const lift = exercise.id
  if (kind === 'relative') {
    const ratio = Number(values.ratio.replace(',', '.'))
    if (!profile || measure(exercise) === 'reps') throw new Error('Add your weight in Profile first.')
    if (!(ratio >= 0.01 && ratio <= 20)) throw new Error('Enter a bodyweight multiple up to 20.')
    return { lift, kind, ratio }
  }
  if (kind === 'reps') {
    const reps = Number(values.reps)
    if (!Number.isInteger(reps) || reps < 1 || reps > 999) throw new Error('Enter 1 to 999 whole reps.')
    return { lift, kind, reps }
  }
  return { lift, kind: 'set', ...parseSet(values, exercise) }
}

export function goalResult(goal, entries, profile) {
  let progress = 0,
    best = null,
    achieved = null
  for (const { workout, movement } of entries) {
    if (!movement.sets.length) continue
    if (goal.kind === 'relative') {
      const value = relative(profile, workout, movement)
      if (!value) continue
      const fraction = value.ratio / goal.ratio
      if (fraction > progress) {
        best = value
        progress = fraction
      }
    } else {
      for (const set of movement.sets) {
        const load = goal.kind === 'set' && goal.pounds ? set.pounds / goal.pounds : 1
        const fraction = Math.min(load, set.reps / goal.reps)
        if (!best || fraction > progress || (fraction === progress && stronger(set, best) > 0)) {
          best = set
          progress = fraction
        }
      }
    }
    if (progress >= 1) achieved ??= workout.finished
  }
  return { goal, progress: Math.min(1, progress), best, achieved }
}

export function activeSeason(log, now = timestamp()) {
  return log.seasons?.find((s) => s.start <= now && now < s.end)
}

export function currentGoal(log, lift, now = timestamp()) {
  return (
    activeSeason(log, now)?.goals.find((g) => g.lift === lift) ?? log.goals?.find((g) => g.lift === lift)
  )
}

export function saveGoal(log, lift, goal, seasonId) {
  const scope = seasonId ? activeSeason(log) : log
  if (!scope || (seasonId && scope.id !== seasonId)) throw new Error('That season has ended.')
  scope.goals = (scope.goals ?? []).filter((g) => g.lift !== lift)
  if (goal) scope.goals.unshift(goal)
}

export function workoutCount(value) {
  const count = Number(value)
  if (!Number.isInteger(count) || count < 1 || count > 999) throw new Error('Choose 1 to 999 workouts.')
  return count
}

export function startSeason(log, fields, goals, now = timestamp()) {
  if (activeSeason(log, now)) throw new Error('Finish your current season first.')
  const name = fields.name.trim()
  const weeks = Number(fields.weeks)
  if (!name || name.length > 40) throw new Error('Name this season.')
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 52) throw new Error('Choose 1 to 52 weeks.')
  const end = asDate(now)
  end.setDate(end.getDate() + 7 * weeks)
  const season = {
    id: id(),
    name,
    start: now,
    end: timestamp(end),
    weeks,
    count: workoutCount(fields.count),
    goals: structuredClone(goals),
  }
  log.seasons ??= []
  log.seasons.unshift(season)
}

export function endSeason(log, key, now = timestamp()) {
  const season = activeSeason(log, now)
  if (season?.id !== key) throw new Error('That season has ended.')
  season.end = Math.max(now, season.start + 0.001)
}

export function seasonWeek(season, now = timestamp()) {
  const start = asDate(season.start)
  const date = asDate(now)
  const seconds = now - season.start + (start.getTimezoneOffset() - date.getTimezoneOffset()) * 60
  return Math.min(season.weeks, Math.max(1, 1 + Math.floor(seconds / 604800)))
}

export function plan(log, stats, now = timestamp()) {
  const season = activeSeason(log, now)
  const goals = new Map()
  function add(goal, source) {
    if (!goal || goals.has(goal.lift)) return
    const entries = stats.lifts.get(goal.lift)?.entries ?? []
    const eligible =
      source === 'Season' ? entries.filter((x) => x.workout.finished >= season.start) : entries
    goals.set(goal.lift, { ...goalResult(goal, eligible, log.profile), source })
  }
  season?.goals.forEach((goal) => add(goal, 'Season'))
  log.goals?.forEach((goal) => add(goal, 'Personal'))
  const recent = [...stats.lifts.values()].sort((a, b) => b.last - a.last)
  for (const { exercise, best } of recent) add(automatic(exercise, best), 'Auto')
  return goals
}

export function seasonStats(log, stats, season) {
  const during = (date) => date >= season.start && date < season.end
  const workouts = stats.sessions.filter((s) => during(s.date))
  const records = workouts.flatMap((w) => w.records)
  const badges = stats.badges.filter((b) => b.date != null && during(b.date))
  const goals = season.goals.map((goal) => {
    const entries = stats.lifts.get(goal.lift)?.entries ?? []
    return goalResult(
      goal,
      entries.filter((x) => during(x.workout.finished)),
      log.profile
    )
  })
  const complete =
    goals.filter((g) => g.achieved != null).length + Number(workouts.length >= season.count)
  return { count: workouts.length, records, badges, goals, complete }
}
