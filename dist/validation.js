import { library, muscles, gear, experience } from './catalog.js'

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const between = (n, min, max) => Number.isFinite(n) && n >= min && n <= max
const validWeight = (n) => between(n, 50, 1000)
export const validDate = (n) => between(n, -4000000000, 12000000000)
export const validId = (value) => typeof value === 'string' && uuid.test(value)

function check(condition) {
  if (!condition) throw new Error('Invalid Rep Club backup or entry. Your saved log hasn’t changed.')
}

function unique(rows, key = (row) => row?.id) {
  return Array.isArray(rows) && new Set(rows.map(key)).size === rows.length
}

function named(row) {
  return validId(row?.id) && typeof row.name === 'string' && row.name.trim() && row.name.length <= 500
}

function validSet(set) {
  return between(set?.pounds, 0, 3000) && Number.isInteger(set.reps) && between(set.reps, 1, 999)
}

export function parseSet(values, exercise) {
  const input = values.pounds.trim()
  const pounds = Number(input.replace(',', '.'))
  const reps = Number(values.reps)
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(input) || !validSet({ pounds, reps })) {
    throw new Error('Enter a weight and a whole number of reps.')
  }
  if (pounds === 0 && exercise.equipment !== 'Bodyweight') {
    throw new Error('Enter the weight you lifted.')
  }
  return { pounds, reps }
}

function validateComparison(comparison) {
  const { lift, group, sample, percentiles } = comparison ?? {}
  check(typeof lift === 'string' && ['M', 'F'].includes(group?.division))
  check(typeof group.band === 'string' && Number.isInteger(group.decade))
  check(Number.isInteger(sample) && sample >= 100)
  check(Array.isArray(percentiles) && percentiles.length === 7)
  check(
    percentiles.every(
      (n, i) => Number.isInteger(n) && between(n, 0, 100) && (!i || n >= percentiles[i - 1])
    )
  )
  check(percentiles[0] < percentiles.at(-1))
}

function validateProfile(profile) {
  const { division, weight, inches, age, experience: training, weighIns = [], gymComparisons } = profile
  check(['M', 'F'].includes(division) && validWeight(weight))
  check(Number.isInteger(inches) && between(inches, 36, 100))
  check(age == null || (Number.isInteger(age) && between(age, 1, 120)))
  check(training == null || experience.includes(training))

  if (weighIns != null) {
    check(Array.isArray(weighIns))
    for (const [i, entry] of weighIns.entries()) {
      check(validDate(entry?.date) && validWeight(entry.pounds))
      check(!i || entry.date > weighIns[i - 1].date)
    }
    check(!weighIns.length || weighIns.at(-1).pounds === weight)
  }
  if (gymComparisons != null) {
    check(Array.isArray(gymComparisons))
    gymComparisons.forEach(validateComparison)
  }
}

function validateProgress(log, exercises) {
  function goals(rows) {
    check(unique(rows, (goal) => goal?.lift))
    for (const goal of rows) {
      const exercise = exercises.get(goal?.lift)
      check(exercise)
      if (goal.kind === 'relative') check(between(goal.ratio, 0.01, 20))
      else if (goal.kind === 'reps') check(Number.isInteger(goal.reps) && between(goal.reps, 1, 999))
      else
        check(
          goal.kind === 'set' &&
            validSet(goal) &&
            (goal.pounds > 0 || exercise.equipment === 'Bodyweight')
        )
    }
  }
  function countGoal(goal) {
    check(validDate(goal?.start) && Number.isInteger(goal.count) && between(goal.count, 1, 999))
  }
  if (log.goals !== undefined) goals(log.goals)
  if (log.workoutGoal !== undefined) countGoal(log.workoutGoal)
  if (log.awards !== undefined) {
    check(unique(log.awards, (b) => b?.key))
    for (const badge of log.awards)
      check(typeof badge?.key === 'string' && /^[a-z]{1,40}$/.test(badge.key) && validDate(badge.date))
  }
  if (log.seasons !== undefined) {
    check(unique(log.seasons))
    let latest = Infinity
    for (const season of log.seasons) {
      check(named(season) && Number.isInteger(season.weeks) && between(season.weeks, 1, 52))
      countGoal(season)
      check(validDate(season.end) && season.end > season.start && season.end <= latest)
      latest = season.start
      goals(season.goals)
    }
  }
}

export function validate(log) {
  check(log && (log.routineVersion == null || log.routineVersion === 2))
  check(unique(log.custom) && unique(log.routines) && unique(log.history))
  const exercises = new Map(library.map((item) => [item.id, item]))
  for (const item of log.custom) {
    check(named(item) && muscles.includes(item.muscle) && gear.includes(item.equipment))
    exercises.set(item.id, item)
  }
  function known(item) {
    const original = exercises.get(item?.id)
    return (
      original &&
      original.name === item.name &&
      original.muscle === item.muscle &&
      original.equipment === item.equipment
    )
  }
  check(unique(log.pinned, (key) => key) && log.pinned.every((key) => exercises.has(key)))
  for (const routine of log.routines) {
    check(named(routine) && unique(routine.exercises) && routine.exercises.every(known))
  }

  function validateWorkout(workout) {
    check(named(workout) && validDate(workout.date))
    check(workout.routineName == null || typeof workout.routineName === 'string')
    check(unique(workout.movements, (movement) => movement?.exercise?.id))
    for (const movement of workout.movements) {
      check(known(movement?.exercise) && unique(movement.sets))
      check(movement.sets.every((set) => validId(set?.id) && validSet(set)))
    }
  }
  if (log.active != null) {
    validateWorkout(log.active)
    check(log.active.finished == null && !log.history.some((workout) => workout?.id === log.active.id))
  }
  for (const workout of log.history) {
    validateWorkout(workout)
    check(validDate(workout.finished) && workout.movements.some((m) => m.sets.length))
  }
  if (log.profile != null) validateProfile(log.profile)
  validateProgress(log, exercises)
  return log
}
