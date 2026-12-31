import test from 'node:test'
import assert from 'node:assert/strict'
import {snapshot, parse, merge, journal} from '../src/index.js'

const s = (...records) => snapshot('sample', records)
const item = {id:'1', title:'Çalışma', done:false}
const base = s(item)
const rename = s({...item, title:'Update'})
const finish = s({...item, done:true})
const empty = s()
const result = (...args) => merge(...args).snapshot

test('both sides can edit independent fields', () => {
  assert.deepEqual(result(base, rename, finish), s({id:'1', title:'Update', done:true}))
  assert.deepEqual(result(base, finish, rename), result(base, rename, finish))
  assert.equal(item.done, false)
})

test('create, remove and retain different records in one round', () => {
  const second = {id:'2'}
  const third = {id:'3'}
  assert.deepEqual(result(base, s(second), s(item, third)), s(second,third))
})

test('two renames require an explicit choice', () => {
  const other = s({...item,title:'B'})
  const r = merge(base, rename, other)
  assert.equal(r.snapshot,null)
  assert.deepEqual(r.conflicts,[{id:'1', field:'title', base:'Çalışma', local:'Update', remote:'B'}])
  assert.deepEqual(result(base,rename,other,()=> 'remote'),other)
  assert.throws(()=>merge(base,rename,other,()=> 'newest'))
})

test('delete versus edit is a whole-record choice', () => {
  const r = merge(base,empty,finish)
  assert.equal(r.snapshot,null)
  assert.equal(r.conflicts[0].field,null)
  assert.equal(r.conflicts[0].local,undefined)
  assert.deepEqual(result(base,empty,finish,()=> 'local'),empty)
  assert.deepEqual(result(base,empty,finish,()=> 'remote'),finish)
})

test('unrelated creates with the same id do not mix', () => {
  assert.equal(result(empty,base,rename),null)
  assert.deepEqual(result(empty,base,base),base)
})

test('absent fields differ from explicit null and false', () => {
  const a = s({id:'1',done:false})
  const b = s({...item,title:null})
  assert.equal(result(base,a,b),null)
  assert.deepEqual(result(base,a,finish),s({id:'1',done:true}))
  assert.deepEqual(result(base,b,finish),s({id:'1',done:true,title:null}))
})

test('a partial resolution cannot be committed', () => {
  const a = s({id:'1',x:1,y:2})
  const b = s({id:'1',x:2,y:3})
  const r = merge(s({id:'1'}),a,b,c=>c.field==='x'?'remote':undefined)
  assert.equal(r.snapshot,null)
  assert.equal(r.conflicts[0].field,'y')
})

test('replay and input order are deterministic', () => {
  const out = result(base,rename,finish)
  assert.deepEqual(result(base,out,finish),out)
  assert.equal(JSON.stringify(s({id:'a'},item)),JSON.stringify(s(item,{id:'a'})))
  assert.deepEqual(parse(JSON.stringify(base)),base)
})

test('reject invalid input and crossed spaces', () => {
  for (const row of [null,{}, {id:1},{id:' '},{...item,x:Infinity},{...item,x:{}},{...item,x:undefined}])
    assert.throws(()=>s(row))
  assert.throws(()=>s(item,item))
  assert.throws(()=>s(JSON.parse('{"id":"a","__proto__":1}')))
  assert.throws(()=>parse('{"version":2}'))
  assert.throws(()=>merge(base,base,snapshot('other')))
})

function memory() {
  const data = new Map()
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}
}
test('one previous version survives duplicate writes and restore can be undone', () => {
  const store = journal(memory(),'demo')
  assert.equal(store.load(),null)
  assert.throws(()=>store.restore())
  store.save(base)
  store.save(rename)
  store.save(rename)
  assert.deepEqual(store.restore(),base)
  assert.deepEqual(store.restore(),rename)
  assert.throws(()=>store.save(snapshot('other')))
  assert.throws(()=>store.save(null))
  assert.deepEqual(store.load(),rename)
})

test('corruption and storage errors do not overwrite saved data', () => {
  const backend = memory()
  const store = journal(backend,'test')
  store.save(base)
  const write = backend.setItem
  backend.setItem=()=>{throw Error('quota')}
  assert.throws(()=>store.save(rename),/quota/)
  assert.deepEqual(store.load(),base)
  write('test','bad json')
  assert.throws(()=>store.save(base))
  assert.equal(backend.getItem('test'),'bad json')
})

test('all triples of four field states follow three-way rules',()=>{
  const states=[s({id:'x'}),...['',null,false].map(x=>s({id:'x',x}))]
  for(const a of states) for(const b of states) for(const c of states) {
    const expected=b===c || c===a ? b : b===a ? c : null
    assert.deepEqual(result(a,b,c),expected)
  }
})

test('5,000 records survive offline edits',()=>{
  const rows=Array.from({length:5000},(_,i)=>({id:String(i),count:0}))
  const original=s(...rows)
  const a=s(...rows.map(r=>({...r,count:1})))
  const b=s(...rows.map(r=>({...r,done:true})))
  const out=result(original,a,b)
  assert.equal(out.records.length,5000)
  assert.ok(out.records.every(r=>r.count===1 && r.done))
})
