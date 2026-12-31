import {snapshot, merge, journal, createPatch, applyPatch} from '../src/index.js'

const $ = id => document.getElementById(id)
const task = (title,done) => snapshot('demo',[{id:'trip',title,done}])
const read = side => task($(side).value,$(side+'Done').checked)
let store

function show() {
  const {title,done} = store.load().records[0]
  $('base').textContent = 'Shared task · '+title+' · '+(done?'Completed':'Open')
  for (const side of ['left','right']) {
    $(side).value = title
    $(side+'Done').checked = done
  }
}

function reset() {
  const memory = new Map()
  store = journal({getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)},'state')
  store.save(task('Plan a hike',false))
  show()
  $('left').value='Plan a coastal hike'
  $('rightDone').checked=true
  $('restore').disabled=true
  $('status').textContent='Desktop changed the title. Phone completed the task.'
}

function sync(side) {
  const before = store.load()
  const next = merge(before,read('left'),read('right'),()=>side)
  const status = $('status')
  if (!next.snapshot) {
    status.textContent='Both titles changed. Choose a title to keep. '
    for (const [label,value] of [['Desktop','local'],['Phone','remote']]) {
      const button = document.createElement('button')
      button.textContent=label
      button.onclick=()=>sync(value)
      status.append(button)
    }
    return
  }
  if (JSON.stringify(next.snapshot)!==JSON.stringify(before)) {
    store.save(next.snapshot)
    $('restore').disabled=false
  }
  show()
  status.textContent='Both copies now match the shared task.'
}

$('restore').onclick=()=>{
  store.restore()
  show()
  $('status').textContent='Restored. Select Restore previous again to switch back.'
}
$('reset').onclick=reset
$('merge').onclick=()=>sync()
reset()

const bytes = value => new TextEncoder().encode(JSON.stringify(value)).length
async function compare(stale) {
  const count = Number($('size').value)
  const rows = Array.from({length:count},(_,i)=>({id:String(i), title:'Task '+i, done:false}))
  const original = snapshot('tasks', rows)
  const id = String(Math.min(12,count-1))
  const edited = snapshot('tasks', rows.map(t=>t.id===id ? {...t, done:true} : t))
  const status = $('verify')
  const controls = [$('size'),$('valid'),$('stale')]
  controls.forEach(control=>{ control.disabled=true })
  try {
    const patch = await createPatch(original, edited)
    const full = bytes(edited)
    const delta = bytes(patch)
    for (const bar of [$('full'),$('delta')]) bar.max = Math.max(full,delta)
    $('full').value = full
    $('delta').value = delta
    $('fullBytes').textContent = full.toLocaleString('en-US')+' bytes'
    $('patchBytes').textContent = delta.toLocaleString('en-US')+' bytes'
    $('saving').textContent = delta < full
      ? ((1-delta/full)*100).toFixed(1)+'% smaller with a patch'
      : 'The full snapshot is smaller for this sample.'
    if (stale) rows[0].title='Earlier revision'
    const copy = await applyPatch(snapshot('tasks',rows),patch)
    status.dataset.state='ok'
    status.textContent='Applied · '+copy.records.length+' tasks, '+patch.upsert.length+' changed.'
  } catch(error) {
    status.dataset.state='blocked'
    status.textContent = error.message==='Patch base mismatch'
      ? 'Blocked · different starting snapshot. Keep both copies and recover the shared base.'
      : error.message
  } finally {
    controls.forEach(control=>{ control.disabled=false })
  }
}
$('size').onchange=$('valid').onclick=()=>compare(false)
$('stale').onclick=()=>compare(true)
compare(false)
