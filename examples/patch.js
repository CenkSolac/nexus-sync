import {snapshot, createPatch, applyPatch, merge} from '../src/index.js'

const rows = Array.from({length:1000}, (_, i) => ({id:String(i), title:'Task '+i, done:false}))
const common = snapshot('tasks', rows)
const phone = snapshot('tasks', rows.map(t => t.id === '12' ? {...t,done:true} : t))
const desktop = snapshot('tasks', rows.map(t => t.id === '12' ? {...t,title:'Book train'} : t))

const message = JSON.stringify(await createPatch(common, phone))
console.log('Full snapshot bytes:', Buffer.byteLength(JSON.stringify(phone)))
console.log('Patch bytes:', Buffer.byteLength(message))

// Reconstruct the phone state from the shared base, keeping local edits separate.
const received = await applyPatch(common, JSON.parse(message))
const result = merge(common, desktop, received)
console.log(result.snapshot.records.find(t => t.id === '12'))
