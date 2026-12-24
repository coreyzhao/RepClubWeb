import * as store from './storage.js'
import { dayKey } from './model.js'
import { validate } from './validation.js'
import { $, back as topBar, button, icon, clock, confirmChange, toast, modal } from './ui.js'
import { submit } from './forms.js'

export function renderStatus() {
  const { phase, ready, update } = store.status
  const labels = {
    loading: 'Opening…',
    unpaired: 'Connect Mac',
    pending: 'Backup pending',
    saving: 'Backing up…',
    offline: store.pending() ? 'Saved on phone' : 'Mac offline',
    conflict: 'Review changes',
    denied: 'Pair again',
    backed: 'Backed up',
  }
  for (const el of document.querySelectorAll('[data-backup]')) {
    el.innerHTML = icon(phase === 'backed' ? 'backup' : 'clock') + labels[phase]
    el.classList.toggle('warn', ['denied', 'conflict', 'offline', 'pending'].includes(phase))
  }
  if ($('#mac-state')) {
    const text = store.lastBackup()
      ? 'Last confirmed Mac backup · ' + clock(store.lastBackup()) + '.'
      : 'No Mac backup confirmed yet.'
    $('#mac-state').textContent = text + (store.pending() ? ' New changes are on this device only.' : '')
    $('#conflict').hidden = phase !== 'conflict'
    $('#update').hidden = !update
    $('#update button').disabled = store.pending() || phase === 'conflict'
    $('#reconnect').hidden = phase !== 'denied'
  }
  if ($('#offline-ready'))
    $('#offline-ready').textContent = ready ? 'Offline files ready' : 'Preparing offline files…'
  if ($('#install')) $('#install').disabled = !ready
  if ($('#mac-status'))
    $('#mac-status').textContent = update ? 'Update available in Backups & settings' : ''
}

export function welcome() {
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone
  const setup = ios && !installed
  return `<section class="welcome">
    <h1 class="display brand">${icon('lift')} REP CLUB</h1>
    <div class="splash"><img src="/art/Mascot.png" alt=""><h2 class="display">${setup ? 'ADD TO YOUR<br>HOME SCREEN' : 'PAIR YOUR<br>MAC'}</h2></div>
    ${
      setup
        ? `<h2>Install once in Safari</h2>
      <p>Tap Share, then <b>Add to Home Screen</b>. Keep <b>Open as Web App</b> on and tap Add.</p>
      <p>Open the new Rep Club icon to pair it with your Mac. Use that icon for every workout.</p>`
        : `
      <h2>Connect your training log</h2>
      <p>On your Mac, open <b>Pair iPhone.command</b>. Enter its one-time code here while both devices are on the same Wi-Fi.</p>
      <form data-form="pair"><input class="code" name="code" aria-label="Pairing code" type="text" autocomplete="one-time-code" placeholder="8-digit code" inputmode="numeric" maxlength="9" required>
      <button type="submit" id="install" class="pill black wide" disabled>Pair &amp; open</button></form>
      <p class="hint">If you’ve used Rep Club before, your latest Mac backup will load automatically.</p>`
    }
    <p id="pair-error" class="error" role="alert"></p>
    <p class="hint" id="offline-ready"></p>
    </section>`
}

export function backupPage() {
  return (
    topBar('Backups & settings') +
    `<section class="card">
    <h2 data-backup></h2><p id="mac-state"></p><small id="offline-ready"></small>
    ${button('sync', 'Back up now', 'pill flame wide')}
    <div id="reconnect" hidden>${button('reconnect', 'Pair again', 'pill outline wide')}</div>
    <div id="conflict" hidden><h3>Two versions found</h3>
    <p>Your Mac has a different copy. Nothing will be overwritten automatically. Export this device’s log before choosing which one to use.</p>
    ${button('choose-local', 'Use this device’s copy', 'pill black wide')}
    ${button('choose-mac', 'Use latest Mac backup', 'pill outline wide')}</div>
    <div id="update" hidden><h3>New version ready</h3><p>Back up pending changes first. Open workouts are saved.</p>${button('update', 'Update Rep Club', 'pill black wide')}</div>
    </section>
    <h2>Recovery</h2>
    ${button('versions', icon('archive') + ' Restore from Mac', 'row wide')}
    ${button('export', 'Export log to file', 'row wide')}
    ${button('import', 'Restore from file', 'row wide')}
    ${button('undo', 'Recover previous local save', 'row wide')}
    <input type="file" id="file" hidden accept=".json,application/json">
    <p class="hint">Backups include your measurements and workout history. Keep exported files private. When away, your phone holds changes until you open Rep Club with your Mac awake on home Wi-Fi.</p>
    <h2>About</h2><p class="hint">Rep Club runs locally. No trackers or cloud sync. Mac copies stay outside the app installation.</p>
    ${button('ladder', 'Rank guide & data sources', 'row wide')}`
  )
}

function confirmRestore(data, onRestore) {
  validate(data)
  const count = data.history.length
  confirmChange(
    'Restore this copy?',
    `${count} workouts, ${data.routines.length} routines. This replaces your current log on this device. Older Mac backups remain available.`,
    'Restore',
    async () => {
      await store.restore(data)
      onRestore()
      toast('Log restored')
    }
  )
}

async function listBackups() {
  const versions = await store.snapshots()
  if (!versions.length) return toast('No Mac backups yet.')
  const days = new Map()
  for (const version of versions) {
    const date = new Date(version.time)
    const day = dayKey(date)
    if (!days.has(day)) days.set(day, [])
    const time = date.toLocaleTimeString('en-US', { timeStyle: 'medium' })
    days
      .get(day)
      .push(button('restore-mac', time + '<small>Restore</small>', 'row wide', '', version.id))
  }
  const body = Array.from(
    days,
    ([day, rows], index) => `
    <details ${index === 0 ? 'open' : ''}>
      <summary>${day} · ${rows.length} ${rows.length === 1 ? 'save' : 'saves'}</summary>
      ${rows.join('')}
    </details>
  `
  ).join('')
  modal('Mac backups', body)
}

export async function importFile(file, onRestore) {
  if (file.size > 32 * 1024 * 1024) throw new Error('File is too large.')
  const contents = await file.text()
  try {
    confirmRestore(JSON.parse(contents), onRestore)
  } catch {
    throw new Error('Unable to read this backup. Your current data is unchanged.')
  }
}

function exportFile() {
  const file = new Blob([JSON.stringify(store.current())], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = 'Rep Club ' + dayKey(new Date()) + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

export function backupActions(onRestore) {
  function resolve(keepLocal) {
    confirmChange(
      'Choose a copy',
      'Your older Mac saves are kept. Export any unsynced edits before switching copies.',
      'Use this copy',
      async () => {
        await store.resolveConflict(keepLocal)
        onRestore()
      }
    )
  }

  return {
    update: store.applyUpdate,
    sync: async () => {
      await store.sync()
      toast(
        store.status.phase === 'backed'
          ? 'Mac backup confirmed'
          : 'Check your Mac connection and backup status.'
      )
    },
    reconnect: () =>
      modal(
        'Pair again',
        '<form data-form="pair"><input name="code" class="code" inputmode="numeric" placeholder="One-time code" required>' +
          submit('Pair') +
          '</form>'
      ),
    versions: listBackups,
    'restore-mac': async (key) => confirmRestore(await store.getSnapshot(key), onRestore),
    undo: async () => {
      const previous = await store.previousLog()
      if (!previous) return toast('No earlier save on this device.')
      confirmRestore(previous, onRestore)
    },
    'choose-local': () => resolve(true),
    'choose-mac': () => resolve(false),
    export: exportFile,
    import: () => $('#file').click(),
  }
}

export async function pair(input) {
  const code = input.replace(/\s+/g, '')
  if (!/^\d{8}$/.test(code)) throw new Error('Enter the eight digits shown on your Mac.')
  const button = $('#install')
  if (button) button.textContent = 'Connecting…'
  try {
    await store.pair(code)
  } finally {
    if (button) button.textContent = 'Pair & open'
  }
}
