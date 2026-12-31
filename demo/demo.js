import {snapshot, merge, journal, createPatch, applyPatch} from './src/index.js'

const $ = id => document.getElementById(id)
const task = (title,done) => snapshot('demo',[{id:'trip',title,done}])
const read = side => task($(side).value,$(side+'Done').checked)
const tr = new URLSearchParams(location.search).get('lang') === 'tr'
const t = (en, turkish) => tr ? turkish : en
if (tr) {
  document.documentElement.lang = 'tr'
  document.title = 'Nexus Sync · Çevrimdışı demo'
  for (const el of document.querySelectorAll('[data-tr]')) el.textContent = el.dataset.tr
  $('language').href = './'
  $('language').textContent = 'English'
}
const params = new URLSearchParams(location.search)
let conflict = params.get('example') === 'conflict'
function exampleLink(turkish) {
  const url = new URL('https://cenksolac.com/nexus-sync/')
  if (turkish) url.searchParams.set('lang','tr')
  if (conflict) url.searchParams.set('example','conflict')
  return url
}
$('copy').onclick = async () => {
  const url = exampleLink(tr).href
  try {
    await navigator.clipboard.writeText(url)
    $('copied').textContent = t('Link copied without your edits.', 'Bağlantı düzenlemelerin olmadan kopyalandı.')
  } catch {
    $('copied').textContent = url
  }
}
$('scenario').onclick = () => {
  conflict = !conflict
  history.replaceState(null, '', exampleLink(tr).search || location.pathname)
  reset()
}
let store

function show() {
  const {title,done} = store.load().records[0]
  $('base').textContent = t('Shared task · ','Ortak görev · ')+title+' · '+(done?t('Completed','Tamamlandı'):t('Open','Açık'))
  for (const side of ['left','right']) {
    $(side).value = title
    $(side+'Done').checked = done
  }
}

function reset() {
  $('copied').textContent = ''
  $('language').href = exampleLink(!tr).search || './'
  $('scenario').textContent = conflict
    ? t('Load independent edits', 'Bağımsız değişiklikleri aç')
    : t('Load conflict example', 'Çakışma örneğini aç')
  const memory = new Map()
  store = journal({getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)},'state')
  store.save(task(t('Plan a hike','Yürüyüş planla'),false))
  show()
  $('left').value=t('Plan a coastal hike','Sahilde yürüyüş planla')
  $('rightDone').checked=!conflict
  if (conflict) $('right').value=t('Plan a forest hike','Ormanda yürüyüş planla')
  $('restore').disabled=true
  if (conflict) return sync()
  $('status').textContent=t('Desktop changed the title. Phone completed the task.','Bilgisayar başlığı değiştirdi. Telefon görevi tamamladı.')
}

function sync(side) {
  const before = store.load()
  const next = merge(before,read('left'),read('right'),()=>side)
  const status = $('status')
  if (!next.snapshot) {
    status.textContent=t('Both titles changed. Choose a title to keep. ','İki başlık da değişti. Hangisi kalsın? ')
    for (const [label,value] of [[t('Desktop','Bilgisayar'),'local'],[t('Phone','Telefon'),'remote']]) {
      const button = document.createElement('button')
      button.textContent=label+': “'+next.conflicts[0][value]+'”'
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
  status.textContent=t('Both copies now match the shared task.','İki kopya da ortak görevle eşleşiyor.')
}

// A choice must never resolve a different title than the one it displays.
for (const side of ['left','right']) {
  $(side).oninput=()=>{
    if ($('status').querySelector('button')) {
      $('status').textContent=t('Title edited. Merge changes again.', 'Başlık değişti. Tekrar birleştir.')
    }
  }
}

$('restore').onclick=()=>{
  store.restore()
  show()
  $('status').textContent=t('Restored. Select Restore previous again to switch back.','Geri alındı. Son duruma dönmek için tekrar Geri al düğmesine bas.')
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
    $('fullBytes').textContent = full.toLocaleString(tr ? 'tr-TR' : 'en-US')+t(' bytes',' bayt')
    $('patchBytes').textContent = delta.toLocaleString(tr ? 'tr-TR' : 'en-US')+t(' bytes',' bayt')
    $('saving').textContent = delta < full
      ? ((1-delta/full)*100).toFixed(1)+t('% smaller with a patch','% daha küçük (yama)')
      : t('The full snapshot is smaller for this sample.','Bu örnekte tam liste daha küçük.')
    if (stale) rows[0].title='Earlier revision'
    const copy = await applyPatch(snapshot('tasks',rows),patch)
    status.dataset.state='ok'
    status.textContent=tr ? `Uygulandı · ${copy.records.length} görev, ${patch.upsert.length} değişiklik.` : `Applied · ${copy.records.length} tasks, ${patch.upsert.length} changed.`
  } catch(error) {
    status.dataset.state='blocked'
    status.textContent = error.message==='Patch base mismatch'
      ? t('Blocked · different starting snapshot. Keep both copies and recover the shared base.','Engellendi · Başlangıç sürümü farklı. İki kopyayı da sakla ve ortak sürümü geri getir.')
      : error.message
  } finally {
    controls.forEach(control=>{ control.disabled=false })
  }
}
$('size').onchange=$('valid').onclick=()=>compare(false)
$('stale').onclick=()=>compare(true)
compare(false)
