import { writeFileSync, readFileSync } from 'node:fs'
import { randomInt, createHash } from 'node:crypto'
import { join } from 'node:path'
import { homedir } from 'node:os'

const home = join(homedir(), 'Library/Application Support/Rep Club')
const { host, port } = JSON.parse(readFileSync(join(home, 'settings.json'), 'utf8'))
const code = String(randomInt(100000000)).padStart(8, '0')
const digest = createHash('sha256').update(code).digest('hex')
writeFileSync(join(home, 'pair.json'), JSON.stringify({ digest, expires: Date.now() + 900000 }), {
  mode: 0o600,
})
console.log('\n   REP CLUB      Pair a phone\n')
console.log('   https://' + host + ':' + port + '/')
console.log('\n   One-time code       ' + code.slice(0, 4) + ' ' + code.slice(4))
console.log('\n   Enter this code in the Home Screen app within 15 minutes.')
console.log('   Use it only on your own phone. Run this shortcut again for a fresh code.\n')
