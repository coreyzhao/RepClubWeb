import { asDate, dayKey } from './model.js'
import { dateLabel, esc, number } from './ui.js'

const sessionDate = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

const left = 43,
  right = 324,
  top = 15,
  bottom = 201,
  width = 338,
  height = 233

function bounds(values) {
  let low = Infinity,
    high = -Infinity
  for (const value of values) {
    low = Math.min(low, value)
    high = Math.max(high, value)
  }
  return { low, high }
}

export function scale(values) {
  const { low, high } = bounds(values)
  const span = high - low || (high ? high * 0.18 : 10)
  const base = 10 ** Math.floor(Math.log10(span / 4))
  const step = Math.max(
    0.01,
    [1, 2, 2.5, 5, 10].map((s) => s * base).find((s) => s * 4 >= span) ?? 10 * base
  )
  const start = Math.max(0, Math.floor((low === high ? low - 2 * step : low) / step) * step)
  const count = Math.max(4, Math.ceil((high - start) / step))
  return Array.from({ length: count + 1 }, (_, i) => start + step * i)
}

function pointTime(date, withTime) {
  const value = asDate(date)
  return withTime
    ? value.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    : dateLabel(date, false)
}

function ticks(first, last) {
  if (first === last)
    return `<text x="${(left + right) / 2}" y="226" text-anchor="middle">${dateLabel(first)}</text>`
  const times = dayKey(asDate(first)) === dayKey(asDate(last))
  const count = last - first < 4 * 86400 ? 2 : 4
  const years = last - first >= 31536000
  return Array.from({ length: count }, (_, index) => {
    const f = index / (count - 1)
    const time = first + (last - first) * f
    const label = years
      ? asDate(time).toLocaleDateString('en-US', { month: 'short', year: '2-digit' })
      : pointTime(time, times)
    const align = index === 0 ? 'start' : index === count - 1 ? 'end' : 'middle'
    return `<text x="${left + (right - left) * f}" y="226" text-anchor="${align}">${label}</text>`
  }).join('')
}

const palette = ['#d84921', '#2263ca', '#118269', '#8b48b2', '#af6907', '#be366a', '#34778d', '#5c7624']
function colorFor(index) {
  return palette[index] ?? `hsl(${(index * 137) % 360} 64% 38%)`
}

export function seriesStyle(index) {
  return `style="--chart:${colorFor(index)}"`
}

function trace(positions, index, solo) {
  const path = positions.map(({ x, y }, i) => (i ? 'L' : 'M') + x + ' ' + y).join(' ')
  const first = positions[0],
    last = positions.at(-1)
  const fill =
    solo && positions.length > 1
      ? `<path d="${path} L${last.x} ${bottom} H${first.x} Z" fill="url(#wash)"/>`
      : ''
  const dots =
    positions.length > 40
      ? ''
      : positions
          .slice(0, -1)
          .map(
            (p) =>
              `<circle cx="${p.x}" cy="${p.y}" r="${positions.length > 18 ? 2.4 : 3.7}" fill="white" stroke="currentColor" stroke-width="2"/>`
          )
          .join('')
  return `<g class="curve ink-${index % 4}" ${seriesStyle(index)}>
 ${fill}<path class="trace" d="${path}" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
 ${dots}<circle cx="${last.x}" cy="${last.y}" r="11" fill="currentColor" opacity=".14"/>
 <circle cx="${last.x}" cy="${last.y}" r="6" fill="currentColor" stroke="white" stroke-width="2"/>
 </g>`
}

export function chart(series) {
  const dates = series.flatMap((line) => line.points.map((p) => p.date))
  if (!dates.length) return '<div class="no-points">No matching sessions in this range.</div>'
  const { low: first, high: last } = bounds(dates)
  const bars = first === last && dates.length > 1
  const values = series.flatMap((line) => line.points.map((p) => p.value))
  const marks = scale(bars ? [0, ...values] : values)
  const min = marks[0],
    max = marks.at(-1)
  const x = (date) =>
    Math.round(
      first === last ? (left + right) / 2 : left + ((date - first) / (last - first)) * (right - left)
    )
  const y = (value) => Math.round(bottom - ((value - min) / (max - min)) * (bottom - top))
  const grid = marks
    .map(
      (value) => `<text x="${left - 9}" y="${y(value) + 4}" text-anchor="end">${number(value)}</text>
   <path d="M${left} ${y(value)}H${right}" stroke="#deddd5" stroke-dasharray="3 4"/>`
    )
    .join('')
  const targets = []
  const slot = (right - left) / dates.length
  const barWidth = Math.min(38, slot * 0.62)
  const paths = series
    .map(({ exercise, points, unit }, i) => {
      const positions = points.map((p) => {
        const point = { x: bars ? left + slot * (targets.length + 0.5) : x(p.date), y: y(p.value) }
        const date = sessionDate.format(asDate(p.date))
        targets.push({
          ...point,
          date: p.date,
          i,
          label: exercise.name + ' · ' + exercise.equipment,
          detail: number(p.value) + ' ' + unit,
          when: date,
        })
        return point
      })
      if (!positions.length) return ''
      if (!bars) return trace(positions, i, series.length === 1)
      return `<g class="curve bar" ${seriesStyle(i)}>${positions
        .map(({ x, y }, j) => {
          const value = points[j].value
          const shape = value
            ? `<rect x="${x - barWidth / 2}" y="${y}" width="${barWidth}" height="${Math.max(1, bottom - y)}" rx="${Math.min(barWidth / 3, 5)}" fill="currentColor"/>`
            : `<circle cx="${x}" cy="${y}" r="4" fill="currentColor"/>`
          return (
            shape +
            (slot >= 41
              ? `<text x="${x}" y="${y - 6}" text-anchor="middle">${number(value)}</text>`
              : '')
          )
        })
        .join('')}</g>`
    })
    .join('')
  targets.sort((a, b) => a.date - b.date)
  const focus = targets.at(-1)
  const dots = targets
    .map(
      (p) =>
        `<span data-x="${p.x}" data-y="${p.y}" data-line="${p.i}" data-label="${esc(p.label)}" data-detail="${esc(p.detail)}" data-date="${esc(p.when)}"></span>`
    )
    .join('')
  return `<div class="trend-plot" role="slider" tabindex="0" aria-label="Explore sessions" aria-valuemin="1" aria-valuemax="${targets.length}" aria-valuenow="${targets.length}" aria-valuetext="${esc(focus.label + ' ' + focus.detail + ' ' + focus.when)}">
 <svg viewBox="0 0 ${width} ${height}" aria-hidden="true">
  <defs><linearGradient id="wash" x1="0" x2="0" y1="0" y2="1">
   <stop offset="0" stop-color="#ff7249" stop-opacity=".28"/><stop offset="1" stop-color="#ff7249" stop-opacity=".015"/>
  </linearGradient></defs>
  ${grid}${ticks(first, last)}${paths}
  <g class="cursor" visibility="hidden"><line stroke="currentColor" y1="${top}" y2="${bottom}" stroke-dasharray="3 4"/><circle stroke="white" stroke-width="2.5" r="7" fill="currentColor"/></g>
 </svg>
 <div hidden>${dots}</div>
 <output class="reading" hidden><b></b><span></span><small></small></output>
 </div>`
}

export function bindChart(plot) {
  if (!plot) return
  const points = Array.from(plot.querySelectorAll('[data-line]'), (el) => el.dataset)
  const bars = plot.querySelector('.curve.bar')
  const cursor = plot.querySelector('.cursor')
  const reading = plot.querySelector('output')
  let selected = points.length - 1
  function show(index) {
    selected = index
    const { x, y, line, label, detail, date } = points[index]
    cursor.style.setProperty('--chart', colorFor(Number(line)))
    cursor.setAttribute('visibility', 'visible')
    cursor.setAttribute('transform', `translate(${x},0)`)
    cursor.querySelector('circle').setAttribute('cy', y)
    reading.querySelector('b').textContent = detail
    reading.querySelector('span').textContent = label
    reading.querySelector('small').textContent = date
    reading.style.left = `clamp(0px,calc(${(x / width) * 100}% - 96px),100% - 192px)`
    reading.style.top = Number(y) < height / 2 ? 'auto' : '0'
    reading.style.bottom = Number(y) < height / 2 ? '14%' : 'auto'
    reading.hidden = false
    plot.setAttribute('aria-valuenow', index + 1)
    plot.setAttribute('aria-valuetext', label + ' ' + detail + ' ' + date)
  }
  function hide() {
    cursor.setAttribute('visibility', 'hidden')
    reading.hidden = true
  }
  function inspect(event) {
    const rect = plot.getBoundingClientRect()
    const x = (width * (event.clientX - rect.left)) / rect.width
    const y = (height * (event.clientY - rect.top)) / rect.height
    let closest = 0,
      best = Infinity
    points.forEach((p, index) => {
      const distance = (p.x - x) ** 2 + (bars ? 0 : (p.y - y) ** 2 * 0.12)
      if (distance < best) {
        best = distance
        closest = index
      }
    })
    if (
      event.type === 'pointerdown' &&
      !reading.hidden &&
      points[closest].x === points[selected].x &&
      points[closest].y === points[selected].y
    ) {
      const next = points.findIndex(
        (p, index) => index > selected && p.x === points[closest].x && p.y === points[closest].y
      )
      if (next < 0 && selected === closest) return hide()
      if (next >= 0) closest = next
    }
    if (closest !== selected || reading.hidden) show(closest)
  }
  plot.onpointerdown = (event) => {
    plot.setPointerCapture(event.pointerId)
    inspect(event)
  }
  plot.onpointermove = (event) => {
    if (plot.hasPointerCapture(event.pointerId)) inspect(event)
  }
  plot.onpointercancel = plot.onblur = hide
  plot.onkeydown = (event) => {
    if (event.key === 'Escape') return hide()
    const next = {
      ArrowLeft: selected - 1,
      ArrowDown: selected - 1,
      ArrowRight: selected + 1,
      ArrowUp: selected + 1,
      Home: 0,
      End: points.length - 1,
    }
    if (!Object.hasOwn(next, event.key)) return
    event.preventDefault()
    show(Math.max(0, Math.min(points.length - 1, next[event.key])))
  }
}

export function sparkline(sessions) {
  const { low, high } = bounds(sessions.map((s) => s.pounds))
  const points = sessions.map(({ pounds }, i) => {
    const x = sessions.length === 1 ? 32 : 4 + (56 * i) / (sessions.length - 1)
    const y = high === low ? 14 : 24 - ((pounds - low) * 20) / (high - low)
    return [x, y]
  })
  const [x, y] = points.at(-1)
  return `<svg viewBox="0 0 64 28" class="spark" aria-hidden="true"><polyline points="${points.join(' ')}" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round" fill="none"/><circle cx="${x}" cy="${y}" r="3.5" fill="currentColor"/></svg>`
}
