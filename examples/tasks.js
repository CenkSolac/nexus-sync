import {snapshot, merge, parse} from '../src/index.js'

const base = snapshot('weekend', [{id: 't1', title: 'Plan a hike', done: false}])
const pc = snapshot('weekend', [{id: 't1', title: 'Plan a coastal hike', done: false}])
const phone = snapshot('weekend', [{id: 't1', title: 'Plan a hike', done: true}])

// Send the JSON over your own trusted channel.
const received = parse(JSON.stringify(phone))
const result = merge(base, pc, received)
console.log(JSON.stringify(result, null, 2))
