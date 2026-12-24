import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serve, credentials } from './service.mjs'

process.umask(0o077)
const root = join(homedir(), 'Library/Application Support/Rep Club')
const config = JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8'))
const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const server = serve({ root, dist, ...config })
server.listen(config.port, '0.0.0.0')
setInterval(() => server.setSecureContext(credentials(root)), 86400000).unref()
