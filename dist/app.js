import {library} from './catalog.js'
import {id, asDate, startWorkout, finishWorkout, swap, updateProfile, changeWeight, saveRoutine, removeSet} from './model.js'
import {parseSet} from './validation.js'
import {rankings} from './ranks.js'
import * as store from './storage.js'
import {art, back as topBar, button, dateLabel, esc, icon, matches, number} from './ui.js'
import * as view from './views.js'
import {choices, customForm, field, pickerPage, profileForm, routinePage, submit, weightForm} from './forms.js'

import { $, toast, modal, error, confirmChange, confirmPending } from './ui.js'
import { renderStatus, backupActions, backupPage, welcome, importFile, pair } from './backups.js'

const app = $('#app')
const sheet = $('#sheet')
const nav = $('#tabs')
let stack = [{kind:'Workout'}]
let tables, cached, summary, edit, picker, chosen, metric
let drafts = {}
let saving = false
const page = () => stack.at(-1)
const log = store.current
const items = () => [...library,...log().custom]
const getExercise = key => items().find(e=>e.id===key)
const workout = data => page().key ? data.history.find(w=>w.id===page().key) : data.active
const showTabs = () => ['Workout','History','Progress','Ranks','Profile'].includes(page().kind)

function weightPage(p) {
  return topBar('Weight history',button('weigh',icon('plus'),'round','Log weight'))+
    (p.weighIns??[]).slice().reverse().map(w=>`<div class="row">
      ${button('weigh',dateLabel(w.date)+'<strong>'+number(w.pounds)+' lb</strong>','flex grow','Edit '+dateLabel(w.date),w.date)}
      ${p.weighIns.length>1?button('delete-weight',icon('minus'),'round subtle','Remove weigh-in',w.date):''}</div>`).join('')+
    '<p class="hint">Tap an entry to edit it. Your newest measurement sets your current weight.</p>'
}

function render() {
  const data = log()
  if (!data) {
    app.innerHTML = welcome()
    nav.hidden = true
    renderStatus()
    return
  }
  if (cached !== data) {
    cached = data
    summary = rankings(data,tables)
  }
  const {kind,key} = page()
  nav.hidden = !showTabs()
  nav.innerHTML = showTabs()?view.tabs(kind):''
  switch (kind) {
    case 'Workout': app.innerHTML = view.home(data,summary); break
    case 'History': app.innerHTML = view.historyPage(data); break
    case 'Progress': app.innerHTML = view.progress(data,chosen,metric); break
    case 'Ranks': app.innerHTML = view.ranksPage(data,summary); renderRanks(); break
    case 'Profile': app.innerHTML = view.profilePage(data); break
    case 'rank': app.innerHTML = view.rankDetail(data,getExercise(key),summary.lifts.get(key)); break
    case 'ladder': app.innerHTML = view.ladder(); break
    case 'weights': app.innerHTML = weightPage(data.profile); break
    case 'backups': app.innerHTML = backupPage(); break
    case 'routine': app.innerHTML = routinePage(edit); break
    case 'picker': app.innerHTML = pickerPage(picker); renderChoices(); break
    case 'workout':
      app.innerHTML = view.workout(data,workout(data),drafts)
      tick()
      break
  }
  renderStatus()
}

function tick() {
  const el = $('[data-elapsed]')
  if (!el || !log()?.active) return
  const seconds = Math.max(0,Math.floor((Date.now()-asDate(log().active.date))/1000))
  el.textContent = Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0')
}

function renderRanks() {
  const query = $('#rank-search').value
  $('.rank-intro').hidden = !!query
  const rows = library.filter(e=>matches(e,query)).sort((a,b)=>
    Number(!!summary.lifts.get(b.id)?.current) - Number(!!summary.lifts.get(a.id)?.current))
  $('#rank-list').innerHTML = view.rankRows(rows,summary)
}

function renderChoices() {
  $('#choices').innerHTML = choices(picker,items(),log().pinned)
  const n = picker.selected.length
  $('#selection').innerHTML = n?button('add-selected',picker.verb+' ('+n+')','pill black wide'):''
}

function go(kind,key) {
  page().scroll = scrollY
  stack.push({kind,key})
  render()
  window.scrollTo(0,0)
}

function root(kind='Workout') {
  stack = [{kind}]
  render()
  window.scrollTo(0,0)
}

function back() {
  if (stack.length===1) return root()
  stack.pop()
  render()
  window.scrollTo(0,page().scroll ?? 0)
}

function pick(mode, index) {
  const routine = page().kind==='routine'
  const list = routine ? edit.exercises : (log().active?.movements??[]).map(m=>m.exercise)
  const original = list[index]
  picker = {
    mode,routine,index,original,query:'',filter:'All',selected:[],used:list.map(e=>e.id),
    verb:mode==='library'?(log().active?'Add to workout':'Start workout'):'Add',
    note:routine?'Save the routine to change future workouts.':
      original && log().active.movements[index].sets.length?'Your sets stay on the original lift. Its replacement appears above it.':'Only this workout will change.'
  }
  go('picker')
}

async function acceptSelection(selected) {
  const {routine,index,original,mode} = picker
  if (routine) {
    if (original) edit.exercises[index] = selected[0]
    else edit.exercises.push(...selected)
  } else {
    await store.save(data=>{
      data.active ??= startWorkout()
      if (original) swap(data.active.movements,original.id,selected[0])
      else data.active.movements.push(...selected.map(exercise=>({exercise,sets:[]})))
    })
    if (original) delete drafts[original.id]
  }
  back()
  if (mode==='library') go('workout')
  if (!routine && original) $('#lift-'+index)?.scrollIntoView({block:'center'})
}

function saveDraft(form) {
  const m = workout(log()).movements[Number(form.dataset.index)]
  drafts[m.exercise.id] = Object.fromEntries(new FormData(form))
}

function resetLogView() {
  drafts = {}
  chosen = metric = null
  root()
}

const backups = backupActions(resetLogView)

async function act(action,key,buttonEl) {
  if (Object.hasOwn(backups,action)) return backups[action](key)
  const n = Number(key)
  const data = log()
  switch (action) {
    case 'tab': return root(key)
    case 'back': return back()
    case 'close': return sheet.close()
    case 'confirm': return confirmPending()
    case 'backups': return go('backups')
    case 'profile': return root('Profile')
    case 'ranks': return root('Ranks')
    case 'rank-detail': return go('rank',key)
    case 'ladder': return go('ladder')
    case 'edit-profile': return modal('Athlete profile',profileForm(data.profile))
    case 'weights': return go('weights')
    case 'weigh': return modal('Log weight',weightForm(key?data.profile.weighIns.find(w=>w.date===n):null))
    case 'delete-weight': return confirmChange('Delete weight?',dateLabel(n),'Delete',async()=>{
      await store.save(d=>{
        d.profile.weighIns = d.profile.weighIns.filter(w=>w.date!==n)
        d.profile.weight = d.profile.weighIns.at(-1).pounds
      })
      render()
    })
    case 'progress-lift': chosen=key; metric='× BW'; return root('Progress')
    case 'metric': metric=key; return render()
    case 'routine':
      edit = key?structuredClone(data.routines.find(r=>r.id===key)):{id:id(),name:'',exercises:[],fresh:true}
      return go('routine')
    case 'save-routine':
      await store.save(log => saveRoutine(log,edit))
      return back()
    case 'delete-routine': return confirmChange('Delete routine?', 'Your workout history stays intact.', 'Delete',async()=>{
      await store.save(d=>{ d.routines = d.routines.filter(r=>r.id!==edit.id) })
      back()
    })
    case 'move': {
      const [from,delta] = key.split(':').map(Number)
      edit.exercises.splice(from+delta,0,...edit.exercises.splice(from,1))
      return render()
    }
    case 'library': return pick('library')
    case 'custom': return modal('New exercise',customForm(picker.query,picker.filter))
    case 'filter':
      picker.filter=key
      document.querySelectorAll('.chips button').forEach(el=>{el.className='pill '+(el.dataset.key===key?'black':'quiet')})
      renderChoices()
      window.scrollTo(0,0)
      return
    case 'choose':
      if (picker.original) return acceptSelection([getExercise(key)])
      if (picker.selected.includes(key)) picker.selected = picker.selected.filter(k=>k!==key)
      else picker.selected.push(key)
      return renderChoices()
    case 'pin':
      await store.save(d=>{
        if (d.pinned.includes(key)) d.pinned = d.pinned.filter(k=>k!==key)
        else d.pinned.unshift(key)
      })
      return renderChoices()
    case 'add-selected': return acceptSelection(picker.selected.map(getExercise))
    case 'swap': return pick('swap',n)
    case 'add-lifts': return pick('add')
    case 'quick':
    case 'start':
      if (data.active) return go('workout')
      await store.save(d=>{ d.active=startWorkout(d.routines.find(r=>r.id===key)) })
      drafts={}
      go('workout')
      if (action==='quick') pick('add')
      return
    case 'resume': return go('workout')
    case 'history-detail': return go('workout',key)
    case 'rename': return modal('Workout name',`<form data-form="rename">${field('Name','name',workout(data).name,'text','required maxlength="50"')}${submit('Save')}</form>`)
    case 'remove-lift': {
      if (page().kind==='routine') { edit.exercises.splice(n,1); return render() }
      const m = data.active.movements[n]
      const remove = async()=>{
        await store.save(d=>d.active.movements.splice(n,1))
        delete drafts[m.exercise.id]
        render()
      }
      return m.sets.length?confirmChange('Remove '+m.exercise.name+'?','This deletes its logged sets from this workout.','Remove',remove):remove()
    }
    case 'step': {
      const input = buttonEl.closest('.counter').querySelector('input')
      const weight = input.name==='pounds'
      const value = Number(input.value.replace(',','.'))||0
      input.value = Math.min(weight?3000:999,Math.max(weight?0:1,Math.round((value+n*(weight?5:1))*100)/100))
      if (input.form.dataset.form==='log') saveDraft(input.form)
      return
    }
    case 'edit-set': {
      const [idx,j] = key.split(':').map(Number)
      const m = workout(data).movements[idx]
      return modal('Edit set', `<form data-form="edit" data-index="${idx}" data-set="${j}">${view.entry(m.exercise,m.sets[j],idx)}
        ${submit('Save set')}${button('delete-set','Delete set','text danger wide','Delete set',key)}</form>`)
    }
    case 'delete-set': {
      const [i,j] = key.split(':').map(Number)
      await store.save(data=>removeSet(workout(data),i,j))
      sheet.close()
      return render()
    }
    case 'finish':
      return confirmChange('Finish '+data.active.name+'?', 'Only logged sets count toward your history and ranks.','Save workout',async()=>{
        await store.save(finishWorkout)
        drafts={}
        root()
        toast('Workout saved')
      })
    case 'discard': return confirmChange(page().key?'Delete workout?':'Discard workout?','This removes the workout and all of its sets.',page().key?'Delete':'Discard',async()=>{
      await store.save(d=>{
        if (page().key) d.history = d.history.filter(w=>w.id!==page().key)
        else delete d.active
      })
      drafts={}
      back()
    })
  }
}

async function handle(form) {
  const values = Object.fromEntries(new FormData(form))
  const action = form.dataset.form
  if (action==='pair') {
    await pair(values.code)
    sheet.close()
    root()
    return
  }
  if (action==='log' || action==='edit') {
    const index = Number(form.dataset.index)
    const e = workout(log()).movements[index].exercise
    const set = parseSet(values,e)
    await store.save(d=>{
      const sets = workout(d).movements[index].sets
      if (action==='log') sets.push({id:id(),...set})
      else Object.assign(sets[Number(form.dataset.set)],set)
    })
    delete drafts[e.id]
    sheet.close()
    render()
    $('#lift-'+index)?.scrollIntoView({block:'nearest'})
    return
  }
  if (action==='custom') {
    const name = values.name.trim()
    if (!name) throw new Error('Enter an exercise name.')
    if (items().some(e=>e.equipment===values.equipment && e.name.toLowerCase()===name.toLowerCase())) throw new Error('This exercise is already in your library.')
    const e = {...values,name,id:id()}
    await store.save(d=>d.custom.push(e))
    picker.query=''
    picker.filter='All'
    picker.selected.push(e.id)
    sheet.close()
    if (picker.original) return acceptSelection([e])
    return render()
  }
  await store.save(data=>{
    if (action==='rename') {
      if (!values.name.trim()) throw new Error('Enter a name.')
      workout(data).name=values.name.trim()
    } else if (action==='profile') {
      updateProfile(data, values)
    } else if (action==='weight') {
      changeWeight(data.profile,values,form.dataset.key)
    } else throw new Error('Unknown action.')
  })
  sheet.close()
  render()
}

async function run(work) {
  if (saving) return
  saving=true
  try { await work() } catch (err) { error(err) }
  finally { saving=false }
}

document.addEventListener('click',event=>{
  const btn = event.target.closest('button[data-do]')
  if (btn) run(()=>act(btn.dataset.do,btn.dataset.key??'',btn))
})
document.addEventListener('submit',event=>{event.preventDefault();run(()=>handle(event.target))})
document.addEventListener('input',({target})=>{
  if (target.id==='routine-name') edit.name=target.value
  if (target.id==='rank-search') renderRanks()
  if (target.id==='exercise-search') { picker.query=target.value; renderChoices() }
  if (target.form?.dataset.form==='log') saveDraft(target.form)
})
document.addEventListener('change',({target})=>{
  if (target.id==='progress-choice') { chosen=target.value;metric=null;render() }
  if (target.id==='file' && target.files[0]) run(async()=>{
    const file = target.files[0]
    target.value=''
    await importFile(file,resetLogView)
  })
})
document.addEventListener('focusin',({target})=>{ if (target.hasAttribute('data-draft')) target.select() })
setInterval(tick,1000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden && page().kind==='Workout' && log() && !sheet.open) render()})

async function load() {
  const [peers,gym] = await Promise.all(['Benchmarks','GymStandards'].map(async name=>{
    const response = await fetch('/'+name+'.json')
    if (!response.ok) throw new Error('Could not load offline standards.')
    return response.json()
  }))
  tables={peers,gym}
  await store.startStorage(renderStatus)
  render()
  store.cacheApp().catch(()=>{
    if (!navigator.serviceWorker?.controller) {
      if ($('#offline-ready')) $('#offline-ready').textContent='Offline files unavailable'
      error('Offline setup incomplete. Reopen with your Mac connected.')
    }
  })
}

load().catch(err=>{
  app.innerHTML = `<section class="empty">${art('Plate')}<h2>Couldn’t open Rep Club</h2><p>${esc(err.message)}</p>
  <p>Reconnect to your Mac and reopen. Do not clear site data.</p>${button('reload','Try again','pill black')}</section>`
  $('[data-do="reload"]').onclick = ()=>location.reload()
})
