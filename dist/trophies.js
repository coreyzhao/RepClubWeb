import { button, dateLabel, esc, icon, number, setLabel } from './ui.js'
import { points } from './rewards.js'

function crest(level) {
  return `<span class="crest" aria-hidden="true">
    <svg viewBox="0 0 80 74" fill="currentColor">
      <path d="M3 19h74l-6 8H9zm6 12h62l-6 7H15zm6 11h50l-6 7H21z"/>
      <path fill="#182235" stroke="currentColor" stroke-width="2.5" d="M15 11Q40 10 40 4Q40 10 65 11L62 47Q60 57 40 68Q20 57 18 47Z"/>
      <path d="M40 8l2.5 5.5 6 .6-4.5 4 1.4 6-5.4-3.3-5.4 3.3 1.4-6-4.5-4 6-.6Z"/>
      <path fill="#ff7548" d="m28 53 12 4 12-4-12 9z"/>
    </svg><b class="display">${level}</b></span>`
}

export function levelCard(stats) {
  const earned = stats.xp % points.level
  return button(
    'xp',
    `${crest(stats.level)}
    <span class="grow">
      <span class="flex"><strong>Level ${stats.level}</strong><b class="gold">${number(stats.xp)} XP</b></span>
      <progress max="${points.level}" value="${earned}" aria-label="Level progress"></progress>
      <span class="flex"><small>${points.level - earned} XP to level ${stats.level + 1}</small><small>${icon('trophy')} ${stats.unlocked.length}/${stats.badges.length}</small></span>
    </span>`,
    'level ink line wide',
    'Level ' + stats.level + ', ' + stats.xp + ' XP. How XP works'
  )
}

export function xpDetails(stats) {
  const rows = [
    ['Finished workouts', stats.sessions.length, points.workout],
    ['Personal records', stats.prs, points.record],
    ['Badges earned', stats.unlocked.length, points.badge],
  ]
  return `<div class="xp-total ink line">${crest(stats.level)}<strong>Level ${stats.level} · ${number(stats.xp)} XP</strong></div>
  <p>Every ${points.level} XP adds a level. Your past workouts count too.</p>
  ${rows.map(([name, count, amount]) => `<div class="row"><span class="grow">${name}<small>${count} × ${amount} XP</small></span><b>${number(count * amount)} XP</b></div>`).join('')}
  <p class="hint">Your first set establishes a baseline. Earn one PR per lift per workout for a heavier set or more reps at your heaviest weight. Bodyweight lifts use added weight, then reps.</p>
  <p class="hint">Workout and PR points follow your saved history. Badges stay earned after corrections. Rest days cost nothing.</p>
  ${button('collection', 'See badges', 'pill black wide')}`
}

const ribbons = {
  best: 'blue',
  target: 'green',
  personal: 'blue',
  sweep: 'purple',
  week: 'green',
  ten: 'purple',
  plate: 'purple',
  two: 'blue',
  squat: 'red',
  relative: 'green',
  pull: 'blue',
  break: 'green',
  century: 'purple',
}
function medal(badge) {
  const variant = ribbons[badge.key] ?? 'red'
  return `<span class="medal ${variant} ${badge.date == null ? 'unearned' : ''}" aria-hidden="true">
   <span class="ribbon"></span><span class="coin"><img src="/art/${badge.art}.png" alt=""></span>
   <span class="seal">${badge.date == null ? icon('lock') : icon('star', true)}</span>
 </span>`
}

function tile(badge) {
  const unlocked = badge.date != null
  const subtitle = unlocked ? dateLabel(badge.date, false) : `${number(badge.value)} / ${badge.total}`
  return button(
    'badge',
    `${medal(badge)}<b>${badge.name}</b><small>${subtitle}</small>`,
    'tile',
    badge.name + (unlocked ? ', earned' : ', locked'),
    badge.key
  )
}

export function collection(stats, preview = false) {
  const { unlocked, badges } = stats
  const locked = badges
    .filter((b) => b.date == null)
    .sort((a, b) => b.value / b.total - a.value / a.total)
  const all = [...unlocked, ...locked]
  const title = `<div class="flex section"><h2>Badges</h2>${preview ? button('collection', 'See all', 'text') : `<b>${unlocked.length} / ${badges.length}</b>`}</div>`
  const shown = preview ? all.slice(0, 3) : all
  return title + `<div class="trophies">${shown.map(tile).join('')}</div>`
}

export function badgeDetail(badge) {
  const earned = badge.date != null
  return `<div class="prize">${medal(badge)}
    <h3>${earned ? 'Earned ' + dateLabel(badge.date) : 'Locked'} · ${points.badge} XP</h3>
    <p>${badge.description}</p>
    ${earned ? '' : `<progress class="track" aria-label="Badge progress" value="${badge.value}" max="${badge.total}"></progress><small>${number(badge.value)} of ${badge.total}</small>`}
    </div>`
}

export function recordsList(records) {
  return records
    .map(
      ({ exercise, set, previous }) =>
        `<div class="row"><span class="grow"><b>${esc(exercise.name)}</b><small>${exercise.equipment} · Was ${setLabel(previous)}</small></span><b>${setLabel(set)}</b></div>`
    )
    .join('')
}

export function recap(before, after, workout, goals) {
  const earned = after.unlocked.filter((b) => !before.unlocked.some((old) => old.key === b.key))
  const session = after.sessions.find((s) => s.id === workout.id)
  const sets = workout.movements.reduce((sum, m) => sum + m.sets.length, 0)
  const levelUp = after.level > before.level
  const hits = [...new Set([...session.hits.map((e) => e.name), ...goals])]
  return `<div class="xp-total ink line celebrate">${crest(after.level)}
   <span class="grow"><strong>${levelUp ? 'Level up!' : 'Level ' + after.level}</strong><small>${sets} ${sets === 1 ? 'set' : 'sets'} · ${session.records.length} ${session.records.length === 1 ? 'PR' : 'PRs'}</small></span>
   <b class="gold">+${after.xp - before.xp} XP</b></div>
   ${earned.length ? `<h3>${earned.length === 1 ? 'Badge earned' : 'Badges earned'}</h3><div class="trophies celebrate">${earned.map(tile).join('')}</div>` : ''}
   ${hits.length ? `<p><b>Targets hit</b><br>${hits.map(esc).join(' · ')}</p>` : ''}
   ${session.records.length ? '<h3>Personal records</h3>' + recordsList(session.records) : ''}
   ${button('close', 'Done', 'pill black wide')}`
}
