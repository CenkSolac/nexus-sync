import test from 'node:test'
import assert from 'node:assert/strict'
import {snapshot, createPatch, applyPatch, merge, journal} from '../src/index.js'

const data = (...rows) => snapshot('work',rows)
const a = {id:'1',title:'İzmir',done:false}
const b = {id:'2',title:'B'}
const c = {id:'3',title:'C'}
const base = data(a,b)
const next = data(c,{...a,done:true})

test('edits, additions and removals survive a JSON round trip',async()=>{
  const p = JSON.parse(JSON.stringify(await createPatch(base,next)))
  assert.deepEqual(p.remove,['2'])
  assert.deepEqual(p.upsert.map(t=>t.id),['1','3'])
  assert.deepEqual(await applyPatch(base,p),next)
  assert.deepEqual(base,data(a,b))
})

test('canonical order and empty patches',async()=>{
  const same = data(b,{title:'İzmir',done:false,id:'1'})
  const p = await createPatch(base,same)
  assert.equal(p.source,p.target)
  assert.deepEqual(p.upsert,[])
  assert.deepEqual(p.remove,[])
  assert.deepEqual(await applyPatch(same,p),base)
})

test('full removal, empty start and explicit null',async()=>{
  for(const [start,end] of [[base,data()],[data(),base],[base,data({id:'1',title:null})]]){
    assert.deepEqual(await applyPatch(start,await createPatch(start,end)),end)
  }
})

test('stale, replayed and foreign updates are rejected',async()=>{
  const patch = await createPatch(base,next)
  await assert.rejects(applyPatch(data(a),patch),/base mismatch/)
  await assert.rejects(applyPatch(next,patch),/base mismatch/)
  await assert.rejects(applyPatch(snapshot('other'),patch),/Different spaces/)
  await assert.rejects(createPatch(base,snapshot('other')),/Different spaces/)
})

test('malformed operations, dropped records and incorrect fingerprints fail closed',async()=>{
  const p = await createPatch(base,next)
  for(const bad of [null,{}, {...p,version:2},{...p,extra:true},{...p,target:'bad'},
    {...p,remove:['2','2']},{...p,remove:['missing']},{...p,remove:['1']},
    {...p,upsert:[a,a]},{...p,upsert:[{id:'3',value:[]}]},{...p,remove:null}]){
    await assert.rejects(applyPatch(base,bad))
  }
  await assert.rejects(applyPatch(base,{...p,remove:[]}),/result mismatch/)
  await assert.rejects(applyPatch(base,{...p,upsert:[c]}),/result mismatch/)
})

test('input changes while hashing cannot change the result',async()=>{
  const p = await createPatch(base,next)
  const pending = applyPatch(base,p)
  p.upsert[0].title = 'too late'
  p.remove.length = 0
  p.target = ''
  assert.deepEqual(await pending,next)
})

test('pending desktop edits survive reconstruction and restore',async()=>{
  const local = data({...a,title:'Train'},b)
  const peer = await applyPatch(base,await createPatch(base,next))
  const db = new Map()
  const store = journal({getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v)},'current')
  store.save(local)
  store.save(merge(base,local,peer).snapshot)
  assert.deepEqual(store.load(),data({...a,title:'Train',done:true},c))
  assert.deepEqual(store.restore(),local)
})

test('one change in 5000 rows transmits one row',async()=>{
  const rows = Array.from({length:5000},(_,i)=>({id:String(i),value:i}))
  const start = data(...rows)
  rows[4999].value = null
  const end = data(...rows)
  const p = await createPatch(start,end)
  assert.equal(p.upsert.length,1)
  assert.ok(JSON.stringify(p).length < JSON.stringify(end).length / 100)
  assert.deepEqual(await applyPatch(start,p),end)
})
