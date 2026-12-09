import { createServer } from 'node:https'
import { createHash, randomBytes, X509Certificate } from 'node:crypto'
import { mkdirSync, existsSync, readFileSync, writeFileSync, readdirSync, unlinkSync,
  renameSync, openSync, closeSync, fsyncSync, statSync } from 'node:fs'
import { join, extname } from 'node:path'
import { gzipSync } from 'node:zlib'
import { validate } from '../dist/model.js'

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const hash = value => createHash('sha256').update(value).digest('hex')
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png',
  '.webmanifest':'application/manifest+json', '.json':'application/json' }

function atomicWrite(file, value) {
  const temp = file + '.partial'
  writeFileSync(temp, value, { mode: 0o600, flush: true })
  renameSync(temp, file)
  const directory = openSync(join(file, '..'), 'r')
  try { fsyncSync(directory) } finally { closeSync(directory) }
}

export function archive(folder) {
  mkdirSync(folder,{ recursive:true, mode:0o700 })
  const list = readdirSync(folder).filter(file => /^\d{14}-[0-9a-f-]{36}\.json$/i.test(file))
    .sort().map(file => ({ time:Number(file.slice(0,14)), id:file.slice(15,-5), file }))
  const latest = () => list.at(-1)
  function read(item) {
    if (!item) return null
    const log = validate(JSON.parse(readFileSync(join(folder,item.file),'utf8')))
    return { id:item.id, time:item.time, log }
  }
  return {
    head: () => latest() ? { id:latest().id, time:latest().time } : null,
    versions: () => list.slice().reverse().map(({id,time}) => ({id,time})),
    get: key => read(key === 'latest' ? latest() : list.find(item => item.id === key)),
    save({ base,id,log }) {
      if (!uuid.test(id) || (base !== null && !uuid.test(base))) throw new Error('Invalid backup')
      const current = latest()
      if (current?.id === id) {
        if (JSON.stringify(read(current).log) !== JSON.stringify(log)) throw new Error('Revision already used')
        return { id, time:current.time }
      }
      if ((current?.id ?? null) !== base) return null
      if (list.some(item => item.id === id)) throw new Error('Revision already used')
      const time = Math.max(Date.now(), (current?.time ?? 0)+1)
      const file = String(time).padStart(14,'0') + '-' + id + '.json'
      atomicWrite(join(folder,file), JSON.stringify(validate(log)))
      list.push({ file,id,time })
      return { id,time }
    }
  }
}

function resources(dist) {
  const assets = new Map()
  const digest = createHash('sha256')
  function add(path, content) {
    const type = mime[extname(path)]
    assets.set(path, { type, content, zipped: type === 'image/png' ? null : gzipSync(content) })
  }
  for (const path of readdirSync(dist, { recursive:true }).sort()) {
    if (path === 'sw.js' || !mime[extname(path)]) continue
    const file = join(dist,path)
    if (!statSync(file).isFile()) continue
    const body = readFileSync(file)
    add('/'+path,body)
    digest.update(path).update(body)
  }
  const worker = readFileSync(join(dist,'sw.js'),'utf8')
  const version = digest.update(worker).digest('hex').slice(0,16)
  const paths = [...assets.keys()]
  const script = worker.replace('__VERSION__',version).replace('__FILES__',JSON.stringify(paths))
  add('/sw.js',Buffer.from(script))
  assets.set('/', assets.get('/index.html'))
  return assets
}

function pairing(root) {
  const devices = join(root,'Devices')
  const file = join(root,'pair.json')
  mkdirSync(devices, { recursive:true,mode:0o700 })
  let attempts = []
  return {
    redeem(code) {
      attempts = attempts.filter(time => time > Date.now()-60000)
      if (attempts.length >= 6 || !existsSync(file)) return null
      attempts.push(Date.now())
      const ticket = JSON.parse(readFileSync(file,'utf8'))
      if (ticket.expires < Date.now() || !/^\d{8}$/.test(code) || ticket.digest !== hash(code)) return null
      const token = randomBytes(32).toString('base64url')
      atomicWrite(join(devices,hash(token)),new Date().toISOString())
      unlinkSync(file)
      attempts = []
      return token
    },
    authorized(header) {
      const token = /^Bearer ([\w-]{43})$/.exec(header ?? '')?.[1]
      return !!token && existsSync(join(devices,hash(token)))
    }
  }
}

export function credentials(root) {
  const tls = join(root,'TLS')
  const now = Date.now()
  const active = readdirSync(tls).filter(name => name.startsWith('leaf-')).sort().reverse()
    .map(name => readFileSync(join(tls,name))).find(cert => {
      const x = new X509Certificate(cert)
      return Date.parse(x.validFrom) <= now && now < Date.parse(x.validTo)
    })
  if (!active) throw new Error('Check the Mac clock and Rep Club certificate validity.')
  return { cert:active, key:readFileSync(join(tls,'server.key')), minVersion:'TLSv1.2' }
}

export function serve({ root, dist, host, port, subnet }) {
  const assets = resources(dist)
  const backups = archive(join(root,'Backups'))
  const auth = pairing(root)
  const address = host + ':' + port

  const server = createServer(credentials(root), async (req,res) => {
    const path = req.url.split('?',1)[0]
    const reply = (status, payload) => {
      res.writeHead(status, { 'Content-Type':'application/json', 'Cache-Control':'no-store' })
      res.end(JSON.stringify(payload))
    }
    const remote = req.socket.remoteAddress
    const local = req.socket.localAddress
    if (remote !== '127.0.0.1' && !(remote.startsWith(subnet) && local.startsWith(subnet))) return reply(403)
    if (req.headers.host?.toLowerCase() !== address || (req.headers.origin && req.headers.origin !== 'https://'+address)) return reply(403)
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; connect-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')

    if ((req.method === 'GET' || req.method === 'HEAD') && assets.has(path)) {
      const asset = assets.get(path)
      const gzip = asset.zipped && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')
      if (gzip) res.setHeader('Content-Encoding','gzip')
      res.writeHead(200, { 'Content-Type':asset.type, 'Cache-Control':'no-cache','Vary':'Accept-Encoding' })
      return res.end(gzip ? asset.zipped : asset.content)
    }
    if (!path.startsWith('/api/')) return reply(404)
    if (path !== '/api/pair' && !auth.authorized(req.headers.authorization)) return reply(401)
    try {
      if (req.method === 'GET') {
        if (path === '/api/head') return reply(200,backups.head())
        if (path === '/api/versions') return reply(200,backups.versions())
        if (path.startsWith('/api/log/')) return reply(200,backups.get(path.slice(9)))
        return reply(404)
      }
      if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') return reply(400)
      const chunks = []
      let length = 0
      for await (const chunk of req) {
        length += chunk.length
        if (length > 32*1024*1024) return reply(413)
        chunks.push(chunk)
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (path === '/api/pair') {
        const token = auth.redeem(body.code)
        return token ? reply(200,{ token, head:backups.head() }) : reply(401)
      }
      if (path !== '/api/save') return reply(404)
      const saved = backups.save(body)
      return saved ? reply(200,saved) : reply(409,backups.head())
    } catch (error) {
      reply(error.code || req.method === 'GET' ? 500 : 400)
    }
  })
  server.requestTimeout = 30000
  server.headersTimeout = 15000
  return server
}
