import test from 'node:test'
import assert from 'node:assert/strict'
import {snapshot, revision, createPublisher, applyPatch} from '../src/index.js'

const state = (n, space = 'a') => snapshot(space, [
  {id: 'counter', n}, {id: 'stable', label: '中'.repeat(100)}
])

test('JSON round trip, isolated cache and smaller UTF-8 patch', async () => {
  const publish = createPublisher()
  const input = state(1)
  const first = await publish(input)
  const id = await revision(first.snapshot)
  input.records[0].n = first.snapshot.records[0].n = 3
  const reply = JSON.parse(JSON.stringify(await publish(state(2), id)))
  assert.deepEqual(await applyPatch(state(1), reply.patch), state(2))
  assert.deepEqual((await publish(state(1), id)).patch.upsert, [])
})

test('restart, eviction, another space and tiny responses send full state', async () => {
  assert.throws(() => createPublisher({capacity: 0}), RangeError)
  const publish = createPublisher({capacity: 1})
  const id = await revision(state(1))
  assert.deepEqual(await publish(state(1), id), {snapshot: state(1)})
  assert.deepEqual(await publish(state(2, 'b'), id), {snapshot: state(2, 'b')})
  assert.deepEqual(await publish(state(3), id), {snapshot: state(3)})
  const tiny = snapshot('a')
  await publish(tiny)
  assert.deepEqual(await publish(tiny, await revision(tiny)), {snapshot: tiny})
})
