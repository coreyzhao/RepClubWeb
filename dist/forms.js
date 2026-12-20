import {regulars,muscles,gear,experience} from './catalog.js'
import {asDate,dayKey,alternatives} from './model.js'
import {button,esc,icon,options,exerciseLabel,matches,empty} from './ui.js'

export const submit = text => `<button type="submit" class="pill black wide">${text}</button>`
export const field = (label,name,value,type='text',attrs='') =>
  `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`

export function profileForm(p) {
  return `<form data-form="profile">
    <label class="field">Comparison sex<select name="division" required>
      <option value="">Choose</option><option value="M" ${p?.division==='M'?'selected':''}>Men</option>
      <option value="F" ${p?.division==='F'?'selected':''}>Women</option></select></label>
    ${field('Bodyweight (lb)','weight',p?.weight,'number','inputmode="decimal" min="50" max="1000" step="0.01" required')}
    <div class="two">${field('Feet','feet',p?Math.floor(p.inches/12):'','number','inputmode="numeric" min="3" max="8" required')}
    ${field('Inches','inches',p?p.inches%12:'','number','inputmode="numeric" min="0" max="11" required')}</div>
    ${field('Age (optional)','age',p?.age,'number','inputmode="numeric" min="1" max="120"')}
    <label class="field">Training experience<select name="experience">${options(['Not set',...experience],p?.experience)}</select></label>
    <p class="hint">Update age on your birthday. Age matching covers ages 18 to 90. Experience is for your records. Changing bodyweight logs a weigh-in today.</p>
    ${submit('Save profile')}</form>`
}

export function weightForm(entry) {
  return `<form data-form="weight" data-key="${entry?.date??''}">
  ${field('Date','day',entry?dayKey(asDate(entry.date)):dayKey(new Date()),'date',`max="${dayKey(new Date())}" min="1900-01-01" required`)}
  ${field('Bodyweight (lb)','pounds',entry?.pounds,'number','inputmode="decimal" min="50" max="1000" step="0.01" required')}
  <p class="hint">Saving replaces any measurement on the selected date. The latest day sets your current weight.</p>
  ${submit('Save weight')}</form>`
}

export function customForm(name,muscle) {
  return `<form data-form="custom">${field('Exercise name','name',name,'text','required maxlength="60"')}
    <label class="field">Muscle<select name="muscle">${options(muscles,muscle)}</select></label>
    <label class="field">Equipment<select name="equipment">${options(gear)}</select></label>
    <p class="hint">Custom exercises appear in History and Progress. Only library lifts have rank targets.</p>
    ${submit('Create exercise')}</form>`
}

export function routinePage(draft) {
  return `<header class="top">${button('back','Cancel','text')}<strong>${draft.fresh?'New routine':'Edit routine'}</strong>${button('save-routine','Save','text')}</header>
    ${field('Routine name','routine-name',draft.name,'text','id="routine-name" required maxlength="50" placeholder="Name your routine"')}
    <p class="hint">Tap a lift to replace it. Save to use these changes in future workouts.</p>
    ${draft.exercises.map((e,i)=>`<div class="row routine-edit">
      ${button('swap',exerciseLabel(e)+icon('swap'),'grow line','Replace '+e.name,i)}
      <div class="reorder">${i?button('move',icon('up'),'round','Move up',i+':-1'):''}
      ${i<draft.exercises.length-1?button('move',icon('down'),'round','Move down',i+':1'):''}</div>
      ${button('remove-lift',icon('minus'),'round subtle','Remove '+e.name,i)}
      </div>`).join('')}
    ${button('add-lifts',icon('plus')+' Add exercises','pill black wide')}
    ${draft.fresh?'':button('delete-routine','Delete routine','danger text wide')}`
}

export function pickerPage(p) {
  return `<header class="top">${button('back','Cancel','text')}<strong>${p.original?'Swap exercise':'Exercises'}</strong>
    <span>${p.original?'':button('custom',icon('plus'),'round','Create exercise')}</span></header>
    <div class="picker-tools">
    <label class="search">${icon('search')}<input id="exercise-search" type="search" aria-label="Search exercises" placeholder="Name, muscle or equipment" value="${esc(p.query)}"></label>
    <div class="chips">${['All','Regulars',...muscles].map(m=>button('filter',m,'pill '+(m===p.filter?'black':'quiet'),m,m)).join('')}</div></div>
    ${p.original?`<div class="card change"><div class="line">${exerciseLabel(p.original)}</div><small>${p.note}</small></div>`:''}
    <div id="choices"></div><div id="selection"></div>`
}

export function choices(p,items,pinned) {
  const regular = p.filter === 'Regulars'
  const list = items.filter(e => {
    const included = regular ? regulars.includes(e.id) : p.filter === 'All' || e.muscle === p.filter
    return included && !p.used.includes(e.id) && matches(e,p.query)
  })
  if (regular) list.sort((a,b) => regulars.indexOf(a.id) - regulars.indexOf(b.id))
  const first = p.original ? alternatives(list,p.original,pinned) : list.filter(e=>pinned.includes(e.id))
  const other = list.filter(e=>!first.includes(e))
  const section = (title,rows) => rows.length ? `<h3 class="eyebrow">${title}</h3>${rows.map(e=>{
    const selected = p.selected.includes(e.id)
    const toggle = p.original ? icon('swap') : `<span class="choice ${selected?'selected':''}">${selected?icon('check'):''}</span>`
    const pin = pinned.includes(e.id)
    return `<div class="row option">
       ${button('choose',exerciseLabel(e)+toggle,'line grow',e.name+', '+e.equipment,e.id)}
       ${p.original?'':button('pin',icon('star',pin),'round '+(pin?'pinned':'unpin'),(pin?'Unpin ':'Pin ')+e.name+', '+e.equipment,e.id)}
    </div>`
  }).join('')}` : ''
  return section(p.original?'Suggested · '+p.original.muscle:'Pinned',first)
    +section(p.original?'Other exercises':regular?'Regulars':'Exercises',other)
    || empty('No matches','Try a different name or muscle. Exercises already in the list are hidden.')
}
