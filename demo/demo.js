import {snapshot, merge, journal} from '../src/index.js'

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
