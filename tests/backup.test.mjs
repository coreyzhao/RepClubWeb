import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { freshLog, id } from '../dist/model.js'
import { archive } from '../mac/archive.mjs'

test('save, retry, conflicting phone, interrupted write, restart and restore', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'repclub-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const db = archive(folder)
  const first = { id: id(), log: freshLog(), base: null }
  const receipt = db.save(first)
  assert.deepEqual(db.save(first), receipt)
  const second = { id: id(), log: { ...first.log, pinned: ['bench'] }, base: first.id }
  db.save(second)
  assert.equal(db.save({ id: id(), log: freshLog(), base: first.id }), null)
  assert.throws(() => db.save({ id: id(), log: {}, base: second.id }))
  writeFileSync(join(folder, 'bad.json.partial'), '{')
  const restarted = archive(folder)
  assert.equal(restarted.versions().length, 2)
  assert.deepEqual(restarted.get('latest').log, second.log)
  restarted.save({ id: id(), log: restarted.get(first.id).log, base: second.id })
  assert.deepEqual(restarted.get('latest').log, first.log)
  assert.deepEqual(restarted.get(second.id).log, second.log)
})
