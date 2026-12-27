import { library } from './catalog.js'
import { activeSeason, bestSet } from './goals.js'
import { measure, maxEstimate, relative, timestamp } from './model.js'
import { tiers, unit, repCap } from './ranks.js'
import {
  art,
  badge,
  back,
  button,
  icon,
  esc,
  meter,
  dateLabel,
  number,
  rating,
  setLabel,
  plot,
  exerciseLabel,
  empty,
} from './ui.js'

export function overall(summary, profile) {
  const r = summary.overall
  if (!r)
    return `${badge(null)}<span class="grow"><strong>Overall rank</strong><small>${profile ? 'Finish a ranked lift to qualify' : 'Set up your profile'}</small></span>`
  return `${badge(r)}<span class="grow"><span class="flex fine"><b>Overall rank</b><span>${summary.count} of ${library.length} lifts</span></span>
  <span class="flex"><strong>${r.name}</strong><b class="gold">${r.lp} LP</b></span>${meter(r)}</span>`
}

function sessionValue(sets, metric, strength) {
  switch (metric) {
    case '× BW':
      return strength?.ratio
    case 'Est. max': {
      const estimates = sets
        .filter((set) => set.reps <= 10)
        .map((set) => Math.round(maxEstimate(set.pounds, set.reps)))
      return Math.max(0, ...estimates) || null
    }
    case 'Reps':
      return Math.max(...sets.map((set) => set.reps))
    default:
      return Math.max(...sets.map((set) => set.pounds))
  }
}

function comparisonPeriod(log, period) {
  const season = activeSeason(log)
  const periods = new Map([
    ['First session', -Infinity],
    ['30 days', timestamp() - 30 * 86400],
    ['90 days', timestamp() - 90 * 86400],
  ])
  if (season) periods.set('This season', season.start)
  const options = [...periods.keys()]
    .map((name) => `<option ${name === period ? 'selected' : ''}>${name}</option>`)
    .join('')
  const selector = `<label class="flex"><b>Compare from</b><select id="progress-period">${options}</select></label>`
  return { since: periods.get(period) ?? -Infinity, selector }
}

function setChange(first, last) {
  const weight = last.pounds - first.pounds
  const reps = last.reps - first.reps
  if (weight && reps) return ''
  if (!weight && !reps) return 'Matched'
  const delta = weight || reps
  return (
    (delta > 0 ? '+' : '') + number(delta) + (weight ? ' lb' : Math.abs(reps) === 1 ? ' rep' : ' reps')
  )
}

export function allLifts(log, stats, period) {
  const { since, selector } = comparisonPeriod(log, period)
  const rows = [...stats.lifts.values()]
    .sort((a, b) => b.last - a.last)
    .map(({ exercise, entries }) => {
      const first = entries.findLast((item) => item.workout.finished <= since) ?? entries[0]
      const last = entries.at(-1)
      const a = bestSet(first.movement.sets)
      const b = bestSet(last.movement.sets)
      const summary =
        first === last ? setLabel(b) + ' · No comparison yet' : setLabel(a) + ' → ' + setLabel(b)
      const change = first === last ? '' : setChange(a, b)
      return button(
        'compare-lift',
        `<span class="grow"><b>${esc(exercise.name)}</b><small>${exercise.equipment} · ${dateLabel(last.workout.finished, false)}</small><span class="comparison">${summary}</span></span><b>${change}</b>`,
        'row wide',
        '',
        exercise.id
      )
    })
    .join('')
  return (
    back('All lifts') +
    selector +
    `<p class="hint">Heaviest set then and now. A change is shown when either weight or reps stayed the same. Tap a lift for its full trend.</p>${rows}`
  )
}

function comparison(log, points, period, units) {
  if (!points.length) return ''
  const { since, selector } = comparisonPeriod(log, period)
  const baseline = points.findLast((p) => p.finished <= since) ?? points[0]
  const last = points.at(-1)
  const delta = last.value - baseline.value
  const percent = baseline.value > 0 ? ' (' + number((delta * 100) / baseline.value) + '%)' : ''
  return `<div class="evolution">
    ${selector}
    ${
      last !== baseline
        ? `<div class="flex"><div>${number(baseline.value)} → ${number(last.value)} ${units}</div><b>${delta > 0 ? '+' : ''}${number(delta)}${percent}</b></div>
      <small>${dateLabel(baseline.date, false)} to ${dateLabel(last.date, false)}</small>`
        : '<small>Log another session to compare this period.</small>'
    }
    </div>`
}

export function progress(log, selected, metric, period) {
  const heading = '<h1>Progress</h1>'
  const items = new Map(log.history.flatMap((w) => w.movements.map((m) => [m.exercise.id, m.exercise])))
  if (!items.size)
    return (
      heading + empty('No lifts yet', 'Finish a workout to see your first personal best.', 'Dumbbell')
    )
  const e = items.get(selected) ?? items.values().next().value
  const bodyweight = e.equipment === 'Bodyweight'
  const modes = ['Weight', 'Reps']
  if (!bodyweight) modes.push('Est. max')
  if (measure(e) !== 'reps' && log.profile) modes.push('× BW')
  if (!modes.includes(metric)) metric = bodyweight ? 'Reps' : 'Weight'
  const sessions = log.history.flatMap((w) => {
    const m = w.movements.find((m) => m.exercise.id === e.id)
    if (!m?.sets.length) return []
    const rel = relative(log.profile, w, m)
    const value = sessionValue(m.sets, metric, rel)
    return [{ date: w.date, finished: w.finished, value, sets: m.sets, rel }]
  })
  const points = sessions.filter((s) => s.value != null).sort((a, b) => a.date - b.date)
  const units = {
    '× BW': '× bodyweight',
    Reps: 'reps',
    Weight: bodyweight ? 'lb added' : 'lb',
    'Est. max': 'lb',
  }[metric]
  const choices = Array.from(items.values(), (item) => {
    const selected = item.id === e.id ? 'selected' : ''
    return `<option value="${item.id}" ${selected}>${esc(item.name)} · ${item.equipment}</option>`
  })
  const segments = modes.map((mode) => button('metric', mode, metric === mode ? 'on' : '', mode, mode))
  const best = points.reduce((high, point) => Math.max(high, point.value), 0)
  const trend = points.length
    ? `
    <p class="eyebrow">Personal best</p>
    <div class="stat"><b class="display">${number(best)}</b> ${units}</div>
    ${plot(points, units)}
    ${comparison(log, points, period, units)}`
    : ''
  const rows = sessions.map(({ date, sets, rel }) => {
    const ratio =
      metric === '× BW' && rel ? `<b>${number(rel.ratio)}×${rel.estimated ? '*' : ''}</b>` : ''
    return `<div class="row">
      <div class="grow"><b>${dateLabel(date)}</b><small>${sets.map(setLabel).join(' · ')}</small></div>
      ${ratio}
    </div>`
  })

  return `<div class="flex">${heading}${button('all-lifts', 'All lifts', 'pill outline')}</div>
    <label class="card line select-lift">
      ${exerciseLabel(e)}${icon('down')}
      <select id="progress-choice" aria-label="Exercise">${choices.join('')}</select>
    </label>
    <div class="card">
      <div class="segments">${segments.join('')}</div>
      ${trend}
      ${metric === 'Est. max' ? '<p class="hint">Uses sets of 1 to 10 reps. A single counts at the actual load.</p>' : ''}
      ${metric === '× BW' ? '<p class="hint">Heaviest load divided by your weight that day. An asterisk marks earlier sessions using current weight.</p>' : ''}
    </div>
    ${button('goal', 'Set or edit goal', 'pill outline wide', 'Edit lift goal', e.id)}
    <h2 class="section">Sessions</h2>
    ${rows.join('')}`
}

export function weightPage(p) {
  return (
    back('Weight history', button('weigh', icon('plus'), 'round', 'Log weight')) +
    (p.weighIns ?? [])
      .slice()
      .reverse()
      .map(
        (w) => `<div class="row">
      ${button('weigh', dateLabel(w.date) + '<strong>' + number(w.pounds) + ' lb</strong>', 'flex grow', 'Edit ' + dateLabel(w.date), w.date)}
      ${p.weighIns.length > 1 ? button('delete-weight', icon('minus'), 'round subtle', 'Remove weigh-in', w.date) : ''}</div>`
      )
      .join('') +
    '<p class="hint">Tap an entry to edit it. Your newest measurement sets your current weight.</p>'
  )
}

function profileLine(p) {
  return [
    p.division === 'M' ? 'Men' : 'Women',
    p.age ? 'Age ' + p.age : null,
    number(p.weight) + ' lb',
    Math.floor(p.inches / 12) + '′ ' + (p.inches % 12) + '″',
  ]
    .filter(Boolean)
    .join(' · ')
}

export function profilePage(log) {
  const profile = log.profile
  if (!profile)
    return `<h1>Athlete profile</h1>${empty('Set up your profile', 'Add your measurements for lift rankings and bodyweight trends. Age and training experience are optional.', 'Arm')}
    ${button('edit-profile', 'Set up profile', 'pill black wide')}${button('backups', icon('backup') + ' Backups & settings', 'text wide')}`
  const weights = profile.weighIns ?? []
  const best = new Map()
  for (const w of log.history)
    for (const m of w.movements) {
      const result = relative(profile, w, m)
      if (result && result.ratio > (best.get(m.exercise.id)?.ratio ?? 0))
        best.set(m.exercise.id, { ...result, e: m.exercise })
    }
  const records = [...best.values()].sort((a, b) => b.ratio - a.ratio)
  return `<div class="flex"><h1>Athlete profile</h1>${button('edit-profile', 'Edit', 'text')}</div>
  <div class="line profile">${art('Arm')}<div><strong>${profileLine(profile)}</strong><small>${profile.experience ? profile.experience + ' of training' : 'Training experience not set'}</small></div></div>
  <section class="card"><div class="flex"><div><div class="eyebrow">Bodyweight</div>
    <div class="stat"><b class="display">${number(profile.weight)}</b> lb</div></div>
    ${button('weigh', icon('plus') + ' Log weight', 'pill flame')}</div>
    ${plot(
      weights.map((w) => ({ date: w.date, value: w.pounds })),
      'lb'
    )}
    ${button('weights', 'Weight history <small>' + (weights.length ? dateLabel(weights.at(-1).date, false) : '') + '</small>', 'flex wide text border-top')}</section>
  ${button('backups', icon('backup') + ' Backups & settings', 'pill outline wide')}
  <h2 class="section">Relative strength</h2>
  <p class="hint">Your best logged load divided by bodyweight on that day. Lifting 225 lb at 150 lb is 1.5×.</p>
  ${records.map(({ e, ratio, estimated }) => button('progress-lift', exerciseLabel(e) + `<strong>${number(ratio)}×${estimated ? '*' : ''}</strong>`, 'row wide', e.name + ' progress', e.id)).join('') || '<p>Finish a weighted lift to see your best ratios.</p>'}
  ${records.length ? '<p class="hint">Dumbbells use one hand. Dips, chin-ups and pull-ups include bodyweight. * Earlier entries without a weigh-in use your current weight.</p>' : ''}
  <h2>Age comparisons</h2><p class="hint">The six peer lifts match ages 18 to 90 with at least 30 comparable results. Gym standards use any matching age tables in your imported backup. No measurements leave your home network.</p>
  ${button('ranks', 'See ranks', 'pill outline wide')}`
}

export function rankRows(rows, summary) {
  return (
    rows
      .map((e) => {
        const s = summary.lifts.get(e.id),
          r = s?.current
        return button(
          'rank-detail',
          `${badge(r)}<span class="grow"><strong>${e.name}</strong>
      ${r ? `<b>${r.name} · ${r.lp} LP</b>` : ''}<small>${e.equipment} · ${s?.type ?? e.muscle}</small></span>
      ${r ? '<b>' + rating(r.value) + '</b>' : ''}`,
          'row wide rank-row',
          e.name + ' ' + e.equipment,
          e.id
        )
      })
      .join('') || empty('No matches', 'Try a different exercise or muscle group.')
  )
}

export function ranksPage(log, summary) {
  return `${back('Ranks', button('ladder', 'Ladder', 'text'))}
  <div class="rank-intro">${
    log.profile
      ? `<div class="rank-strip ink line">${overall(summary, log.profile)}</div>
    ${summary.count ? `<p class="hint">Rank score · ${rating(summary.overall.value)}/100. Your best score on each lift counts once.</p>` : ''}
    ${button('profile', '<span class="grow"><strong>Athlete profile</strong><small>' + profileLine(log.profile) + '</small></span>' + icon('user'), 'row wide')}`
      : button(
          'edit-profile',
          '<span class="grow"><b class="display">FIND YOUR<br>RANK</b><strong>Set up profile</strong></span>' +
            badge({ tier: 'Challenger' }),
          'line ink wide setup'
        )
  }
  </div><div class="flex section"><h2>Ranked lifts</h2></div>
  <label class="search">${icon('search')}<input id="rank-search" type="search" placeholder="Exercise, equipment or muscle" aria-label="Search ranks"></label>
  <section id="rank-list"></section><p class="hint">Gym standards by FitnessVolt · CC BY 4.0</p>`
}

function rankAward(standing, exercise) {
  const { current, score, promotion, type } = standing
  const result =
    type === 'Peer results'
      ? `Above ${rating(current.value)}% of matching results`
      : `${type} · ${rating(current.value)}/100`
  const next = promotion
    ? `<div class="row">
    ${badge({ tier: promotion.name.split(' ')[0] })}
    <div>
      <strong>Next up · ${promotion.name}</strong>
      <small>${promotion.score} ${unit(exercise)}</small>
    </div>
  </div>`
    : '<h3>Highest rank reached</h3>'

  return `<div class="ink award">
    ${badge(current)}
    <h2 class="display">${current.name.toUpperCase()}</h2>
    <strong class="gold">${current.lp} LP</strong>
    ${meter(current)}
    <strong>${score} ${unit(exercise)}</strong>
    <span>${result}</span>
  </div>${next}`
}

function unranked(log) {
  const hint = log.profile
    ? 'Finish a workout with this exercise.'
    : 'Set up your profile to unlock ranks.'
  return `<section class="card empty">
    ${badge(null)}<h2>Unranked</h2><p>${hint}</p>
    ${log.profile ? '' : button('edit-profile', 'Set up profile', 'pill black')}
  </section>`
}

function rankSource(exercise, standing) {
  switch (standing?.type) {
    case 'Peer results': {
      const population =
        exercise.id === 'bench'
          ? 'OpenPowerlifting raw bench results from full meets. Height is unavailable.'
          : 'Self-reported CrossFit results within two inches of your height.'
      return `<b>${standing.total.toLocaleString()} matching results · ${standing.ages}</b>
        <p>${population} Matches your division and 10 lb weight range.
        Age groups under 30 results use all adult ages.</p>`
    }
    case 'Gym standard':
      return `<p>Symmetric Strength · ${standing.band} class · ${standing.ages} · ${standing.total.toLocaleString()} results</p>
        <p>Estimated between published reference loads.
        <a href="https://fitnessvolt.com/strength-standards/" rel="noreferrer" target="_blank">Powered by FitnessVolt</a></p>`
    case 'Game target': {
      const basis = measure(exercise) === 'reps' ? 'fixed rep goals' : 'a multiple of bodyweight'
      return `<b>Gold IV starts at ${standing.gold} ${unit(exercise)}.</b>
        <p>Game targets use ${basis}. These points do not represent a peer percentile.</p>`
    }
    default:
      return ''
  }
}

export function rankDetail(log, e, s) {
  const lead = back(e.name)
  const content = s?.current ? rankAward(s, e) : unranked(log)
  const source = rankSource(e, s)
  return (
    lead +
    content +
    `<section class="details"><h3>${e.equipment} · ${s?.type ?? e.muscle}</h3>${source}
    <p>${
      measure(e) === 'reps'
        ? e.id === 'crossfitPullUp'
          ? 'Use unweighted sets only.'
          : 'Your highest rep count sets your score.'
        : 'Singles use actual load. Longer sets score load × (1 + reps ÷ 30), up to ' +
          repCap(e) +
          ' reps.'
    }</p>
    ${e.equipment === 'Dumbbell' ? '<p>Use the weight of one dumbbell.</p>' : ''}
    ${e.id === 'singlePushdown' ? '<p>Use the cable weight and rep count for one arm.</p>' : ''}
    ${measure(e) === 'total' ? '<p>Only enter added weight. Bodyweight is included automatically.</p>' : ''}</section>
    ${button('ladder', 'View rank ladder', 'pill outline wide')}`
  )
}

export function ladder() {
  return (
    back('Rank ladder') +
    `<section class="ink ladder">${tiers.map(({ name: tier, minimum: min }) => `<div class="line">${badge({ tier })}<strong class="grow">${tier}</strong><b class="gold">${min} pts</b></div>`).join('')}</section>
    <section class="details"><h2>How to climb</h2>
    <p>Iron through Diamond have four divisions, IV to I. At 100 LP you move up. Master, Grandmaster and Challenger share a continuous point scale starting at 0, 200 and 500 LP.</p>
    <p>Your overall rank averages the best unrounded scores across the library exercises you’ve logged. Skipped and custom exercises are excluded.</p>
    <h3>How scores work</h3>
    <p>Peer results measure how many scores you beat. Ties don’t count. Age matching uses 18 to 24, five-year groups through age 74, and 75 to 90. Small groups fall back to all ages, then a game target.</p>
    <p>Gym standards estimate scores using seven published loads. Game targets use bodyweight or reps. Double the Gold IV target earns Grandmaster.</p>
    <p>Tables adapted from OpenPowerlifting, CrossFit Athletes by Ulrik Thyge Pedersen (CC BY 4.0) and Symmetric Strength.</p>
    <a href="https://fitnessvolt.com/strength-standards/" rel="noreferrer" target="_blank">Powered by FitnessVolt · CC BY 4.0</a></section>`
  )
}
