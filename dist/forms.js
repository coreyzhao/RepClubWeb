import { regulars, muscles, gear, experience } from './catalog.js'
import { asDate, dayKey, alternatives } from './model.js'
import { button, esc, icon, options, exerciseLabel, matches, empty } from './ui.js'

export const submit = (text) => `<button type="submit" class="pill black wide">${text}</button>`
const field = (label, name, value, type = 'text', attrs = '') =>
  `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`

function counter(type, value, idx) {
  const weight = type !== 'Reps'
  return `<div class="counter"><span>${type}</span><div>
    ${button('step', icon('minus'), 'step', 'Decrease ' + type, -1)}
    <input name="${weight ? 'pounds' : 'reps'}" aria-label="${type}" inputmode="${weight ? 'decimal' : 'numeric'}" autocomplete="off" placeholder="0" value="${esc(value)}" data-draft="${idx}">
    ${button('step', icon('plus'), 'step', 'Increase ' + type, 1)}</div></div>`
}

export function entry(e, set, idx) {
  let label = 'Weight (lb)'
  if (e.equipment === 'Bodyweight') label = 'Added lb'
  if (e.equipment === 'Dumbbell') label = 'Lb each'
  if (e.id === 'singlePushdown') label = 'Lb per arm'
  return `<div class="counters">${counter(label, set?.pounds ?? (e.equipment === 'Bodyweight' ? 0 : ''), idx)}${counter('Reps', set?.reps ?? 8, idx)}</div>`
}

export function renameForm(name) {
  return `<form data-form="rename">
    ${field('Name', 'name', name, 'text', 'required maxlength="50"')}
    ${submit('Save')}
  </form>`
}

export function editSetForm(movement, index, set) {
  return `<form data-form="edit" data-index="${index}" data-set="${set}">
    ${entry(movement.exercise, movement.sets[set], index)}
    ${submit('Save set')}
    ${button('delete-set', 'Delete set', 'text danger wide', 'Delete set', index + ':' + set)}
  </form>`
}

export function profileForm(p) {
  return `<form data-form="profile">
    <label class="field">Comparison sex<select name="division" required>
      <option value="">Choose</option><option value="M" ${p?.division === 'M' ? 'selected' : ''}>Men</option>
      <option value="F" ${p?.division === 'F' ? 'selected' : ''}>Women</option></select></label>
    ${field('Bodyweight (lb)', 'weight', p?.weight, 'number', 'inputmode="decimal" min="50" max="1000" step="0.01" required')}
    <div class="two">${field('Feet', 'feet', p ? Math.floor(p.inches / 12) : '', 'number', 'inputmode="numeric" min="3" max="8" required')}
    ${field('Inches', 'inches', p ? p.inches % 12 : '', 'number', 'inputmode="numeric" min="0" max="11" required')}</div>
    ${field('Age (optional)', 'age', p?.age, 'number', 'inputmode="numeric" min="1" max="120"')}
    <label class="field">Training experience<select name="experience">${options(['Not set', ...experience], p?.experience)}</select></label>
    <p class="hint">Update age on your birthday. Age matching covers ages 18 to 90. Experience is for your records. Changing bodyweight logs a weigh-in today.</p>
    ${submit('Save profile')}</form>`
}

export function weightForm(entry) {
  return `<form data-form="weight" data-key="${entry?.date ?? ''}">
  ${field('Date', 'day', entry ? dayKey(asDate(entry.date)) : dayKey(new Date()), 'date', `max="${dayKey(new Date())}" min="1900-01-01" required`)}
  ${field('Bodyweight (lb)', 'pounds', entry?.pounds, 'number', 'inputmode="decimal" min="50" max="1000" step="0.01" required')}
  <p class="hint">Saving replaces any measurement on the selected date. The latest day sets your current weight.</p>
  ${submit('Save weight')}</form>`
}

export function customForm(name, muscle) {
  return `<form data-form="custom">${field('Exercise name', 'name', name, 'text', 'required maxlength="60"')}
    <label class="field">Muscle<select name="muscle">${options(muscles, muscle)}</select></label>
    <label class="field">Equipment<select name="equipment">${options(gear)}</select></label>
    <p class="hint">Custom exercises appear in History and Progress. Only library lifts have rank targets.</p>
    ${submit('Create exercise')}</form>`
}

export function routinePage(draft) {
  return `<header class="top">${button('back', 'Cancel', 'text')}<strong>${draft.fresh ? 'New routine' : 'Edit routine'}</strong>${button('save-routine', 'Save', 'text')}</header>
    ${field('Routine name', 'routine-name', draft.name, 'text', 'id="routine-name" required maxlength="50" placeholder="Name your routine"')}
    <p class="hint">Tap a lift to replace it. Save to use these changes in future workouts.</p>
    ${draft.exercises
      .map(
        (e, i) => `<div class="row routine-edit">
      ${button('swap', exerciseLabel(e) + icon('swap'), 'grow line', 'Replace ' + e.name, i)}
      <div class="reorder">${i ? button('move', icon('up'), 'round', 'Move up', i + ':-1') : ''}
      ${i < draft.exercises.length - 1 ? button('move', icon('down'), 'round', 'Move down', i + ':1') : ''}</div>
      ${button('remove-lift', icon('minus'), 'round subtle', 'Remove ' + e.name, i)}
      </div>`
      )
      .join('')}
    ${button('add-lifts', icon('plus') + ' Add exercises', 'pill black wide')}
    ${draft.fresh ? '' : button('delete-routine', 'Delete routine', 'danger text wide')}`
}

export function pickerPage(p) {
  const filters = ['All', 'Regulars', ...muscles].map(
    (name) =>
      `<button type="button" data-do="filter" data-key="${name}" class="pill" aria-pressed="${name === p.filter}">${name}</button>`
  )
  return `<header class="top">${button('back', 'Cancel', 'text')}<strong>${p.original ? 'Swap exercise' : 'Exercises'}</strong>
    <span>${p.original ? '' : button('custom', icon('plus'), 'round', 'Create exercise')}</span></header>
    <div class="picker-tools">
    <label class="search">${icon('search')}<input id="exercise-search" type="search" aria-label="Search exercises" placeholder="Name, muscle or equipment" value="${esc(p.query)}"></label>
    <div class="chips">${filters.join('')}</div></div>
    ${p.original ? `<div class="card change"><div class="line">${exerciseLabel(p.original)}</div><small>${p.note}</small></div>` : ''}
    <div id="choices"></div><div id="selection"></div>`
}

function choiceRow(exercise, picker, pinned) {
  const { id, name, equipment } = exercise
  const label = name + ', ' + equipment
  const selected = picker.selected.includes(id)
  const mark = picker.original
    ? icon('swap')
    : `<span class="choice ${selected ? 'selected' : ''}">${selected ? icon('check') : ''}</span>`
  const star = pinned.includes(id)
  const pinButton = button(
    'pin',
    icon('star', star),
    star ? 'round pinned' : 'round unpin',
    (star ? 'Unpin ' : 'Pin ') + label,
    id
  )
  return `<div class="row option">
    ${button('choose', exerciseLabel(exercise) + mark, 'line grow', label, id)}
    ${picker.original ? '' : pinButton}
  </div>`
}

export function choices(picker, items, pinned) {
  const { original, filter, used, query } = picker
  const regular = filter === 'Regulars'
  const list = items.filter((exercise) => {
    const included = regular
      ? regulars.includes(exercise.id)
      : filter === 'All' || exercise.muscle === filter
    return included && !used.includes(exercise.id) && matches(exercise, query)
  })
  if (!list.length)
    return empty(
      'No matches',
      'Try a different name or muscle. Exercises already in the list are hidden.'
    )
  if (regular) list.sort((a, b) => regulars.indexOf(a.id) - regulars.indexOf(b.id))
  const first = original
    ? alternatives(list, original, pinned)
    : list.filter((e) => pinned.includes(e.id))
  const other = list.filter((e) => !first.includes(e))

  function section(title, rows) {
    if (!rows.length) return ''
    return `<h3 class="eyebrow">${title}</h3>` + rows.map((e) => choiceRow(e, picker, pinned)).join('')
  }

  const heading = regular ? 'Regulars' : 'Exercises'
  return (
    section(original ? 'Suggested · ' + original.muscle : 'Pinned', first) +
    section(original ? 'Other exercises' : heading, other)
  )
}
