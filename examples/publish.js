import {snapshot, revision, createPublisher, applyPatch} from '../src/index.js'

const publish = createPublisher()
const rows = Array.from({length: 50}, (_, i) => ({id: String(i), done: false}))
const {snapshot: base} = await publish(snapshot('list', rows))
rows[0].done = true
const reply = await publish(snapshot('list', rows), await revision(base))
const next = reply.snapshot ?? await applyPatch(base, reply.patch)
console.log('Rows delivered:', reply.patch?.upsert.length ?? next.records.length)
