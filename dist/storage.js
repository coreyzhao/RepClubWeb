import { freshLog, id } from './model.js'
import { keepAwards, tally } from './rewards.js'
import { validate } from './validation.js'

let database
let state
let inFlight = false
let retry
let notify = () => {}
export const status = { phase: 'loading', ready: false, update: null }
export const current = () => state?.log
export const lastBackup = () => state?.synced
export const pending = () => state?.dirty
const paired = () => !!state?.token

function transact(edit) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction('ledger', 'readwrite', { durability: 'strict' })
    const ledger = tx.objectStore('ledger')
    const request = ledger.get('current')
    let record, failure
    request.onsuccess = () => {
      try {
        record = request.result
        const next = edit?.(record)
        if (!next) return
        if (record && record.id !== next.id) ledger.put(record.log, 'previous')
        ledger.put(next, 'current')
        record = next
      } catch (error) {
        failure = error
        tx.abort()
      }
    }
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('Unable to save to this device.'))
    tx.oncomplete = () => {
      state = record
      resolve()
    }
  })
}

export async function startStorage(onChange) {
  notify = onChange
  database = await new Promise((resolve, reject) => {
    const request = indexedDB.open('rep-club-log', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('ledger')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  database.onversionchange = () => database.close()
  await transact()
  if (state) validate(state.log)
  status.phase = paired() ? (state.dirty ? 'pending' : 'backed') : 'unpaired'
  window.addEventListener('online', sync)
  window.addEventListener('pageshow', sync)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || pending()) sync()
  })
  setInterval(() => {
    if (!document.hidden && paired() && (pending() || status.phase === 'offline')) sync()
  }, 45000)
  if (paired()) sync()
}

export async function cacheApp() {
  if (!('serviceWorker' in navigator)) throw new Error('Open the secure Rep Club address in Safari.')
  const registration =
    (await navigator.serviceWorker.getRegistration('/')) ??
    (await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }))
  function check() {
    if (registration.waiting && navigator.serviceWorker.controller) {
      status.update = registration.waiting
      notify()
    }
  }
  registration.onupdatefound = () => registration.installing?.addEventListener('statechange', check)
  check()
  await navigator.serviceWorker.ready
  if (navigator.serviceWorker.controller) registration.update().catch(() => {})
  status.ready = true
  notify()
  navigator.storage?.persist?.().catch(() => {})
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) registration.update().catch(() => {})
  })
}

export function applyUpdate() {
  if (!status.update || pending() || status.phase === 'conflict') return
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
  status.update.postMessage('apply')
}

async function api(path, body, token = state?.token) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12000)
  try {
    const headers = { 'Content-Type': 'application/json' }
    if (token) headers.Authorization = 'Bearer ' + token
    const response = await fetch('/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers,
      cache: 'no-store',
      redirect: 'error',
      body: body && JSON.stringify(body),
      signal: controller.signal,
    })
    const data = await response.json().catch(() => null)
    if (!response.ok) {
      const error = new Error(
        response.status === 401
          ? 'Pair with your Mac using a new code.'
          : 'Mac backup failed. Your copy on this device is safe.'
      )
      error.status = response.status
      throw error
    }
    return data
  } catch (error) {
    if (error.status) throw error
    throw new Error('Can’t reach your Mac. Check that it’s awake and connected to the same home Wi-Fi.')
  } finally {
    clearTimeout(timer)
  }
}

export async function pair(code) {
  const { token, head } = await api('pair', { code }, null)
  const remote = head && (await api('log/latest', null, token))
  if (head && !remote) throw new Error('Your Mac copy could not be opened. Nothing was replaced.')
  if (remote) validate(remote.log)
  await transact((old) => {
    if (old) return { ...old, token }
    if (remote)
      return {
        token,
        log: remote.log,
        id: remote.id,
        base: remote.id,
        synced: remote.time,
        dirty: false,
      }
    return { token, log: freshLog(), id: id(), base: null, synced: null, dirty: true }
  })
  status.phase = 'pending'
  await sync()
}

function queue() {
  clearTimeout(retry)
  if (status.phase !== 'conflict' && status.phase !== 'denied') {
    status.phase = 'pending'
    retry = setTimeout(sync, 200)
  }
  notify()
}

export function save(edit) {
  return commit((log) => {
    if (!log.awards) keepAwards(log, tally(log))
    edit(log)
    keepAwards(log, tally(log))
    return log
  })
}

export function restore(log) {
  return commit(() => log)
}

async function commit(change) {
  const revision = state.id
  await transact((old) => {
    if (!old || old.id !== revision)
      throw new Error('Another window saved changes. Reopen Rep Club before editing.')
    const log = validate(change(structuredClone(old.log)))
    return { ...old, log, id: id(), dirty: true }
  })
  queue()
}

export async function sync() {
  if (inFlight || !paired() || status.phase === 'conflict') return
  inFlight = true
  status.phase = 'saving'
  notify()
  try {
    const sent = state
    const saved = sent.dirty
      ? await api('save', { id: sent.id, base: sent.base, log: sent.log })
      : await api('head')
    if (!saved || saved.id !== sent.id) {
      status.phase = 'conflict'
      return
    }
    if (sent.dirty) {
      await transact((old) => {
        if (old.base !== sent.base) return
        return { ...old, base: saved.id, synced: saved.time, dirty: old.id !== saved.id }
      })
    }
    if (pending()) queue()
    else status.phase = 'backed'
  } catch (error) {
    status.phase = error.status === 409 ? 'conflict' : error.status === 401 ? 'denied' : 'offline'
  } finally {
    inFlight = false
    notify()
  }
}

export const snapshots = () => api('versions')
export const getSnapshot = async (key) => validate((await api('log/' + key)).log)

export async function resolveConflict(keepPhone) {
  const latest = await api('log/latest')
  if (!latest && !keepPhone) throw new Error('The Mac has no saved copy.')
  const { id: revision, log: currentLog } = state
  const log = keepPhone ? currentLog : validate(latest.log)
  await transact((old) => {
    if (old.id !== revision) throw new Error('Changed in another window. Please reload.')
    return {
      ...old,
      log,
      id: keepPhone ? id() : latest.id,
      dirty: keepPhone,
      base: latest?.id ?? null,
      synced: latest?.time ?? null,
    }
  })
  status.phase = keepPhone ? 'pending' : 'backed'
  await sync()
}

export function previousLog() {
  return new Promise((resolve, reject) => {
    const read = database.transaction('ledger').objectStore('ledger').get('previous')
    read.onsuccess = () => resolve(read.result)
    read.onerror = () => reject(read.error)
  })
}
