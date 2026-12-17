import { library } from './catalog.js'
import { asDate, dayKey, maxEstimate, measure, relative } from './model.js'
import { tiers, unit, repCap } from './ranks.js'
import { art, badge, back, button, icon, esc, meter, dateLabel, number, rating, setLabel, plot, exerciseLabel, empty } from './ui.js'

export function tabs(selected) {
  return [['Workout','lift'],['History','calendar'],['Progress','chart'],['Ranks','trophy'],['Profile','user']]
    .map(([name,symbol])=>button('tab', icon(symbol)+'<span>'+name+'</span>',name===selected?'chosen':'',name,name)).join('')
}

function week(log) {
  const today = new Date()
  const start = new Date(today)
  start.setDate(today.getDate()-today.getDay())
  const trained = new Set(log.history.map(w=>dayKey(asDate(w.date))))
  return '<div class="week">' + Array.from({length:7},(_,i)=>{
    const d = new Date(start)
    d.setDate(start.getDate()+i)
    const hit = trained.has(dayKey(d))
    return `<div class="${i===today.getDay()?'today':''} ${hit?'trained':''}" aria-label="${d.toDateString()}${hit?', worked out':''}">
       <span>${d.toLocaleString('en-US',{weekday:'short'})}</span><b>${d.getDate()}</b></div>`
  }).join('')+'</div>'
}

function overall(summary,profile) {
  const r = summary.overall
  if (!r) return `${badge(null)}<span class="grow"><strong>Overall rank</strong><small>${profile?'Finish a ranked lift to qualify':'Set up your profile'}</small></span>`
  return `${badge(r)}<span class="grow"><span class="flex fine"><b>Overall rank</b><span>${summary.count} of ${library.length} lifts</span></span>
  <span class="flex"><strong>${r.name}</strong><b class="gold">${r.lp} LP</b></span>${meter(r)}</span>`
}

function routineRow(r,active) {
  const parts = [...new Set(r.exercises.map(e=>e.muscle))]
  const text = parts.length === 1 ? (r.exercises[0].name + (r.exercises.length > 1 ? ` + ${r.exercises.length-1} more` : '')) : parts.slice(0,3).join(' · ')
  const image = parts.includes('Chest') && parts.includes('Back') ? 'Barbell' : ({Chest:'Dumbbell',Shoulders:'Dumbbell',Back:'Cable',Arms:'Arm',Legs:'Shoe'})[parts[0]] ?? 'Plate'
  return `<div class="row routine">
    ${button('routine',art(image)+`<span class="grow"><strong>${esc(r.name)}</strong><small>${esc(text)}</small></span>`,'line grow','Edit '+r.name,r.id)}
    ${active?'':button('start',icon('play',true),'round black','Start '+r.name,r.id)}
  </div>`
}

export function home(log,summary) {
  return `<div class="flex brand"><h1 class="display">${icon('lift')} REP CLUB</h1>
  ${button('backups','<span data-backup></span>','sync','Mac backup status')}</div>
  <small id="mac-status"></small>
  ${week(log)}
  ${button('ranks',overall(summary,log.profile),'rank-strip ink line','Overall rank')}
  ${button(log.active?'resume':'quick',`<span><b class="display">${log.active?'IN<br>PROGRESS':'QUICK<br>START'}</b>
  <span class="pill black">${log.active?'Resume':'Start workout'}${icon('play',true)}</span></span>
  <img src="/art/Mascot.png" alt="">`,'hero '+(log.active?'live':''),log.active?'Resume workout':'Start workout')}
  <div class="flex section"><h2>Routines</h2>${button('routine',icon('plus')+' New','pill outline','New routine')}</div>
  ${log.routines.map(r=>routineRow(r,log.active)).join('')}
  ${button('library',icon('grid')+' Exercise library','pill outline wide')}
  ${button('backups',icon('archive')+' Backups & settings','text wide')}`
}

function counter(type,value,idx) {
  const weight = type!=='Reps'
  return `<div class="counter"><span>${type}</span><div>
    ${button('step',icon('minus'),'step','Decrease '+type,-1)}
    <input name="${weight?'pounds':'reps'}" aria-label="${type}" inputmode="${weight?'decimal':'numeric'}" autocomplete="off" placeholder="0" value="${value??''}" data-draft="${idx}">
    ${button('step',icon('plus'),'step','Increase '+type,1)}</div></div>`
}

export function entry(e,set,idx) {
  const label = e.equipment==='Bodyweight' ? 'Added lb' : e.equipment==='Dumbbell' ? 'Lb each' : e.id==='singlePushdown' ? 'Lb per arm' : 'Weight (lb)'
  return `<div class="counters">${counter(label,set?.pounds ?? (e.equipment==='Bodyweight'?0:''),idx)}${counter('Reps',set?.reps ?? 8,idx)}</div>`
}

export function workout(log,w,drafts) {
  const live = w.finished == null
  const count = w.movements.reduce((n,m)=>n+m.sets.length,0)
  const body = w.movements.map(({exercise:e,sets},i)=>{
    const lastTime = live && log.history.find(x=>x.movements.some(m=>m.exercise.id===e.id))
    const oldSets = lastTime?.movements?.find(m=>m.exercise.id===e.id)?.sets ?? []
    const initial = drafts[e.id] ?? sets.at(-1) ?? oldSets[0]
    return `<article id="lift-${i}" class="card exercise">
    <div class="line">${exerciseLabel(e)}${live?button('swap',icon('swap')+' Swap','pill compact','Swap '+e.name,i)+button('remove-lift',icon('minus'),'round subtle','Remove '+e.name,i):''}</div>
    ${oldSets.length?`<p class="hint">Last time &nbsp; ${oldSets.map(setLabel).join(' · ')}</p>`:''}
    ${sets.map((set,index)=>button('edit-set',`${icon('check')} Set ${index+1}<b>${setLabel(set)}</b>${icon('edit')}`,'logged','Edit set '+(index+1)+' '+e.name,i+':'+index)).join('')}
    ${live?`<form data-form="log" data-index="${i}">${entry(e,initial,i)}<button class="pill flame wide" type="submit">${icon('check')} Log set</button></form>`:''}
    </article>`
  }).join('')
  return `<header class="top">${button('back',live?icon('down'):icon('close'),'round',live?'Minimize':'Close')}
  ${button('rename',esc(w.name)+icon('edit'),'text name','Rename workout')}
  ${live?`<button class="text" data-do="finish" ${count?'':'disabled'}>Finish</button>`:'<span></span>'}</header>
  <div class="flex summary"><span>${live?icon('clock')+' <b data-elapsed></b>':dateLabel(w.date)+' · '+Math.max(1,Math.round((w.finished-w.date)/60))+' min'}</span><b>${count} set${count===1?'':'s'}</b></div>
  ${body||empty('Choose your first lift','Pick a favorite or browse the library.','Barbell')}
  ${live?button('add-lifts',icon('plus')+' Add exercises','pill black wide'):''}
  ${button('discard',live?'Discard workout':'Delete workout','danger text wide')}`
}

export function historyPage(log) {
  return '<h1>History</h1>' + (log.history.map(w=>button('history-detail',
    `<span class="fine flex">${dateLabel(w.date)} <span>${asDate(w.date).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})}</span></span>
     <strong>${esc(w.name)}</strong>${w.movements.map(m=>{
       const best = [...m.sets].sort((a,b)=>b.pounds-a.pounds||b.reps-a.reps)[0]
       return `<span class="flex history-set"><span>${m.sets.length} × ${esc(m.exercise.name)}<small>${m.exercise.equipment}</small></span>
       <b>${setLabel(best)}</b></span>`
     }).join('')}`,'card session wide',w.name,w.id)).join('') || empty('No workouts yet','Finished workouts appear here.','Shoe'))
}

export function progress(log,selected,metric) {
  const heading = '<h1>Progress</h1>'
  const items = new Map(log.history.flatMap(w=>w.movements.map(m=>[m.exercise.id,m.exercise])))
  if (!items.size) return heading + empty('No lifts yet','Finish a workout to see your first personal best.','Dumbbell')
  const e = items.get(selected) ?? items.values().next().value
  const bodyweight = e.equipment==='Bodyweight'
  const modes = ['Weight','Reps']
  if (!bodyweight) modes.push('Est. max')
  if (measure(e)!=='reps' && log.profile) modes.push('× BW')
  if (!modes.includes(metric)) metric = bodyweight?'Reps':'Weight'
  const sessions = log.history.flatMap(w=>{
    const m = w.movements.find(m=>m.exercise.id === e.id)
    if (!m) return []
    const rel = relative(log.profile,w,m)
    let value
    if (metric==='× BW') value = rel?.ratio
    else if (metric==='Est. max') value = Math.max(0,...m.sets.filter(s=>s.reps<=10).map(s=>Math.round(maxEstimate(s.pounds,s.reps)))) || null
    else value = Math.max(...m.sets.map(s=>metric==='Weight'?s.pounds:s.reps))
    return [{date:w.date,value,sets:m.sets,rel}]
  })
  const points = sessions.filter(s=>s.value!=null).sort((a,b)=>a.date-b.date)
  const units = metric==='× BW'?'× bodyweight':metric==='Reps'?'reps':bodyweight?'lb added':'lb'
  return heading+`<label class="card line select-lift">${exerciseLabel(e)}${icon('down')}
    <select id="progress-choice" aria-label="Exercise">${[...items.values()].map(x=>`<option value="${x.id}" ${x.id===e.id?'selected':''}>${esc(x.name)} · ${x.equipment}</option>`).join('')}</select></label>
    <div class="card">
      <div class="segments">${modes.map(m=>button('metric',m,metric===m?'on':'',m,m)).join('')}</div>
      ${points.length?`<p class="eyebrow">Personal best</p><div class="stat"><b class="display">${number(Math.max(...points.map(p=>p.value)))}</b> ${units}</div>${plot(points,units)}`:''}
      ${metric==='Est. max'?'<p class="hint">Uses sets of 1 to 10 reps. A single counts at the actual load.</p>':''}
      ${metric==='× BW'?'<p class="hint">Heaviest load divided by your weight that day. An asterisk marks earlier sessions using current weight.</p>':''}
    </div>
    <h2>Sessions</h2>
    ${sessions.map(s=>`<div class="row"><div class="grow"><b>${dateLabel(s.date)}</b><small>${s.sets.map(setLabel).join(' · ')}</small></div>
      ${metric==='× BW'&&s.rel?`<b>${number(s.rel.ratio)}×${s.rel.estimated?'*':''}</b>`:''}</div>`).join('')}`
}

export function profileLine(p) {
  return [p.division==='M'?'Men':'Women',p.age?'Age '+p.age:null,number(p.weight)+' lb',Math.floor(p.inches/12)+'′ '+p.inches%12+'″'].filter(Boolean).join(' · ')
}

export function profilePage(log) {
  const profile = log.profile
  if (!profile) return `<h1>Athlete profile</h1>${empty('Your strength, in context','Add your measurements to compare lifts and track strength relative to your weight. Age and training experience are optional.','Arm')}
    ${button('edit-profile','Set up profile','pill black wide')}${button('backups',icon('backup')+' Backups & settings','text wide')}`
  const weights = profile.weighIns ?? []
  const best = new Map()
  for (const w of log.history) for (const m of w.movements) {
    const result = relative(profile,w,m)
    if (result && result.ratio > (best.get(m.exercise.id)?.ratio ?? 0)) best.set(m.exercise.id,{...result,e:m.exercise})
  }
  const records = [...best.values()].sort((a,b)=>b.ratio-a.ratio)
  return `<div class="flex"><h1>Athlete profile</h1>${button('edit-profile','Edit','text')}</div>
  <div class="line profile">${art('Arm')}<div><strong>${profileLine(profile)}</strong><small>${profile.experience?profile.experience+' of training':'Training experience not set'}</small></div></div>
  <section class="card"><div class="flex"><div><div class="eyebrow">Bodyweight</div>
    <div class="stat"><b class="display">${number(profile.weight)}</b> lb</div></div>
    ${button('weigh',icon('plus')+' Log weight','pill flame')}</div>
    ${plot(weights.map(w=>({date:w.date,value:w.pounds})),'lb')}
    ${button('weights','Weight history <small>'+ (weights.length?dateLabel(weights.at(-1).date,false):'')+'</small>','flex wide text border-top')}</section>
  ${button('backups',icon('backup')+' Backups & settings','pill outline wide')}
  <h2 class="section">Relative strength</h2>
  <p class="hint">Your best logged load divided by bodyweight on that day. Lifting 225 lb at 150 lb is 1.5×.</p>
  ${records.map(({e,ratio,estimated})=>button('progress-lift',exerciseLabel(e)+`<strong>${number(ratio)}×${estimated?'*':''}</strong>`,'row wide',e.name+' progress',e.id)).join('') || '<p>Finish a weighted lift to see your best ratios.</p>'}
  ${records.length?'<p class="hint">Dumbbells use one hand. Dips, chin-ups and pull-ups include bodyweight. * Earlier entries without a weigh-in use your current weight.</p>':''}
  <h2>Age comparisons</h2><p class="hint">The six peer lifts match ages 18 to 90 with at least 30 comparable results. Gym standards use any matching age tables in your imported backup. No measurements leave your home network.</p>
  ${button('ranks','See ranks','pill outline wide')}`
}

export function rankRows(rows,summary) {
  return rows.map(e=>{
    const s = summary.lifts.get(e.id), r = s?.current
    return button('rank-detail',`${badge(r)}<span class="grow"><strong>${e.name}</strong>
      ${r?`<b>${r.name} · ${r.lp} LP</b>`:''}<small>${e.equipment} · ${s?.type ?? e.muscle}</small></span>
      ${r?'<b>'+rating(r.value)+'</b>':''}`,'row wide rank-row',e.name+' '+e.equipment,e.id)
  }).join('') || empty('No matches','Try a different exercise or muscle group.')
}

export function ranksPage(log,summary) {
  return `<div class="flex"><h1>Ranks</h1>${button('ladder','Ladder','pill outline')}</div>
  <div class="rank-intro">${log.profile?
    `<div class="rank-strip ink line">${overall(summary,log.profile)}</div>
    ${summary.count?`<p class="hint">Rank score · ${rating(summary.overall.value)}/100. Your best score on each lift counts once.</p>`:''}
    ${button('profile','<span class="grow"><strong>Athlete profile</strong><small>'+profileLine(log.profile)+'</small></span>'+icon('user'),'row wide')}`:
    button('edit-profile','<span class="grow"><b class="display">FIND YOUR<br>RANK</b><strong>Set up profile</strong></span>'+badge({tier:'Challenger'}),'line ink wide setup')}
  </div><div class="flex section"><h2>Ranked lifts</h2></div>
  <label class="search">${icon('search')}<input id="rank-search" type="search" placeholder="Exercise, equipment or muscle" aria-label="Search ranks"></label>
  <section id="rank-list"></section><p class="hint">Gym standards by FitnessVolt · CC BY 4.0</p>`
}

export function rankDetail(log,e,s) {
  const r = s?.current
  const lead = back(e.name)
  const content = r ? `<div class="ink award">${badge(r)}<h2 class="display">${r.name.toUpperCase()}</h2>
    <strong class="gold">${r.lp} LP</strong>${meter(r)}<strong>${s.score} ${unit(e)}</strong>
    <span>${s.type==='Peer results'?'Above '+rating(r.value)+'% of matching results':s.type+' · '+rating(r.value)+'/100'}</span></div>
    ${s.promotion?`<div class="row">${badge({tier:s.promotion.name.split(' ')[0]})}<div><strong>Next up · ${s.promotion.name}</strong><small>${s.promotion.score} ${unit(e)}</small></div></div>`:'<h3>Highest rank reached</h3>'}` :
    `<section class="card empty">${badge(null)}<h2>Unranked</h2><p>${log.profile?'Finish a workout with this exercise.':'Set up your profile to unlock ranks.'}</p>
    ${log.profile?'':button('edit-profile','Set up profile','pill black')}</section>`
  let source = ''
  if (s?.type==='Peer results') source = `<b>${s.total.toLocaleString()} matching results · ${s.ages}</b><p>${e.id==='bench'?'OpenPowerlifting raw bench results from full meets. Height is unavailable.':'Self-reported CrossFit results within two inches of your height.'} Matches your division and 10 lb weight range. Age groups under 30 results use all adult ages.</p>`
  if (s?.type==='Gym standard') source = `<p>Symmetric Strength · ${s.band} class · ${s.ages} · ${s.total.toLocaleString()} results</p>
    <p>Estimated between published reference loads. <a href="https://fitnessvolt.com/strength-standards/" rel="noreferrer" target="_blank">Powered by FitnessVolt</a></p>`
  if (s?.type==='Game target') source = `<b>Gold IV starts at ${s.gold} ${unit(e)}.</b><p>Game targets use ${measure(e)==='reps'?'fixed rep goals':'a multiple of bodyweight'}. These points do not represent a peer percentile.</p>`
  return lead+content+`<section class="details"><h3>${e.equipment} · ${s?.type ?? e.muscle}</h3>${source}
    <p>${measure(e)==='reps'?(e.id==='crossfitPullUp'?'Use unweighted sets only.':'Your highest rep count sets your score.'):
      'Singles use actual load. Longer sets score load × (1 + reps ÷ 30), up to '+repCap(e)+' reps.'}</p>
    ${e.equipment==='Dumbbell'?'<p>Use the weight of one dumbbell.</p>':''}
    ${e.id==='singlePushdown'?'<p>Use the cable weight and rep count for one arm.</p>':''}
    ${measure(e)==='total'?'<p>Only enter added weight. Bodyweight is included automatically.</p>':''}</section>
    ${button('ladder','View rank ladder','pill outline wide')}`
}

export function ladder() {
  return back('Rank ladder')+`<section class="ink ladder">${tiers.map(({name:tier,minimum:min})=>`<div class="line">${badge({tier})}<strong class="grow">${tier}</strong><b class="gold">${min} pts</b></div>`).join('')}</section>
    <section class="details"><h2>How to climb</h2>
    <p>Iron through Diamond have four divisions, IV to I. At 100 LP you move up. Master, Grandmaster and Challenger share a continuous point scale starting at 0, 200 and 500 LP.</p>
    <p>Your overall rank averages the best unrounded scores across the library exercises you’ve logged. Skipped and custom exercises are excluded.</p>
    <h3>How scores work</h3>
    <p>Peer results measure how many scores you beat. Ties don’t count. Age matching uses 18 to 24, five-year groups through age 74, and 75 to 90. Small groups fall back to all ages, then a game target.</p>
    <p>Gym standards estimate scores using seven published loads. Game targets use bodyweight or reps. Double the Gold IV target earns Grandmaster.</p>
    <p>Tables adapted from OpenPowerlifting, CrossFit Athletes by Ulrik Thyge Pedersen (CC BY 4.0) and Symmetric Strength.</p>
    <a href="https://fitnessvolt.com/strength-standards/" rel="noreferrer" target="_blank">Powered by FitnessVolt · CC BY 4.0</a></section>`
}
