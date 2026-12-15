import {library} from './catalog.js'
import {id, asDate, startWorkout, finishWorkout, validate, validSet, swap, weigh, dayKey} from './model.js'
import {rankings} from './ranks.js'
import * as store from './storage.js'
import {art, back as topBar, button, clock, dateLabel, esc, icon, matches, number} from './ui.js'
import * as view from './views.js'
import {choices, customForm, field, pickerPage, profileForm, routinePage, submit, weightForm} from './forms.js'

const $ = selector => document.querySelector(selector)
const app = $('#app')
const sheet = $('#sheet')
const nav = $('#tabs')
let stack = [{kind:'Workout'}]
let tables, cached, summary, edit, picker, chosen, metric, alertAction
let drafts = {}
let toastTimer, saving = false
const page = () => stack.at(-1)
const log = store.current
const items = () => [...library,...log().custom]
const getExercise = key => items().find(e=>e.id===key)
const workout = data => page().key ? data.history.find(w=>w.id===page().key) : data.active
const showTabs = () => ['Workout','History','Progress','Ranks','Profile'].includes(page().kind)

function toast(text) {
  $('#toast').textContent = text
  $('#toast').classList.add('shown')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(()=>$('#toast').classList.remove('shown'),3400)
}

function modal(title,html) {
  sheet.innerHTML = `<div class="flex"><h2 id="sheet-title">${esc(title)}</h2>${button('close',icon('close'),'round quiet','Close')}</div>${html}<p class="error" role="alert"></p>`
  if (!sheet.open) sheet.showModal()
}

function confirmChange(title,text,label,action) {
  alertAction = action
  modal(title,`<p>${esc(text)}</p>${button('confirm',esc(label),'pill black wide')+button('close','Cancel','text wide')}`)
}

function error(message) {
  const text = message instanceof Error ? message.message : String(message)
  if (sheet.open) sheet.querySelector('.error').textContent = text
  else if ($('#pair-error')) $('#pair-error').textContent = text
  else toast(text)
}

function connection() {
  const {phase,ready,update} = store.status
  const labels = {
    loading:'Opening…', unpaired:'Connect Mac', pending:'Backup pending', saving:'Backing up…',
    offline:store.pending()?'Saved on phone':'Mac offline', conflict:'Review changes',
    denied:'Pair again', backed:'Backed up'
  }
  for (const el of document.querySelectorAll('[data-backup]')) {
    el.innerHTML = icon(phase==='backed'?'backup':'clock')+labels[phase]
    el.classList.toggle('warn', ['denied','conflict','offline','pending'].includes(phase))
  }
  if ($('#mac-state')) {
    const text = store.lastBackup() ? 'Last confirmed Mac backup · '+clock(store.lastBackup())+'.' : 'No Mac backup confirmed yet.'
    $('#mac-state').textContent = text + (store.pending()?' New changes are on this device only.':'')
    $('#conflict').hidden = phase!=='conflict'
    $('#update').hidden = !update
    $('#update button').disabled = store.pending() || phase==='conflict'
    $('#reconnect').hidden = phase!=='denied'
  }
  if ($('#offline-ready')) $('#offline-ready').textContent = ready?'Offline files ready':'Preparing offline files…'
  if ($('#install')) $('#install').disabled = !ready
  if ($('#mac-status')) $('#mac-status').textContent = update ? 'Update available in Backups & settings' : ''
}

function welcome() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1)
  const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone
  const setup = ios && !installed
  return `<section class="welcome">
    <h1 class="display brand">${icon('lift')} REP CLUB</h1>
    <div class="splash"><img src="/art/Mascot.png" alt=""><h2 class="display">${setup?'ADD TO YOUR<br>HOME SCREEN':'PAIR YOUR<br>MAC'}</h2></div>
    ${setup?`<h2>Install once in Safari</h2>
      <p>Tap Share, then <b>Add to Home Screen</b>. Keep <b>Open as Web App</b> on and tap Add.</p>
      <p>Open the new Rep Club icon to pair it with your Mac. Use that icon for every workout.</p>`:`
      <h2>Connect your training log</h2>
      <p>On your Mac, open <b>Pair iPhone.command</b>. Enter its one-time code here while both devices are on the same Wi-Fi.</p>
      <form data-form="pair"><input class="code" name="code" aria-label="Pairing code" type="text" autocomplete="one-time-code" placeholder="8-digit code" inputmode="numeric" maxlength="9" required>
      <button type="submit" id="install" class="pill black wide" disabled>Pair &amp; open</button></form>
      <p class="hint">If you’ve used Rep Club before, your latest Mac backup will load automatically.</p>`}
    <p id="pair-error" class="error" role="alert"></p>
    <p class="hint" id="offline-ready"></p>
    </section>`
}

function backupPage() {
  return topBar('Backups & settings')+`<section class="card">
    <h2 data-backup></h2><p id="mac-state"></p><small id="offline-ready"></small>
    ${button('sync','Back up now','pill flame wide')}
    <div id="reconnect" hidden>${button('reconnect','Pair again','pill outline wide')}</div>
    <div id="conflict" hidden><h3>Two versions found</h3>
    <p>Your Mac has a different copy. Nothing will be overwritten automatically. Export this device’s log before choosing which one to use.</p>
    ${button('choose-local','Use this device’s copy','pill black wide')}
    ${button('choose-mac','Use latest Mac backup','pill outline wide')}</div>
    <div id="update" hidden><h3>New version ready</h3><p>Back up pending changes first. Open workouts are saved.</p>${button('update','Update Rep Club','pill black wide')}</div>
    </section>
    <h2>Recovery</h2>
    ${button('versions',icon('archive')+' Restore from Mac','row wide')}
    ${button('export','Export log to file','row wide')}
    ${button('import','Restore from file','row wide')}
    ${button('undo','Recover previous local save','row wide')}
    <input type="file" id="file" hidden accept=".json,application/json">
    <p class="hint">Backups include your measurements and workout history. Keep exported files private. When away, your phone holds changes until you open Rep Club with your Mac awake on home Wi-Fi.</p>
    <h2>About</h2><p class="hint">Rep Club runs locally. No trackers or cloud sync. Mac copies stay outside the app installation.</p>
    ${button('ladder','Rank guide & data sources','row wide')}`
}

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
    connection()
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
  connection()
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

function setValues(form) {
  const obj = Object.fromEntries(new FormData(form))
  const pounds = Number(obj.pounds.trim().replace(',','.'))
  const reps = Number(obj.reps)
  const m = workout(log()).movements[Number(form.dataset.index)]
  if (!validSet({pounds,reps}) || !/^\d+(?:[.,]\d{1,2})?$/.test(obj.pounds.trim()) || (pounds<=0 && m.exercise.equipment!=='Bodyweight')) {
    throw new Error('Enter a weight and a whole number of reps. Use 0 for unweighted sets.')
  }
  return {pounds:Math.round(pounds*100)/100,reps}
}

function saveDraft(form) {
  const m = workout(log()).movements[Number(form.dataset.index)]
  drafts[m.exercise.id] = Object.fromEntries(new FormData(form))
}

function restored(data) {
  validate(data)
  const count = data.history.length
  confirmChange('Restore this copy?',`${count} workouts, ${data.routines.length} routines. This replaces your current log on this device. Older Mac backups remain available.`,'Restore',async()=>{
    await store.save(d=>{for(const key of Object.keys(d)) delete d[key]; Object.assign(d,data)})
    drafts = {}
    chosen = metric = null
    root()
    toast('Log restored')
  })
}

async function listBackups() {
  const versions = await store.snapshots()
  if (!versions.length) return toast('No Mac backups yet.')
  const days = Map.groupBy ? Map.groupBy(versions,v=>dayKey(new Date(v.time))) : null
  const row = v=>button('restore-mac',new Date(v.time).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',second:'2-digit'})+'<small>Restore</small>','row wide',null,v.id)
  const body = days?[...days.entries()].map(([day,rows],i)=>`<details ${i===0?'open':''}><summary>${day} · ${rows.length} saves</summary>${rows.map(row).join('')}</details>`).join(''):
    versions.map(v=>button('restore-mac',clock(v.time),'row wide',null,v.id)).join('')
  modal('Mac backups',body)
}

async function act(action,key,buttonEl) {
  const n = Number(key)
  const data = log()
  switch (action) {
    case 'tab': return root(key)
    case 'back': return back()
    case 'close': return sheet.close()
    case 'confirm': sheet.close(); return alertAction()
    case 'backups': return go('backups')
    case 'update': return store.applyUpdate()
    case 'sync': await store.sync(); return toast(store.status.phase==='backed'?'Mac backup confirmed':'Check your Mac connection and backup status.')
    case 'reconnect': return modal('Pair again','<form data-form="pair"><input name="code" class="code" inputmode="numeric" placeholder="One-time code" required>'+submit('Pair')+'</form>')
    case 'versions': return listBackups()
    case 'restore-mac': return restored(await store.getSnapshot(key))
    case 'undo': {
      const previous = await store.previousLog()
      if (!previous) return toast('No earlier save on this device.')
      return restored(previous)
    }
    case 'choose-local':
    case 'choose-mac':
      return confirmChange('Choose a copy','Your older Mac saves are kept. Export any unsynced edits before switching copies.','Use this copy',async()=>{
        await store.resolveConflict(action==='choose-local')
        drafts = {}
        render()
      })
    case 'export': {
      const url = URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
      const link = document.createElement('a')
      link.href = url
      link.download = 'Rep Club '+dayKey(new Date())+'.json'
      link.click()
      setTimeout(()=>URL.revokeObjectURL(url),60000)
      return
    }
    case 'import': $('#file').click(); return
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
    case 'save-routine': {
      const {id,name,exercises} = edit
      if (!name.trim() || !exercises.length) throw new Error('Name your routine and add at least one exercise.')
      await store.save(d=>{
        const record = {id,name:name.trim(),exercises}
        if (edit.fresh) d.routines.push(record)
        else d.routines[d.routines.findIndex(r=>r.id===id)] = record
      })
      return back()
    }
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
      await store.save(d=>{
        const w = workout(d)
        if (w.finished && w.movements.length===1 && w.movements[0].sets.length===1) throw new Error('Delete this workout instead of removing its only set.')
        w.movements[i].sets.splice(j,1)
        if (w.finished && !w.movements[i].sets.length) w.movements.splice(i,1)
      })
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
    const code = values.code.replace(/\s+/g,'')
    if (!/^\d{8}$/.test(code)) throw new Error('Enter the eight digits shown on your Mac.')
    if ($('#install')) $('#install').textContent = 'Connecting…'
    try { await store.pair(code) }
    finally { if ($('#install')) $('#install').textContent = 'Pair & open' }
    sheet.close()
    root()
    return
  }
  if (action==='log' || action==='edit') {
    const set = setValues(form)
    const index = Number(form.dataset.index)
    const e = workout(log()).movements[index].exercise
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
      const previous = data.profile
      const p = {...previous,division:values.division, weight:Number(values.weight), inches:Number(values.feet)*12+Number(values.inches)}
      p.age = values.age ? Number(values.age) : null
      p.experience = values.experience==='Not set'?null:values.experience
      if (previous?.weight!==p.weight || !p.weighIns?.length) weigh(p,p.weight)
      data.profile=p
    } else if (action==='weight') {
      const p = data.profile
      if (!p.weighIns?.length && values.day!==dayKey(new Date())) weigh(p,p.weight)
      if (form.dataset.key) p.weighIns = p.weighIns.filter(w=>w.date!==Number(form.dataset.key))
      weigh(p,Number(values.pounds),values.day)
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
    if (file.size>32*1024*1024) throw new Error('File is too large.')
    try { restored(JSON.parse(await file.text())) }
    catch { throw new Error('Unable to read this backup. Your current data is unchanged.') }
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
  await store.startStorage(connection)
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
