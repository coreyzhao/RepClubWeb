import { asDate, dayKey } from './model.js'
import { tally } from './rewards.js'
import { entry } from './forms.js'
import { dashboard, coaching } from './goalViews.js'
import { bestSet, plan } from './goals.js'
import { art, button, icon, esc, dateLabel, setLabel, exerciseLabel, empty } from './ui.js'

export function tabs(selected) {
  return [
    ['Workout', 'lift'],
    ['History', 'calendar'],
    ['Progress', 'chart'],
    ['Goals', 'trophy'],
    ['Profile', 'user'],
  ]
    .map(([name, symbol]) =>
      button(
        'tab',
        icon(symbol) + '<span>' + name + '</span>',
        name === selected ? 'chosen' : '',
        name,
        name
      )
    )
    .join('')
}

function week(log) {
  const today = new Date()
  const start = new Date(today)
  start.setDate(today.getDate() - today.getDay())
  const trained = new Set(log.history.map((w) => dayKey(asDate(w.date))))
  return (
    '<div class="week">' +
    Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start)
      d.setDate(start.getDate() + i)
      const hit = trained.has(dayKey(d))
      return `<div class="${i === today.getDay() ? 'today' : ''} ${hit ? 'trained' : ''}" aria-label="${d.toDateString()}${hit ? ', worked out' : ''}">
       <span>${d.toLocaleString('en-US', { weekday: 'short' })}</span><b>${d.getDate()}</b></div>`
    }).join('') +
    '</div>'
  )
}

function routineRow(r, active) {
  const parts = [...new Set(r.exercises.map((e) => e.muscle))]
  const text =
    parts.length === 1
      ? r.exercises[0].name + (r.exercises.length > 1 ? ` + ${r.exercises.length - 1} more` : '')
      : parts.slice(0, 3).join(' · ')
  const image =
    parts.includes('Chest') && parts.includes('Back')
      ? 'Barbell'
      : ({ Chest: 'Dumbbell', Shoulders: 'Dumbbell', Back: 'Cable', Arms: 'Arm', Legs: 'Shoe' }[
          parts[0]
        ] ?? 'Plate')
  return `<div class="row routine">
    ${button('routine', art(image) + `<span class="grow"><strong>${esc(r.name)}</strong><small>${esc(text)}</small></span>`, 'line grow', 'Edit ' + r.name, r.id)}
    ${active ? '' : button('start', icon('play', true), 'round black', 'Start ' + r.name, r.id)}
  </div>`
}

export function home(log, stats) {
  return `<div class="flex brand"><h1 class="display">${icon('lift')} REP CLUB</h1>
  ${button('backups', '<span data-backup></span>', 'sync', 'Mac backup status')}</div>
  <small id="mac-status"></small>
  ${week(log)}
  ${dashboard(log, stats)}
  ${button(
    log.active ? 'resume' : 'quick',
    `<span><b class="display">${log.active ? 'IN<br>PROGRESS' : 'QUICK<br>START'}</b>
  <span class="pill black">${log.active ? 'Resume' : 'Start workout'}${icon('play', true)}</span></span>
  <img src="/art/Mascot.png" alt="">`,
    'hero ' + (log.active ? 'live' : ''),
    log.active ? 'Resume workout' : 'Start workout'
  )}
  <div class="flex section"><h2>Routines</h2>${button('routine', icon('plus') + ' New', 'pill outline', 'New routine')}</div>
  ${log.routines.map((r) => routineRow(r, log.active)).join('')}
  ${button('library', icon('grid') + ' Exercise library', 'pill outline wide')}
  ${button('backups', icon('archive') + ' Backups & settings', 'text wide')}`
}

function movementCard(movement, index, log, drafts, targets) {
  const { exercise, sets } = movement
  const label = exerciseLabel(exercise)
  const live = !!targets
  const controls = live
    ? [
        button('swap', icon('swap') + ' Swap', 'pill compact', 'Swap ' + exercise.name, index),
        button('remove-lift', icon('minus'), 'round subtle', 'Remove ' + exercise.name, index),
      ].join('')
    : ''

  let previous = []
  if (live) {
    for (const workout of log.history) {
      const match = workout.movements.find((m) => m.exercise.id === exercise.id)
      if (match) {
        previous = match.sets
        break
      }
    }
  }
  const initial = drafts[exercise.id] ?? sets.at(-1) ?? previous[0]
  const lastTime = previous.length
    ? `<p class="hint">Last time &nbsp; ${previous.map(setLabel).join(' · ')}</p>`
    : ''
  const logged = sets.map((set, number) => {
    const title = `Set ${number + 1}`
    const contents = `${icon('check')} ${title}<b>${setLabel(set)}</b>${icon('edit')}`
    return button(
      'edit-set',
      contents,
      'logged',
      `Edit set ${number + 1} ${exercise.name}`,
      index + ':' + number
    )
  })
  const form = live
    ? `<form data-form="log" data-index="${index}">
    ${entry(exercise, initial, index)}
    <button class="pill flame wide" type="submit">${icon('check')} Log set</button>
  </form>`
    : ''
  return `<article id="lift-${index}" class="card exercise">
    <div class="line">${label}${controls}</div>
    ${lastTime}
    ${live ? coaching(exercise, previous, sets, targets.get(exercise.id)) : ''}
    ${logged.join('')}
    ${form}
  </article>`
}

export function workout(log, session, drafts) {
  const live = session.finished == null
  const count = session.movements.reduce((total, movement) => total + movement.sets.length, 0)
  const targets = live ? plan(log, tally(log)) : null
  const cards = session.movements.map((movement, i) => movementCard(movement, i, log, drafts, targets))
  const close = button('back', live ? icon('down') : icon('close'), 'round', live ? 'Minimize' : 'Close')
  const finish = live
    ? `<button class="text" data-do="finish" ${count ? '' : 'disabled'}>Finish</button>`
    : '<span></span>'
  const elapsed = live
    ? icon('clock') + ' <b data-elapsed></b>'
    : `${dateLabel(session.date)} · ${Math.max(1, Math.round((session.finished - session.date) / 60))} min`

  return `<header class="top">
    ${close}
    ${button('rename', esc(session.name) + icon('edit'), 'text name', 'Rename workout')}
    ${finish}
  </header>
  <div class="flex summary"><span>${elapsed}</span><b>${count} set${count === 1 ? '' : 's'}</b></div>
  ${cards.join('') || empty('Choose your first lift', 'Pick a favorite or browse the library.', 'Barbell')}
  ${live ? button('add-lifts', icon('plus') + ' Add exercises', 'pill black wide') : ''}
  ${button('discard', live ? 'Discard workout' : 'Delete workout', 'danger text wide')}`
}

export function historyPage(log) {
  return (
    '<h1>History</h1>' +
    (log.history
      .map((w) =>
        button(
          'history-detail',
          `<span class="fine flex">${dateLabel(w.date)} <span>${asDate(w.date).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span></span>
     <strong>${esc(w.name)}</strong>${w.movements
       .map((m) => {
         const best = bestSet(m.sets)
         if (!best) return ''
         return `<span class="flex history-set"><span>${m.sets.length} × ${esc(m.exercise.name)}<small>${m.exercise.equipment}</small></span>
       <b>${setLabel(best)}</b></span>`
       })
       .join('')}`,
          'card session wide',
          w.name,
          w.id
        )
      )
      .join('') || empty('No workouts yet', 'Finished workouts appear here.', 'Shoe'))
  )
}

export function loadError(message) {
  return `<section class="empty">
    ${art('Plate')}
    <h2>Couldn’t open Rep Club</h2>
    <p>${esc(message)}</p>
    <p>Reconnect to your Mac and reopen. Do not clear site data.</p>
    ${button('reload', 'Try again', 'pill black')}
  </section>`
}
