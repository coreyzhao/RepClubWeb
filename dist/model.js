import { library, routines, catalog } from './catalog.js'
import { validDate } from './validation.js'

const appleEpoch = Date.UTC(2001, 0, 1)
export const timestamp = (date = new Date()) => (date.getTime() - appleEpoch) / 1000
export const asDate = (value) => new Date(appleEpoch + value * 1000)
export const id = () => crypto.randomUUID().toUpperCase()
const byId = new Map(library.map((item) => [item.id, item]))
export const dayKey = (date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')

export function freshLog() {
  return {
    routineVersion: 2,
    routines: routines.map(([name, ids]) => ({
      id: id(),
      name,
      exercises: ids.map((key) => byId.get(key)),
    })),
    custom: [],
    pinned: [],
    history: [],
  }
}

export function startWorkout(routine) {
  return {
    id: id(),
    name: routine?.name ?? 'Quick workout',
    ...(routine && { routineName: routine.name }),
    date: timestamp(),
    movements: (routine?.exercises ?? []).map((exercise) => ({ exercise, sets: [] })),
  }
}

export function finishWorkout(log) {
  const workout = log.active
  workout.movements = workout.movements.filter((m) => m.sets.length)
  if (!workout.movements.length) throw new Error('Log a set first.')
  workout.finished = timestamp()
  log.history.unshift(workout)
  delete log.active
}

export function swap(movements, key, replacement) {
  const index = movements.findIndex((m) => m.exercise.id === key)
  if (index === -1 || movements.some((m) => m.exercise.id === replacement.id)) return
  movements.splice(index, movements[index].sets.length ? 0 : 1, { exercise: replacement, sets: [] })
}

export function alternatives(items, original, pinned) {
  const group = catalog[original.id]?.group
  const priority = (item) => {
    if (item.name === original.name) return 3
    if (group && catalog[item.id]?.group === group) return 2
    return pinned.includes(item.id) ? 1 : 0
  }
  return items.filter((e) => e.muscle === original.muscle).sort((a, b) => priority(b) - priority(a))
}

export function weigh(profile, pounds, day = dayKey(new Date())) {
  const localDay = new Date(day + 'T00:00:00')
  const date = timestamp(localDay)
  if (!validDate(date) || dayKey(localDay) !== day || day > dayKey(new Date()))
    throw new Error('Choose today or an earlier day.')
  const rows = (profile.weighIns ?? []).filter((w) => dayKey(asDate(w.date)) !== day)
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
  const record = profile.weighIns?.findLast((w) => w.date <= workout.date)
  const load = movement.sets.reduce((best, set) => Math.max(best, set.pounds), 0)
  const ratio =
    load / (record?.pounds ?? profile.weight) + (measure(movement.exercise) === 'total' ? 1 : 0)
  return { ratio, estimated: !record }
}

export function maxEstimate(pounds, reps) {
  return reps === 1 ? pounds : pounds * (1 + reps / 30)
}

export function updateProfile(log, fields) {
  const previous = log.profile
  const profile = {
    ...previous,
    division: fields.division,
    weight: Number(fields.weight),
    inches: Number(fields.feet) * 12 + Number(fields.inches),
    age: fields.age ? Number(fields.age) : null,
    experience: fields.experience === 'Not set' ? null : fields.experience,
  }
  if (previous?.weight !== profile.weight || !profile.weighIns?.length) weigh(profile, profile.weight)
  log.profile = profile
}

export function changeWeight(profile, fields, originalDate) {
  if (!profile.weighIns?.length && fields.day !== dayKey(new Date())) weigh(profile, profile.weight)
  if (originalDate) {
    profile.weighIns = profile.weighIns.filter((entry) => entry.date !== Number(originalDate))
  }
  weigh(profile, Number(fields.pounds), fields.day)
}

export function saveRoutine(log, draft) {
  const { id, exercises } = draft
  const name = draft.name.trim()
  if (!name || !exercises.length) throw new Error('Name your routine and add at least one exercise.')
  const record = { id, name, exercises }
  if (draft.fresh) {
    log.routines.push(record)
    return
  }
  const index = log.routines.findIndex((routine) => routine.id === id)
  if (index < 0) throw new Error('The routine is no longer in your log.')
  log.routines[index] = record
}

export function removeSet(workout, movementIndex, setIndex) {
  const sets = workout.movements[movementIndex].sets
  if (workout.finished && workout.movements.length === 1 && sets.length === 1) {
    throw new Error('Delete this workout instead of removing its only set.')
  }
  sets.splice(setIndex, 1)
  if (workout.finished && !sets.length) workout.movements.splice(movementIndex, 1)
}
