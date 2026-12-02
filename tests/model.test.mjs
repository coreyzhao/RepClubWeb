import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {library} from '../dist/catalog.js'
import {rankings, rank, ageBand} from '../dist/ranks.js'
import {validate, freshLog, startWorkout, finishWorkout, swap, id, weigh, relative} from '../dist/model.js'

const json = file => JSON.parse(readFileSync(new URL('../dist/'+file+'.json',import.meta.url)))
const tables = {peers:json('Benchmarks'),gym:json('GymStandards')}
const user = () => ({division:'M',weight:170,inches:70})
const set = (pounds,reps=8) => ({id:id(),pounds,reps})

test('the full training split is editable and session swaps preserve previous sets',()=>{
  const data = freshLog()
  assert.deepEqual(data.routines.map(r=>r.name),['Push','Pull','Chest & Back','Arms','Legs'])
  const workout = startWorkout(data.routines[0])
  data.active=workout
  swap(workout.movements,'bench',library.find(e=>e.id==='dbBench'))
  assert.equal(workout.movements[0].exercise.id,'dbBench')
  workout.movements[0].sets.push(set(25))
  swap(workout.movements,'dbBench',library[0])
  assert.equal(workout.movements[1].sets[0].pounds,25)
  assert.equal(workout.movements[0].sets.length,0)
  assert.equal(data.routines[0].exercises[0].id,'bench')
  finishWorkout(data)
  assert.equal(validate(data).history[0].movements.length,1)
})

test('all 56 lifts count once in both divisions',()=>{
  for (const division of ['M','F']) {
    const data = freshLog()
    data.profile={...user(),division}
    data.active=startWorkout()
    for(const exercise of library) {
      const weight = exercise.equipment==='Bodyweight'?0:35
      data.active.movements.push({exercise,sets:[set(weight,12),set(weight,12)]})
    }
    assert.equal(rankings(data,tables).count,0)
    finishWorkout(data)
    const summary=rankings(validate(data),tables)
    assert.equal(summary.count,56)
    const rows=[...summary.lifts.values()]
    assert.deepEqual(['Peer results','Gym standard','Game target'].map(type=>rows.filter(s=>s.type===type).length),[6,8,42])
    for(const s of rows) if(s.promotion) {
      assert.ok(s.promotion.score>s.score)
      assert.ok(s.rate(s.promotion.score-1)<s.current.next)
      assert.ok(s.rate(s.promotion.score)>=s.current.next)
    }
  }
})

test('bench, squat and age-matched results reproduce native ranks',()=>{
  const data=freshLog()
  data.profile=user()
  data.active=startWorkout()
  data.active.movements=[{exercise:library[0],sets:[set(220)]},{exercise:library[1],sets:[set(290)]}]
  finishWorkout(data)
  const regular=rankings(data,tables)
  assert.equal(regular.overall.name,'Gold I')
  assert.equal(regular.overall.lp,77)
  const bench=regular.lifts.get('bench')
  assert.equal(bench.current.lp,57)
  assert.equal(bench.promotion.score,282)
  data.profile.age=25
  const age=rankings(data,tables).lifts.get('bench')
  assert.equal(age.current.lp,33)
  assert.equal(age.total,3628)
  assert.equal(age.promotion.score,288)
  assert.equal(ageBand(17),null)
  assert.equal(ageBand(75),75)
  assert.equal(rank(99.9).tier,'Challenger')
})

test('weights follow training dates and corrections replace same-day entries',()=>{
  const p=user()
  weigh(p,175,'2025-01-05')
  weigh(p,151,'2025-01-01')
  weigh(p,150,'2025-01-01')
  assert.equal(p.weight,175)
  assert.equal(p.weighIns.length,2)
  assert.equal(relative(p,{date:p.weighIns[0].date},{exercise:library[0],sets:[set(225)]}).ratio,1.5)
})

test('malformed imports, duplicate records and invalid versions are refused',()=>{
  const data=freshLog()
  data.routines[0].exercises.push(data.routines[0].exercises[0])
  assert.throws(()=>validate(data))
  assert.throws(()=>validate({...freshLog(),routineVersion:10}))
  assert.throws(()=>validate({...freshLog(),profile:{...user(),weight:-1}}))
})
