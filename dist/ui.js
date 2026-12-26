import { catalog, regulars } from './catalog.js'
import { asDate } from './model.js'

const icons = {
  lift: 'M2 9v6M5 5v14M8 7v10M8 12h8M16 7v10M19 5v14M22 9v6',
  calendar: 'M4 5h16v16H4zM8 3v4M16 3v4M4 10h16M8 14h1m3 0h1m3 0h.1M8 17h1m3 0h1',
  chart: 'M3 3v18h18M6 15l5-6 4 3 6-8',
  trophy: 'M6 3h12v6a6 6 0 0 1-12 0zM6 5H2q0 7 5 7M18 5h4q0 7-5 7M12 15v5M7 21h10',
  user: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M15.5 9a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M5 19q7-9 14 0',
  backup: 'M5 17a5 5 0 0 1 1-10 7 7 0 0 1 13 3 4 4 0 0 1-1 8M7 16l4 4 6-7',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  close: 'M5 5l14 14M19 5L5 19',
  swap: 'M4 8h16l-4-4M20 16H4l4 4',
  check: 'M4 12l5 5L20 6',
  play: 'M7 4v16l13-8Z',
  star: 'M12 2l3 6.5 7 .9-5.1 5 1.2 7-6.1-3.3L5.9 21l1.2-6.6-5.1-5 7-.9Z',
  edit: 'M4 16L17 3l4 4L8 20l-5 1Z M14 6l4 4',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  up: 'M5 15l7-7 7 7',
  down: 'M5 9l7 7 7-7',
  archive: 'M3 4h18v4H3zM5 8v12h14V8M10 12h4',
}

export const esc = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  )
export const icon = (key, fill = false) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`
export function button(action, content, cls = '', label = '', key = '') {
  return `<button type="button" class="${cls}" data-do="${action}" data-key="${esc(key)}" ${label ? 'aria-label="' + esc(label) + '"' : ''}>${content}</button>`
}
export const number = (value) =>
  Number(value.toFixed(2)).toLocaleString('en-US', { maximumFractionDigits: 2 })
export const rating = (value) => number(Math.floor(value * 100) / 100)
export const dateLabel = (t, year = true) =>
  asDate(t).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: year ? 'numeric' : undefined,
  })
export const clock = (ms) =>
  new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
export const setLabel = (s) => (s.pounds ? `${number(s.pounds)} lb × ${s.reps}` : `${s.reps} reps`)
export const art = (name) => `<span class="art ${name}"><img src="/art/${name}.png" alt=""></span>`
function focus(e) {
  if (catalog[e.id]?.group === 'rear delts') return 'Rear delts'
  if (catalog[e.id]?.group === 'forearms') return 'Forearms'
  return e.muscle
}

export const exerciseLabel = (e) =>
  `${art(e.equipment === 'Bodyweight' ? 'Rings' : e.equipment)}<span class="grow"><strong>${esc(e.name)}</strong><small>${e.equipment} · ${focus(e)}</small></span>`
export const badge = (rank) =>
  `<span class="badge ${rank ? '' : 'locked'}"><img src="/art/Rank${rank?.tier ?? 'Iron'}.png" alt="">${rank ? '' : icon('lock')}</span>`
export const back = (title, extra = '', verb = 'Back') =>
  `<header class="top">${button('back', verb, 'text')}<strong>${esc(title)}</strong><span>${extra}</span></header>`
export const empty = (title, copy, asset = 'Plate') =>
  `<section class="empty">${art(asset)}<h2>${esc(title)}</h2><p>${esc(copy)}</p></section>`
export const meter = (r) =>
  `<progress max="1" value="${r.progress}" aria-label="Progress in rank"></progress>`
export const options = (list, sel) =>
  list.map((x) => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('')
export function matches(row, query) {
  const terms = query
    .toLowerCase()
    .replace(/\btricpe\b/g, 'tricep')
    .replace(/\bcalble\b/g, 'cable')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
  if (!terms.length) return true
  const keywords = [
    row.name,
    row.muscle,
    row.equipment,
    catalog[row.id]?.aliases,
    row.equipment === 'Dumbbell' ? 'free weights' : '',
    regulars.includes(row.id) ? 'regulars' : '',
  ]
    .join(' ')
    .toLowerCase()
  return terms.every(
    (word) =>
      keywords.includes(word) ||
      (word.length > 3 && word.endsWith('s') && keywords.includes(word.slice(0, -1)))
  )
}

export function plot(points, units) {
  if (points.length < 2) return '<p class="hint">Your trend appears after a second entry.</p>'
  const values = points.map((p) => p.value)
  const min = Math.min(...values),
    max = Math.max(...values)
  const start = points[0].date,
    end = points.at(-1).date
  const xy = points.map((p) => [
    8 + (246 * (p.date - start)) / (end - start || 1),
    max === min ? 62 : 107 - (95 * (p.value - min)) / (max - min),
  ])
  const grid = [max, (max + min) / 2, min]
    .map((v, i) => {
      const y = 12 + 47.5 * i
      if (max === min && i !== 1) return ''
      return `<path d="M8 ${y}H258" stroke="#deded8"/><text x="266" y="${y + 4}">${number(v)}</text>`
    })
    .join('')
  return `<figure aria-label="${esc(units)} from ${number(values[0])} to ${number(values.at(-1))}">
    <svg viewBox="0 0 320 121" width="100%" aria-hidden="true">${grid}
    <polyline fill="none" stroke="#be3916" stroke-width="2.6" stroke-linejoin="round" points="${xy.map((p) => p.join(',')).join(' ')}"/>
    ${xy.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${points.length > 50 ? 1.7 : 3.6}" fill="#be3916"/>`).join('')}</svg>
    <figcaption><span>${dateLabel(start, false)}</span><span>${dateLabel(end, false)}</span></figcaption>
    </figure>`
}

export const $ = (selector) => document.querySelector(selector)
let toastTimer
let onConfirm

export function toast(text) {
  $('#toast').textContent = text
  $('#toast').classList.add('shown')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => $('#toast').classList.remove('shown'), 3400)
}

export function modal(title, html) {
  const sheet = $('#sheet')
  sheet.innerHTML = `<div class="flex"><h2 id="sheet-title">${esc(title)}</h2>${button('close', icon('close'), 'round quiet', 'Close')}</div>${html}<p class="error" role="alert"></p>`
  if (!sheet.open) sheet.showModal()
}

export function confirmChange(title, text, label, action) {
  onConfirm = action
  modal(
    title,
    `<p>${esc(text)}</p>${button('confirm', esc(label), 'pill black wide') + button('close', 'Cancel', 'text wide')}`
  )
}

export function error(message) {
  const text = message instanceof Error ? message.message : String(message)
  const sheet = $('#sheet')
  if (sheet.open) sheet.querySelector('.error').textContent = text
  else if ($('#pair-error')) $('#pair-error').textContent = text
  else toast(text)
}

export async function confirmPending() {
  const action = onConfirm
  onConfirm = null
  $('#sheet').close()
  await action?.()
}
