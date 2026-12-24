import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  renameSync,
  openSync,
  closeSync,
  fsyncSync,
} from 'node:fs'
import { join, dirname } from 'node:path'
import { validate, validId } from '../dist/validation.js'

export function atomicWrite(file, value) {
  const temp = file + '.partial'
  writeFileSync(temp, value, { mode: 0o600, flush: true })
  renameSync(temp, file)
  const directory = openSync(dirname(file), 'r')
  try {
    fsyncSync(directory)
  } finally {
    closeSync(directory)
  }
}

export function archive(folder) {
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const list = readdirSync(folder)
    .filter((file) => /^\d{14}-[0-9a-f-]{36}\.json$/i.test(file))
    .sort()
    .map((file) => ({ time: Number(file.slice(0, 14)), id: file.slice(15, -5), file }))
  const latest = () => list.at(-1)
  function read(item) {
    if (!item) return null
    const log = validate(JSON.parse(readFileSync(join(folder, item.file), 'utf8')))
    return { id: item.id, time: item.time, log }
  }
  return {
    head: () => (latest() ? { id: latest().id, time: latest().time } : null),
    versions: () =>
      list
        .slice()
        .reverse()
        .map(({ id, time }) => ({ id, time })),
    get: (key) => read(key === 'latest' ? latest() : list.find((item) => item.id === key)),
    save({ base, id, log }) {
      if (!validId(id) || (base !== null && !validId(base))) throw new Error('Invalid backup')
      const current = latest()
      if (current?.id === id) {
        if (JSON.stringify(read(current).log) !== JSON.stringify(log))
          throw new Error('Revision already used')
        return { id, time: current.time }
      }
      if ((current?.id ?? null) !== base) return null
      if (list.some((item) => item.id === id)) throw new Error('Revision already used')
      const time = Math.max(Date.now(), (current?.time ?? 0) + 1)
      const file = String(time).padStart(14, '0') + '-' + id + '.json'
      atomicWrite(join(folder, file), JSON.stringify(validate(log)))
      list.push({ file, id, time })
      return { id, time }
    },
  }
}
