import { catalog, library } from './catalog.js'
import { maxEstimate, measure } from './model.js'

export const tiers = [
  { name: 'Iron', minimum: 0, multiple: 0 },
  { name: 'Bronze', minimum: 10, multiple: 0.5 },
  { name: 'Silver', minimum: 25, multiple: 0.75 },
  { name: 'Gold', minimum: 50, multiple: 1 },
  { name: 'Platinum', minimum: 75, multiple: 1.25 },
  { name: 'Emerald', minimum: 85, multiple: 1.4 },
  { name: 'Diamond', minimum: 90, multiple: 1.5 },
  { name: 'Master', minimum: 97, multiple: 1.75, lp: 0 },
  { name: 'Grandmaster', minimum: 99, multiple: 2, lp: 200 },
  { name: 'Challenger', minimum: 99.9, multiple: 2.25, lp: 500 },
]

const divisions = ['IV', 'III', 'II', 'I']
const peerLifts = new Set(['bench', 'squat', 'deadlift', 'snatch', 'cleanJerk', 'crossfitPullUp'])
const gymClasses = {
  M: [59, 66, 74, 83, 93, 105, 120],
  F: [47, 52, 57, 63, 69, 76, 84],
}
const percentiles = [10, 25, 50, 75, 90, 95, 99]

export function rank(value) {
  const index = tiers.findLastIndex((tier) => tier.minimum <= value)
  const tier = tiers[index]
  const next = tiers[index + 1]
  const divided = tier.lp == null
  const span = ((next?.minimum ?? 100) - tier.minimum) / (divided ? divisions.length : 1)
  const position = divided ? Math.floor((value - tier.minimum) / span) : 0
  const progress = (value - tier.minimum - position * span) / span
  const points = divided ? 100 : (next?.lp ?? 600) - tier.lp

  return {
    tier: tier.name,
    value,
    name: divided ? `${tier.name} ${divisions[position]}` : tier.name,
    lp: (tier.lp ?? 0) + Math.floor(progress * points + 1e-8),
    progress: next ? progress : 1,
    next: next ? tier.minimum + (position + 1) * span : null,
  }
}

function curve(loads, points) {
  return (value) => {
    const i = loads.findIndex((n) => n > value)
    if (i < 0) return 100
    const offset = (value - loads[i - 1]) / (loads[i] - loads[i - 1])
    return points[i - 1] + offset * (points[i] - points[i - 1])
  }
}

export function ageBand(age) {
  if (!(age >= 18 && age <= 90)) return null
  if (age < 25) return 18
  return Math.min(75, Math.floor(age / 5) * 5)
}

function ageLabel(band) {
  if (!band) return 'All adult ages'
  if (band === 18) return 'Ages 18 to 24'
  if (band === 75) return 'Ages 75 to 90'
  return `Ages ${band} to ${band + 4}`
}

function peerScale(profile, exercise, data) {
  const age = ageBand(profile.age)
  const weight = Math.floor(profile.weight / 10) * 10
  const rows = data.filter(
    (row) =>
      row.lift === exercise.id &&
      row.division === profile.division &&
      row.weight === weight &&
      (!row.height || Math.abs(profile.inches - row.height) <= 2)
  )
  for (const band of age ? [age, 0] : [0]) {
    const counts = rows.filter((row) => row.age === band).flatMap((row) => row.counts)
    const total = counts.reduce((sum, [, count]) => sum + count, 0)
    if (total < 30) continue
    return {
      type: 'Peer results',
      ages: ageLabel(band),
      total,
      ceiling: Math.max(...counts.map(([score]) => score)) + 1,
      rate(value) {
        const below = counts.reduce((sum, [score, count]) => sum + (score < value ? count : 0), 0)
        return (100 * below) / total
      },
    }
  }
}

function gymAgeLabel(decade) {
  if (!decade) return 'All ages'
  if (decade === 10) return 'Under 20'
  if (decade === 60) return 'Ages 60+'
  return `Ages ${decade} to ${decade + 9}`
}

function gymScale(profile, exercise, data) {
  const limits = gymClasses[profile.division]
  const kg = profile.weight * 0.45359237
  const band = (limits.find((n) => n >= kg) ?? limits.at(-1) + '+') + 'kg'
  const standard = data.find(
    (row) => row.lift === exercise.id && row.division === profile.division && row.band === band
  )
  if (!standard) return
  const decade = ageBand(profile.age) ? Math.min(60, Math.floor(profile.age / 10) * 10) : null
  const cached = profile.gymComparisons?.find(
    ({ lift, group }) =>
      lift === exercise.id &&
      group.division === profile.division &&
      group.band === band &&
      group.decade === decade
  )
  const ceiling = standard.loads.at(-1) * 1.1
  return {
    type: 'Gym standard',
    ages: gymAgeLabel(cached?.group.decade),
    band,
    total: cached?.sample ?? standard.sample,
    ceiling,
    rate: curve([0, ...standard.loads, ceiling], [0, ...(cached?.percentiles ?? percentiles), 100]),
  }
}

function gameScale(profile, exercise) {
  const multiplier = measure(exercise) === 'reps' ? 1 : profile.weight
  const gold = Math.max(1, Math.round(catalog[exercise.id].target * multiplier))
  const loads = tiers.map((tier) => tier.multiple * gold)
  return {
    type: 'Game target',
    gold,
    ceiling: loads.at(-1),
    rate: curve(
      loads,
      tiers.map((tier) => tier.minimum)
    ),
  }
}

function scale(profile, exercise, data) {
  const peers = peerLifts.has(exercise.id) ? peerScale(profile, exercise, data.peers) : null
  return peers ?? gymScale(profile, exercise, data.gym) ?? gameScale(profile, exercise)
}

export const repCap = (exercise) => (peerLifts.has(exercise.id) ? 10 : 20)

export function unit(exercise) {
  switch (measure(exercise)) {
    case 'reps':
      return 'reps'
    case 'total':
      return 'lb total score'
    default:
      return peerLifts.has(exercise.id) ? 'lb est. max' : 'lb score'
  }
}

function result(exercise, set, profile) {
  const type = measure(exercise)
  if (type === 'reps') return exercise.id === 'crossfitPullUp' && set.pounds ? 0 : set.reps
  const weight = set.pounds + (type === 'total' ? profile.weight : 0)
  return Math.round(maxEstimate(weight, Math.min(set.reps, repCap(exercise))))
}

function nextPromotion(scale, score, threshold) {
  if (threshold == null) return
  let low = score + 1
  let high = Math.ceil(scale.ceiling)
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (scale.rate(mid) >= threshold) high = mid
    else low = mid + 1
  }
  return { score: low, name: rank(scale.rate(low)).name }
}

export function rankings(log, data) {
  const lifts = new Map()
  if (!log.profile) return { lifts, count: 0 }

  const best = new Map()
  for (const workout of log.history) {
    for (const { exercise, sets } of workout.movements) {
      for (const set of sets) {
        const load = result(exercise, set, log.profile)
        if (load > (best.get(exercise.id) ?? 0)) best.set(exercise.id, load)
      }
    }
  }

  let total = 0
  let count = 0
  for (const exercise of library) {
    const info = scale(log.profile, exercise, data)
    const score = best.get(exercise.id)
    if (!score) {
      lifts.set(exercise.id, info)
      continue
    }
    const current = rank(info.rate(score))
    const promotion = nextPromotion(info, score, current.next)
    lifts.set(exercise.id, { ...info, score, current, promotion })
    total += current.value
    count++
  }
  return { lifts, count, overall: count ? rank(total / count) : null }
}
