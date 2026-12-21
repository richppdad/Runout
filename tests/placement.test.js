import test from 'node:test'
import assert from 'node:assert/strict'
import {albums} from '../src/albums.js'
import {change,copyPlan,createCollection,dailyLimit,deskSize,empty,fresh,initial,key,load,progress,save} from '../src/collection.js'
import {sample,legacyRecords} from './fixtures.js'

const day='2026-12-20',id=albums[1].id
const opened=()=>({...initial(day),rows:[...empty(),...empty(),...empty()],unlockedShelves:3})
function apply(state,action){
  const result=change(state,action,day)
  assert.ifError(result.error)
  return result.state
}
const original=()=>apply(opened(),{type:'add',item:fresh(albums[1],'LP')})
const command=(item,page,r,x)=>({type:'copy',id:item.id,uid:item.uid,format:item.format,
  face:item.face,page,expectedPage:page,r,x})
const reject=(s,a,error)=>{
  const result=change(s,a,day)
  assert.equal(result.error,error)
  assert.equal(result.state,s)
}

test('B1 copy commits the exact preview with a fresh physical UID and shared metadata at zero quota',()=>{
  let s=apply(original(),{type:'edit',id,rating:4.5,note:'shared'})
  s={...apply(s,{type:'page',page:1}),dailyCount:dailyLimit,limitExhausted:true}
  const item=fresh(albums[1],'CD'),a=command(item,1,5,10)
  const plan=copyPlan(s.rows,item,a)
  assert.ok(plan)
  const copied=apply(s,a)
  assert.deepEqual(copied.rows,plan.rows)
  assert.equal(copied.rows[5][0].uid,item.uid)
  assert.equal(copied.rows[0],s.rows[0])
  assert.equal(copied.records,s.records)
  assert.equal(progress(copied.rows),1)
  assert.equal(copied.dailyCount,10)
  reject(copied,a,'duplicate')
  reject(copied,command(fresh(albums[1],'LP'),1,3,0),'duplicate')
  reject(copied,{type:'add',item:fresh(albums[2])},'limit')
  const data={},storage={getItem:k=>data[k],setItem:(k,v)=>data[k]=v}
  save(storage,copied)
  assert.deepEqual(load(storage,day),copied)
})

test('B1 preview rejects duplicate IDs, stale target, forbidden row, locked cabinet and occupied desk slot',()=>{
  let s=apply(original(),{type:'page',page:1})
  s=apply(s,{type:'add',item:fresh(albums[2],'CD'),r:5,x:4})
  const item=fresh(albums[1],'CD')
  for(const [candidate,a,error] of [
    [item,command(item,1,5,4),'space'],
    [item,command(item,1,2,5),'space'],
    [item,command(item,1,5,deskSize),'space'],
    [item,{...command(item,3,11,0),expectedPage:1},'space'],
    [{...item,uid:s.rows[0][0].uid},command({...item,uid:s.rows[0][0].uid},1,5,1),'space']
  ]){
    assert.equal(copyPlan(s.rows,candidate,a),null)
    // Direct domain callers may use an explicit target other than the visible page.
    reject(s,{...a,expectedPage:undefined},error)
  }
  const a=command(item,1,5,3)
  assert.ok(copyPlan(s.rows,item,a))
  const changed=apply(s,{type:'page',page:2})
  reject(changed,a,'stale')
  const cancelled=change(s,{...a,cancelled:true},day)
  assert.equal(cancelled.state,s)
})

test('B1 copy never escapes a full target shelf; full desk retains its queue and disallows another copy',()=>{
  const [top,bottom]=sample(1226,'LP')
  const desk=sample(deskSize,'CD')[2]
  const rows=[[{id,uid:'original-copy-source',format:'LP',face:false}],[],[],top,bottom,desk,...empty()]
  const records=legacyRecords(rows)
  records.set(id,{id,editionId:null,addedAt:null})
  const s={...opened(),rows,records,page:1}
  const lp=fresh(albums[1],'LP')
  assert.equal(copyPlan(rows,lp,{page:1}),null)
  reject(s,command(lp,1),'space')
  const cd=fresh(albums[1],'CD')
  const queued=apply(s,command(cd,1))
  assert.equal(queued.rows[5].at(-1).uid,cd.uid)
  assert.equal(queued.rows[5].at(-1).slot,undefined)
  assert.equal(queued.rows[6].length,0)
  reject(queued,command(fresh(albums[1],'LP'),1),'duplicate')
})

test('B1 failed copy persistence publishes nothing; retry and undo preserve original and quota',()=>{
  const s=apply(original(),{type:'page',page:1})
  let fail=false
  const data={},storage={getItem:k=>data[k],setItem(k,v){
    if(fail)throw Object.assign(Error('denied'),{name:'QuotaExceededError'})
    data[k]=v
  }}
  save(storage,s)
  const bytes=data[key],warnings=[],c=createCollection(s,storage,w=>warnings.push(w))
  const a=command(fresh(albums[1],'LP'),1,4,0)
  fail=true
  assert.equal(c.apply(a,day).error,'write')
  assert.equal(c.get(),s)
  assert.equal(data[key],bytes)
  assert.equal(warnings.at(-1),'quota')
  fail=false
  const result=c.apply(a,day)
  assert.ifError(result.error)
  assert.equal(c.get().rows[4].length,1)
  assert.equal(c.apply(a,day).error,'duplicate')
  assert.ifError(c.apply({type:'undo',token:result.undo},day).error)
  assert.deepEqual(c.get().rows,s.rows)
  assert.equal(c.get().dailyCount,s.dailyCount)
})
