import { library, routines, catalog } from './catalog.js'

const epoch = Date.UTC(2001, 0, 1)
export const timestamp = (date = new Date()) => (date.getTime() - epoch) / 1000
export const asDate = value => new Date(epoch + value * 1000)
export const id = () => crypto.randomUUID().toUpperCase()
export const muscles = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Full body']
export const gear = ['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight', 'Kettlebell', 'Plate']
export const experience = ['Under a year', '1 to 2 years', '3 to 5 years', '6 to 10 years', 'Over 10 years']
const byId = new Map(library.map(item => [item.id, item]))
export const dayKey = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')

export function freshLog() {
  return {
    routineVersion: 2,
    routines: routines.map(([name, ids]) => ({ id: id(), name, exercises: ids.map(key => byId.get(key)) })),
    custom: [], pinned: [], history: []
  }
}

export function startWorkout(routine) {
  return {
    id: id(), name: routine?.name ?? 'Quick workout', date: timestamp(),
    movements: (routine?.exercises ?? []).map(exercise => ({ exercise, sets: [] }))
  }
}

export function finishWorkout(log) {
  const workout = log.active
  workout.movements = workout.movements.filter(m => m.sets.length)
  if (!workout.movements.length) throw new Error('Log a set first.')
  workout.finished = timestamp()
  log.history.unshift(workout)
  delete log.active
}

export function swap(movements, key, replacement) {
  const index = movements.findIndex(m => m.exercise.id === key)
  if (index === -1 || movements.some(m => m.exercise.id === replacement.id)) return
  movements.splice(index, movements[index].sets.length ? 0 : 1, { exercise: replacement, sets: [] })
}

export function alternatives(items, original, pinned) {
  const group = catalog[original.id]?.group
  const priority = item => {
    if (item.name === original.name) return 3
    if (group && catalog[item.id]?.group === group) return 2
    return pinned.includes(item.id) ? 1 : 0
  }
  return items.filter(e => e.muscle === original.muscle).sort((a,b) => priority(b) - priority(a))
}

export function weigh(profile, pounds, day = dayKey(new Date())) {
  const date = timestamp(new Date(day + 'T00:00:00'))
  if (!validDate(date) || day > dayKey(new Date())) throw new Error('Choose today or an earlier day.')
  const rows = (profile.weighIns ?? []).filter(w => dayKey(asDate(w.date)) !== day)
  rows.push({ date, pounds })
  profile.weighIns = rows.sort((a, b) => a.date - b.date)
  profile.weight = rows.at(-1).pounds
}

export function measure(exercise) {
  if (['dip', 'pullUp', 'chinUp'].includes(exercise.id)) return 'total'
  if (exercise.equipment === 'Bodyweight') return 'reps'
  return 'load'
}

export function relative(profile, workout, movement) {
  if (!profile || measure(movement.exercise) === 'reps' || !movement.sets.length) return null
  const record = profile.weighIns?.findLast(w => w.date <= workout.date)
  const load = Math.max(...movement.sets.map(s => s.pounds))
  const ratio = load / (record?.pounds ?? profile.weight) + (measure(movement.exercise) === 'total' ? 1 : 0)
  return { ratio, estimated: !record }
}

export function maxEstimate(pounds, reps) {
  return reps === 1 ? pounds : pounds * (1 + reps / 30)
}

const between = (n,min,max) => Number.isFinite(n) && n >= min && n <= max
const validDate = n => between(n, -4000000000, 12000000000)
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)
const named = row => typeof row?.name === 'string' && row.name.trim().length && row.name.length <= 500
const unique = (rows, key = row => row.id) => Array.isArray(rows) && new Set(rows.map(key)).size === rows.length
const identified = row => uuid(row?.id) && named(row)

export function validSet(set) {
  return between(set?.pounds, 0, 3000) && Number.isInteger(set.reps) && between(set.reps, 1, 999)
}

function validProfile(p) {
  const rows = p.weighIns ?? []
  return ['M','F'].includes(p.division) && between(p.weight,50,1000)
    && Number.isInteger(p.inches) && between(p.inches,36,100)
    && (p.age == null || (Number.isInteger(p.age) && between(p.age,1,120)))
    && (p.experience == null || experience.includes(p.experience))
    && Array.isArray(rows) && rows.every((w,i) => validDate(w.date) && between(w.pounds,50,1000)
      && (!i || w.date > rows[i-1].date)) && (!rows.length || rows.at(-1).pounds === p.weight)
    && (p.gymComparisons == null || Array.isArray(p.gymComparisons) && p.gymComparisons.every(g =>
      typeof g.lift === 'string' && ['M','F'].includes(g.group?.division)
      && typeof g.group.band === 'string' && Number.isInteger(g.group.decade)
      && Number.isInteger(g.sample) && g.sample >= 100 && Array.isArray(g.percentiles)
      && g.percentiles.length === 7 && g.percentiles.every((v,i,a) =>
        Number.isInteger(v) && between(v,0,100) && (!i || v >= a[i-1])) && g.percentiles[0] < g.percentiles[6]))
}

export function validate(log) {
  function require(ok) {
    if (!ok) throw new Error('Invalid Rep Club backup or entry. Your saved log hasn’t changed.')
  }
  require(log && (log.routineVersion == null || log.routineVersion === 2))
  require(unique(log.custom) && unique(log.routines) && unique(log.history))
  const allowed = new Map(byId)
  for (const item of log.custom) {
    require(identified(item) && muscles.includes(item.muscle) && gear.includes(item.equipment))
    allowed.set(item.id, item)
  }
  function known(item) {
    const original = allowed.get(item?.id)
    return original && ['name', 'muscle', 'equipment'].every(k => original[k] === item[k])
  }
  require(unique(log.pinned, key => key) && log.pinned.every(key => allowed.has(key)))
  for (const routine of log.routines) {
    require(identified(routine) && unique(routine.exercises) && routine.exercises.every(known))
  }
  for (const workout of [...log.history, ...(log.active ? [log.active] : [])]) {
    require(identified(workout) && validDate(workout.date) && unique(workout.movements, m => m.exercise.id))
    if (workout === log.active) require(workout.finished == null && !log.history.some(w => w.id === workout.id))
    else require(validDate(workout.finished) && workout.movements.some(m => m.sets.length))
    for (const m of workout.movements) {
      require(known(m.exercise) && unique(m.sets) && m.sets.every(set => uuid(set.id) && validSet(set)))
    }
  }
  require(log.profile == null || validProfile(log.profile))
  return log
}
