import { library, targets } from './catalog.js'
import { maxEstimate, measure } from './model.js'

export const tiers = [
  ['Iron',0], ['Bronze',10], ['Silver',25], ['Gold',50], ['Platinum',75],
  ['Emerald',85], ['Diamond',90], ['Master',97], ['Grandmaster',99], ['Challenger',99.9]
]
const divisions = ['IV','III','II','I']
const peerLifts = new Set(['bench','squat','deadlift','snatch','cleanJerk','crossfitPullUp'])

export function rank(value) {
  const i = tiers.findLastIndex(([,min]) => value >= min)
  const [tier, start] = tiers[i]
  const upper = tiers[i+1]?.[1] ?? 100
  const span = (upper - start) / (i >= 7 ? 1 : 4)
  const position = i >= 7 ? 0 : Math.floor((value - start) / span)
  const progress = (value - start - position * span) / span
  const [base, delta] = [[0,200],[200,300],[500,100]][i-7] ?? [0,100]
  return {
    tier, value, name: i >= 7 ? tier : tier + ' ' + divisions[position],
    lp: base + Math.floor(progress * delta + 1e-8),
    progress: i === 9 ? 1 : progress,
    next: i === 9 ? null : start + (position+1) * span
  }
}

function curve(loads, points) {
  return value => {
    const i = loads.findIndex(n => n > value)
    if (i < 0) return 100
    const offset = (value - loads[i-1]) / (loads[i] - loads[i-1])
    return points[i-1] + offset * (points[i] - points[i-1])
  }
}

export function ageBand(age) {
  return age >= 18 && age <= 90 ? (age < 25 ? 18 : Math.min(75, Math.floor(age/5)*5)) : null
}

function peerScale(profile, exercise, data) {
  const age = ageBand(profile.age)
  const rows = data.filter(row => row.lift === exercise.id && row.division === profile.division
    && row.weight === Math.floor(profile.weight / 10) * 10 && (!row.height || Math.abs(profile.inches - row.height) <= 2))
  for (const band of age ? [age,0] : [0]) {
    const counts = rows.filter(row => row.age === band).flatMap(row => row.counts)
    const total = counts.reduce((sum, [,n]) => sum+n, 0)
    if (total < 30) continue
    const ages = band ? 'Ages ' + band + ' to ' + (band === 18 ? 24 : band === 75 ? 90 : band+4) : 'All adult ages'
    return {
      type: 'Peer results', ages, total, ceiling: Math.max(...counts.map(([n]) => n))+1,
      rate: value => 100 * counts.reduce((sum,[s,n]) => sum + (s < value ? n : 0),0) / total
    }
  }
}

function scale(profile, exercise, data) {
  if (peerLifts.has(exercise.id)) {
    const peers = peerScale(profile, exercise, data.peers)
    if (peers) return peers
  }
  const limits = profile.division === 'M' ? [59,66,74,83,93,105,120] : [47,52,57,63,69,76,84]
  const band = (limits.find(n => n >= profile.weight * 0.45359237) ?? limits.at(-1)+'+') + 'kg'
  const standard = data.gym.find(row => row.lift === exercise.id && row.division === profile.division && row.band === band)
  if (standard) {
    const decade = ageBand(profile.age) ? Math.min(60, Math.floor(profile.age/10)*10) : null
    const cached = profile.gymComparisons?.find(g => g.lift === exercise.id && g.group.division === profile.division
      && g.group.band === band && g.group.decade === decade)
    const ages = !cached ? 'All ages' : decade === 10 ? 'Under 20' : decade === 60 ? 'Ages 60+' : 'Ages ' + decade + ' to ' + (decade+9)
    const ceiling = standard.loads.at(-1)*1.1
    return { type: 'Gym standard', ages, band, total: cached?.sample ?? standard.sample, ceiling,
      rate: curve([0, ...standard.loads, ceiling], [0,...(cached?.percentiles ?? [10,25,50,75,90,95,99]),100]) }
  }
  const gold = Math.max(1,Math.round(targets[exercise.id] * (measure(exercise) === 'reps' ? 1 : profile.weight)))
  return { type: 'Game target', gold, ceiling: gold*2.25,
    rate: curve([0,0.5,0.75,1,1.25,1.4,1.5,1.75,2,2.25].map(v => v*gold), tiers.map(t => t[1])) }
}

export const repCap = e => peerLifts.has(e.id) ? 10 : 20
export const unit = e => measure(e) === 'reps' ? 'reps' : measure(e) === 'total' ? 'lb total score' : peerLifts.has(e.id) ? 'lb est. max' : 'lb score'

function result(exercise, set, profile) {
  if (measure(exercise) === 'reps') return exercise.id === 'crossfitPullUp' && set.pounds ? 0 : set.reps
  const weight = set.pounds + (measure(exercise) === 'total' ? profile.weight : 0)
  return Math.round(maxEstimate(weight, Math.min(set.reps,repCap(exercise))))
}

export function rankings(log, data) {
  const lifts = new Map()
  const best = new Map()
  if (!log.profile) return { lifts, count: 0 }
  for (const workout of log.history) {
    for (const {exercise,sets} of workout.movements) {
      for (const set of sets) {
        const load = result(exercise,set,log.profile)
        if (load > (best.get(exercise.id) ?? 0)) best.set(exercise.id,load)
      }
    }
  }
  const values = []
  for (const exercise of library) {
    const info = scale(log.profile,exercise,data)
    const score = best.get(exercise.id)
    let current, promotion
    if (score) {
      current = rank(info.rate(score))
      values.push(current.value)
      if (current.next !== null) {
        let lo = score+1, hi = Math.ceil(info.ceiling)
        while (lo < hi) {
          const mid = Math.floor((lo+hi)/2)
          if (info.rate(mid) >= current.next) hi = mid
          else lo = mid+1
        }
        promotion = { score: lo, name: rank(info.rate(lo)).name }
      }
    }
    lifts.set(exercise.id, { ...info, score, current, promotion })
  }
  return { lifts, count: values.length, overall: values.length && rank(values.reduce((a,b) => a+b,0)/values.length) }
}
