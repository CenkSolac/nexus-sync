// The last acknowledged snapshot is the common ancestor. A device clock
// never decides which edit wins.
const reserved = new Set(['__proto__', 'constructor', 'prototype'])
const object = x => x !== null && typeof x === 'object' &&
  [Object.prototype, null].includes(Object.getPrototypeOf(x))
const name = x => typeof x === 'string' && x.trim().length > 0
const scalar = x => x === null || ['string', 'boolean'].includes(typeof x) || Number.isFinite(x)
const keys = (...rows) => [...new Set(rows.flatMap(row => Object.keys(row)))].sort()
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)

export function snapshot(space, records = []) {
  if (!name(space) || !Array.isArray(records)) throw new TypeError('Invalid space or records')
  const rows = new Map()
  for (const row of records) {
    if (!object(row) || !Object.hasOwn(row, 'id') || !name(row.id) || rows.has(row.id))
      throw new TypeError('Expected a unique nonempty string id')
    const copy = {}
    for (const field of Object.keys(row).sort()) {
      if (!name(field) || reserved.has(field) || !scalar(row[field]))
        throw new TypeError('Expected safe field names and flat JSON values')
      copy[field] = row[field]
    }
    rows.set(row.id, copy)
  }
  return {version: 1, space, records: [...rows.keys()].sort().map(id => rows.get(id))}
}

function checked(value) {
  if (!object(value) || value.version !== 1 || !Array.isArray(value.records) ||
      Object.keys(value).length !== 3) throw new TypeError('Invalid snapshot')
  return snapshot(value.space, value.records)
}

export function parse(json) {
  return checked(JSON.parse(json))
}

export function merge(base, local, remote, resolve) {
  const copies = [base, local, remote].map(checked)
  const space = copies[0].space
  if (copies.some(s => s.space !== space)) throw new Error('Different spaces')
  const maps = copies.map(s => new Map(s.records.map(r => [r.id, r])))
  const ids = new Set(copies.flatMap(s => s.records.map(r => r.id)))
  const conflicts = []
  const records = []

  function choose(id, field, [before, left, right]) {
    if (equal(left, right) || equal(before, right)) return left
    if (equal(before, left)) return right
    const conflict = {id, field, base: before, local: left, remote: right}
    const side = resolve?.(conflict)
    if (side === 'local') return left
    if (side === 'remote') return right
    if (side !== undefined) throw new TypeError('Choose local or remote')
    conflicts.push(conflict)
  }

  for (const id of [...ids].sort()) {
    const rows = maps.map(m => m.get(id))
    if (rows.includes(undefined)) {
      // Competing creations and delete/edit conflicts require a whole-row decision.
      const winner = choose(id, null, rows)
      if (winner !== undefined) records.push(winner)
      continue
    }
    const record = {id}
    for (const field of keys(...rows)) {
      if (field === 'id') continue
      const value = choose(id, field, rows.map(row => Object.hasOwn(row, field) ? row[field] : undefined))
      if (value !== undefined) record[field] = value
    }
    records.push(record)
  }
  return {snapshot: conflicts.length ? null : snapshot(space, records), conflicts}
}

// One key and one write per save. Storage must provide synchronous
// getItem/setItem, atomic replacement and one writer per key.
export function journal(storage, key) {
  if (!name(key)) throw new TypeError('Missing storage key')
  function read() {
    const text = storage.getItem(key)
    if (text === null) return null
    const data = JSON.parse(text)
    const current = checked(data.current)
    const previous = data.previous === null ? null : checked(data.previous)
    if (previous && previous.space !== current.space) throw new Error('Different spaces')
    return {current, previous}
  }
  function write(current, previous) {
    storage.setItem(key, JSON.stringify({current, previous}))
    return current
  }
  return {
    load: () => read()?.current ?? null,
    save(value) {
      const next = checked(value)
      const current = read()?.current ?? null
      if (current && current.space !== next.space) throw new Error('Different spaces')
      return equal(current, next) ? current : write(next, current)
    },
    restore() {
      const data = read()
      if (!data?.previous) throw new Error('No previous snapshot')
      return write(data.previous, data.current)
    }
  }
}

// Fingerprints compare canonical snapshots. The transport authenticates peers.
async function fingerprint(copy) {
  if (!globalThis.crypto?.subtle) throw new Error('Web Crypto requires a secure context')
  const bytes = new TextEncoder().encode(JSON.stringify(copy))
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('')
}

export async function createPatch(base, next) {
  const from = checked(base)
  const to = checked(next)
  if (from.space !== to.space) throw new Error('Different spaces')
  const remaining = new Map(from.records.map(row => [row.id, row]))
  const upsert = []
  for (const row of to.records) {
    if (!equal(remaining.get(row.id), row)) upsert.push(row)
    remaining.delete(row.id)
  }
  const [source, target] = await Promise.all([fingerprint(from), fingerprint(to)])
  return {version: 1, space: from.space, source, target, upsert, remove: [...remaining.keys()]}
}

const hash = text => typeof text === 'string' && /^[0-9a-f]{64}$/.test(text)

export async function applyPatch(base, patch) {
  const from = checked(base)
  if (!object(patch) || Object.keys(patch).length !== 6 ||
      !['remove','source','space','target','upsert','version'].every(k => Object.hasOwn(patch,k)) ||
      patch.version !== 1 || !hash(patch.source) || !hash(patch.target) ||
      !Array.isArray(patch.upsert) || !Array.isArray(patch.remove)) throw new TypeError('Invalid patch')
  if (from.space !== patch.space) throw new Error('Different spaces')

  // Copy caller-owned data before the first await.
  const {source, target} = patch
  const changes = snapshot(from.space, patch.upsert).records
  const removed = new Set(patch.remove)
  if (removed.size !== patch.remove.length || changes.some(row => removed.has(row.id)))
    throw new TypeError('Duplicate or overlapping patch IDs')
  const rows = new Map(from.records.map(row => [row.id, row]))
  if (await fingerprint(from) !== source) throw new Error('Patch base mismatch')
  for (const id of removed) {
    if (!name(id) || !rows.delete(id)) throw new TypeError('Invalid removal')
  }
  for (const row of changes) rows.set(row.id, row)
  const result = snapshot(from.space, [...rows.values()])
  if (await fingerprint(result) !== target) throw new Error('Patch result mismatch')
  return result
}

// Advertise only the last acknowledged state, excluding pending edits.
export function revision(value) {
  return fingerprint(checked(value))
}

// Keep one publisher per authorization boundary. A miss is always recoverable.
export function createPublisher({capacity = 4} = {}) {
  if (!Number.isSafeInteger(capacity) || capacity < 1) throw new RangeError('Invalid capacity')
  const recent = new Map()
  const size = value => new TextEncoder().encode(JSON.stringify(value)).length
  return async function publish(value, known) {
    const next = checked(value)
    const base = recent.get(known)
    const target = await fingerprint(next)
    recent.delete(target)
    recent.set(target, next)
    if (recent.size > capacity) recent.delete(recent.keys().next().value)

    if (base && base.space === next.space) {
      const patch = await createPatch(base, next)
      if (size(patch) < size(next)) return {patch}
    }
    // Never expose the cached copy to callers.
    return {snapshot: checked(next)}
  }
}
