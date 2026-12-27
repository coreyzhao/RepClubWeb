import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, symlinkSync, writeFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir, homedir } from 'node:os'
import { request } from 'node:https'
import { createHash, randomInt } from 'node:crypto'
import { once } from 'node:events'
import { freshLog, id } from '../dist/model.js'
import { serve } from '../mac/service.mjs'

const installation = join(homedir(), 'Library/Application Support/Rep Club')
const configFile = join(installation, 'settings.json')

test(
  'local HTTPS protects reads, pairing is single use and a new install restores the latest save',
  { skip: !existsSync(configFile) },
  async (t) => {
    const { host } = JSON.parse(readFileSync(configFile, 'utf8'))
    const root = mkdtempSync(join(tmpdir(), 'repclub-service-'))
    symlinkSync(join(installation, 'TLS'), join(root, 'TLS'))
    const server = serve({ root, dist: resolve('dist'), host, port: 8743, subnet: 'none' })
    t.after(() => {
      server.close()
      rmSync(root, { recursive: true, force: true })
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    function send(path, token, body, origin) {
      return new Promise((resolve, reject) => {
        const headers = { host: host + ':8743', 'Content-Type': 'application/json' }
        if (origin) headers.origin = origin
        if (token) headers.authorization = 'Bearer ' + token
        const req = request(
          {
            host: '127.0.0.1',
            servername: host,
            headers,
            port: server.address().port,
            path,
            method: body ? 'POST' : 'GET',
            ca: readFileSync(join(root, 'TLS/issuer.pem')),
          },
          (response) => {
            let data = ''
            response.on('data', (chunk) => {
              data += chunk
            })
            response.on('end', () => resolve({ status: response.statusCode, data }))
          }
        )
        req.on('error', reject)
        req.end(body ? JSON.stringify(body) : undefined)
      })
    }
    function pair() {
      const code = String(randomInt(10000000, 99999999))
      const digest = createHash('sha256').update(code).digest('hex')
      writeFileSync(join(root, 'pair.json'), JSON.stringify({ digest, expires: Date.now() + 10000 }))
      return code
    }
    assert.equal((await send('/?source=home')).status, 200)
    const worker = await send('/sw.js')
    assert.equal(worker.status, 200)
    assert.doesNotMatch(worker.data, /__FILES__|__VERSION__/)
    for (const name of [
      'app',
      'chart',
      'progress',
      'model',
      'storage',
      'validation',
      'backups',
      'goals',
      'goalViews',
      'goalActions',
      'rewards',
      'trophies',
    ]) {
      const module = '/' + name + '.js'
      assert.ok(worker.data.includes(module))
      assert.equal((await send(module)).status, 200)
    }
    assert.ok(worker.data.includes('/progress.css'))
    assert.equal((await send('/progress.css')).status, 200)
    assert.equal((await send('/api/versions')).status, 401)
    assert.equal((await send('/api/log/latest')).status, 401)
    const pin = pair()
    assert.equal((await send('/api/pair', null, { code: pin }, 'https://other.invalid')).status, 403)
    assert.equal((await send('/api/pair', null, { code: 'invalid' })).status, 401)
    const { token } = JSON.parse((await send('/api/pair', null, { code: pin })).data)
    assert.equal((await send('/api/pair', null, { code: pin })).status, 401)
    const revision = { id: id(), base: null, log: freshLog() }
    assert.equal((await send('/api/save', token, revision)).status, 200)
    const other = JSON.parse((await send('/api/pair', null, { code: pair() })).data)
    assert.equal(other.head.id, revision.id)
    assert.deepEqual(JSON.parse((await send('/api/log/latest', other.token)).data).log, revision.log)
    assert.equal((await send('/api/save', other.token, { ...revision, id: id() })).status, 409)
    assert.equal((await send('/api/../TLS/server.key', token)).status, 404)
  }
)
