import test from 'node:test'
import assert from 'node:assert/strict'
import {albums} from '../src/albums.js'
import {sample} from './fixtures.js'
import {change,createCollection,dailyLimit,deskSize,empty,fresh,initial,key,layout,
  load,localDay,lookup,place,progress,save} from '../src/collection.js'

const day='2026-12-20',id=albums[0].id
const lp=(index=0)=>fresh(albums[index],'LP')
const apply=(s,action)=>change(s,action,day)
function ok(s,action){
  const result=apply(s,action)
  assert.ifError(result.error)
  return result.state
}
function rejected(s,action){
  const result=apply(s,action)
  assert.ok(result.error)
  assert.equal(result.state,s)
}
function memory(data={}){
  return {data,getItem:k=>data[k]??null,setItem:(k,v)=>{data[k]=v}}
}
function opened(n=3){
  return {...initial(day),rows:Array.from({length:n},empty).flat(),unlockedShelves:n}
}
function three(){
  let s=ok(opened(),{type:'add',item:lp()})
  s=ok(s,{type:'copy',id,page:1,format:'CD',r:5,x:13})
  return ok(s,{type:'copy',id,page:2,format:'Кассета'})
}
const roundtrip=s=>{
  const store=memory()
  assert.ok(save(store,s))
  const restored=load(store,day)
  assert.deepEqual(restored,s)
  return restored
}

test('one work, three formats, shared metadata, independent identities and one charge',()=>{
  const s=three(),{record,placements}=lookup(s,id)
  assert.equal(s.records.size,1)
  assert.equal(progress(s.rows),1)
  assert.equal(s.dailyCount,1)
  assert.deepEqual(placements.map(p=>p.r),[0,5,8])
  assert.deepEqual(placements.map(p=>p.item.format),['LP','CD','Кассета'])
  assert.equal(new Set(placements.map(p=>p.item.uid)).size,3)
  assert.equal(placements[1].item.slot,13)
  assert.ok(record.addedAt>0)
  const edited=ok(s,{type:'edit',item:placements[1].item,rating:3.5,note:'one shared note'})
  assert.equal(edited.rows,s.rows)
  for(const {item} of placements){
    assert.ok(!('note' in item)&&!('rating' in item))
    assert.equal(lookup(edited,item.id).record.rating,3.5)
  }
  const duplicate=apply(edited,{type:'add',item:lp()})
  assert.equal(duplicate.error,'duplicate')
  assert.deepEqual(duplicate.existing,lookup(edited,id))
  assert.equal(duplicate.state,edited)
  roundtrip(edited)
})

test('placement guards include all rows, locked cabinets, invalid slots and collisions',()=>{
  const s=three(),item=s.rows[0][0]
  for(const r of [0,1,2,3,4,5,6,7,8]){
    rejected(s,{type:'copy',page:Math.floor(r/3),id,r,format:r%3===2?'CD':'LP'})
  }
  assert.equal(place(s.rows,lp(),1),null)
  rejected(s,{type:'move',item,r:3})
  rejected(s,{type:'move',item,r:7,x:0})
  rejected(s,{type:'move',item:{...item,format:'CD',face:true},r:2})
  rejected(s,{type:'format',item:{...item,format:'CD',face:true},r:5})
  const a=ok(s,{type:'store',id:albums[1].id})
  for(const opts of [{page:3},{page:-1},{page:0,r:5},{page:1,r:5,x:13},
    {page:1,r:5,x:deskSize},{page:1,r:5,x:2.5},{page:1,r:5,x:-1},{page:0,format:'DVD'}]){
    rejected(a,{type:'copy',id:albums[1].id,format:'CD',...opts})
  }
  rejected(a,{type:'add',item:lp(2),r:9})
  rejected(a,{type:'add',item:{...lp(2),uid:item.uid}})
  rejected(a,{type:'add',item:{...lp(2),format:'DVD'}})
  roundtrip(a)
})

test('format and move are local, cancellation and full shelves preserve the source',()=>{
  const s=three(),item=s.rows[0][0]
  const command={type:'format',item:{...item,format:'Кассета',face:true}}
  assert.equal(ok(s,{...command,cancelled:true}),s)
  const converted=ok(s,command)
  assert.equal(converted.rows[2][0].uid,item.uid)
  assert.equal(converted.rows[2][0].format,'Кассета')
  assert.equal(converted.rows[5],s.rows[5])
  assert.equal(converted.rows[8],s.rows[8])
  assert.equal(converted.records,s.records)
  const moved=ok(s,{type:'move',item,r:1,x:-24})
  assert.equal(moved.rows[1][0].uid,item.uid)
  assert.equal(moved.records,s.records)
  const [top,bottom]=sample(1226,'LP')
  const rows=[top,bottom,[s.rows[5][0]]]
  const blocked={...opened(1),rows,records:new Map(s.records)}
  for(const i of rows.flat())if(i.id!==id)blocked.records.set(i.id,{id:i.id,addedAt:null,editionId:null})
  rejected(blocked,{type:'format',item:{...rows[2][0],format:'LP',face:false}})
  assert.equal(rows[2][0].slot,13)
})

test('edition changes retain date and personal data unless explicit replacement reset',()=>{
  const s=ok(initial(day),{type:'store',id,rating:4.5,note:'keep'})
  assert.deepEqual(lookup(s,id).placements,[])
  assert.equal(progress(s.rows),0)
  assert.equal(apply(s,{type:'add',item:lp()}).existing.record,s.records.get(id))
  const select=editionId=>({type:'edition',id,editionId})
  const a=ok(s,{...select('original'),reset:true})
  const b=ok(a,select('remaster'))
  assert.equal(ok(b,{...select('deluxe'),reset:true,cancelled:true}),b)
  assert.deepEqual(b.records.get(id),{...s.records.get(id),editionId:'remaster'})
  rejected(b,select(''))
  const c=ok(b,{...select('deluxe'),reset:true})
  assert.deepEqual(c.records.get(id),{id,addedAt:s.records.get(id).addedAt,editionId:'deluxe'})
  assert.equal(c.dailyCount,1)
  assert.equal(c.rows,s.rows)
  roundtrip(ok(c,select(null)))
})

test('remove one, detach last, delete all, undo and re-add without refund',()=>{
  const s=ok(three(),{type:'edit',id,note:'mine',rating:5})
  let next=ok(s,{type:'remove',item:s.rows[5][0]})
  assert.equal(lookup(next,id).placements.length,2)
  next=ok(next,{type:'detach',item:s.rows[0][0]})
  next=roundtrip(ok(next,{type:'detach',item:s.rows[8][0]}))
  assert.equal(next.records.get(id).rating,5)
  assert.equal(progress(next.rows),0)
  const replacement=ok(next,{type:'copy',id,format:'LP',page:1})
  assert.equal(replacement.dailyCount,1)
  assert.notEqual(replacement.rows[3][0].uid,s.rows[0][0].uid)
  const del=apply(s,{type:'delete',id})
  assert.equal(lookup(del.state,id),null)
  assert.equal(del.state.rows.flat().length,0)
  assert.equal(del.state.dailyCount,1)
  assert.equal(roundtrip(del.state).unlockedShelves,3)
  assert.deepEqual(ok(del.state,{type:'undo',token:del.undo}),s)
  const again=ok(del.state,{type:'add',item:lp()})
  assert.equal(again.dailyCount,2)
  assert.equal(again.records.get(id).note,undefined)
  rejected(again,{type:'undo',token:del.undo})
})

test('quota limits only creation and resets once at local midnight or after absence',()=>{
  let s=opened()
  for(let i=0;i<dailyLimit;i++)s=ok(s,{type:'store',id:albums[i].id})
  rejected(s,{type:'store',id:albums[dailyLimit].id})
  rejected(s,{type:'add',item:lp(dailyLimit)})
  s=ok(s,{type:'copy',id,page:0,format:'LP'})
  s=ok(s,{type:'copy',id,page:1,format:'CD'})
  s=ok(s,{type:'edit',id,rating:1})
  s=ok(s,{type:'edition',id,editionId:'original'})
  s=ok(s,{type:'move',item:s.rows[0][0],r:7})
  s=ok(s,{type:'format',item:{...s.rows[7][0],format:'CD',face:true}})
  assert.equal(s.dailyCount,dailyLimit)
  rejected(ok(s,{type:'delete',id}),{type:'add',item:lp()})
  for(const offset of [1,10]){
    const next=localDay(new Date(2026,11,20+offset,0,0))
    const reset=change(s,{type:'day'},next).state
    assert.equal(reset.dailyCount,0)
    assert.equal(reset.limitExhausted,false)
    assert.equal(change(s,{type:'add',item:lp(dailyLimit)},next).state.dailyCount,1)
  }
})

test('first placement alone unlocks, empty earned cabinet survives undo and reload',()=>{
  let s=initial(day)
  for(let i=0;i<15;i++){
    const current=localDay(new Date(2026,11,19+Math.floor(i/dailyLimit)))
    s=change(s,i===14?{type:'store',id:albums[i].id}:{type:'add',item:lp(i)},current).state
  }
  assert.equal(progress(s.rows),14)
  const placed=apply(s,{type:'copy',id:albums[14].id,page:0,format:'LP'})
  assert.equal(placed.unlocked,true)
  const undo=roundtrip(ok(placed.state,{type:'undo',token:placed.undo}))
  assert.equal(undo.unlockedShelves,2)
  assert.equal(progress(undo.rows),14)
  const again=apply(placed.state,{type:'copy',id,page:1,format:'CD'})
  assert.equal(again.unlocked,false)
  assert.equal(progress(again.state.rows),15)
  assert.equal(again.state.unlockedShelves,2)
})

for(const v of [2,3,4,5])test('legacy v'+v+' migration preserves identity, rows, day and first snapshot',()=>{
  const old='runout.collection.'+v
  const face={...lp(),rating:4.5,note:'survives',face:true,anchor:200}
  const spine=lp(1),cd={...fresh(albums[2],'CD'),slot:12}
  const rows=v===2?[[face],[spine,cd],[],[]]:[[face],[spine],[cd],[],[],[]]
  const raw=JSON.stringify({rows,page:1,dailyCount:3,limitDate:day,unlockedShelves:2})
  const store=memory({[old]:raw})
  const state=load(store,day)
  assert.ok(!state.blocked)
  assert.equal(state.page,1)
  assert.equal(state.unlockedShelves,2)
  assert.equal(state.dailyCount,3)
  assert.equal(state.limitDate,day)
  assert.deepEqual(state.records.get(id),{id,rating:4.5,note:'survives',addedAt:null,editionId:null})
  assert.deepEqual(state.rows,[[{id,uid:face.uid,face:v!==2,format:'LP',...v===2?{}:{anchor:200}}],[spine],[cd],[],[],[]])
  assert.ok(save(store,state))
  assert.equal(store.data[old],raw)
  assert.deepEqual(load(store,day),state)
  assert.deepEqual(load(store,day),state)
  assert.equal(store.data[old],raw)
  const newer=ok(state,{type:'delete',id})
  save(store,newer)
  assert.equal(lookup(load(store,day),id),null)
  assert.equal(store.data[old],raw)
  const blank=load(memory({[old]:JSON.stringify({rows:v===2?[[],[]]:empty(),page:0})}),day)
  assert.deepEqual(blank,initial(day))
})

test('fixed slots, queue, LP projection, order and empty cabinets survive v5 and reload',()=>{
  const rows=sample(37,'CD')
  rows[0]=[lp(),lp(1),{...lp(2),face:true,anchor:412}]
  rows[1]=[lp(3)]
  rows[2][1].format='Кассета'
  rows.push(...empty(),...empty())
  const raw=JSON.stringify({rows,page:2,unlockedShelves:3,limitDate:day,dailyCount:dailyLimit})
  const s=load(memory({'runout.collection.5':raw}),day)
  assert.equal(s.blocked,undefined)
  assert.deepEqual(s.rows,rows)
  assert.deepEqual(roundtrip(s).rows.map(layout),rows.map(layout))
  assert.equal(s.limitExhausted,true)
  const next=ok(s,{type:'detach',item:rows[2][11]})
  assert.equal(next.rows[2][11].uid,rows[2][deskSize].uid)
  assert.equal(next.rows[2][deskSize].uid,rows[2][deskSize+1].uid)
  roundtrip(next)
})

test('invalid or unknown primary snapshots never fall back or overwrite either key',()=>{
  const store=memory()
  save(store,three())
  const raw=store.data[key]
  const legacy=JSON.stringify({rows:[[lp()],[],[]],page:0})
  for(const corrupt of [
    s=>s.version++,s=>delete s.version,s=>s.records.push(s.records[0]),
    s=>s.records[0].editionId=42,s=>s.records[0].note='x '.repeat(11),
    s=>s.records[0].rating=4.1,s=>s.records[0].addedAt='today',s=>s.records=[],
    s=>s.rows[1].push({...s.rows[0][0],uid:'another'}),
    s=>s.rows[5][0].uid=s.rows[0][0].uid,s=>s.rows[0][0].note='shadow',
    s=>s.rows[5][0].slot=deskSize,s=>s.rows[0][0].anchor='?',
    s=>s.rows[0][0].format='CD',s=>s.unlockedShelves++,s=>s.limitDate='2026-02-29',
    s=>s.dailyCount=-1,s=>s.dailyCount=1.5,s=>s.dailyCount='10',
    s=>s.dailyCount=Number.MAX_SAFE_INTEGER+1,s=>s.rows[1]=null,s=>s.page=3
  ]){
    const bad=JSON.parse(raw)
    corrupt(bad)
    const bytes=JSON.stringify(bad),data={[key]:bytes,'runout.collection.5':legacy}
    const medium=memory({...data}),snapshot=load(medium,day)
    assert.equal(snapshot.blocked,'invalid',String(corrupt))
    assert.equal(snapshot.records.size,0)
    const c=createCollection(snapshot,medium)
    c.persist()
    c.apply({type:'add',item:lp(2)},day)
    assert.deepEqual(medium.data,data)
  }
})

test('ambiguous legacy rows cannot be promoted, disabled reads cannot cause a write',()=>{
  const one=lp(),two=lp(1)
  for(const rows of [[[one],[lp()],[]],[[one],[{...two,uid:one.uid}],[]],
    [[],[],[one,two].map(i=>({...i,format:'CD',face:true,slot:4}))]]){
    const raw=JSON.stringify({rows,page:0})
    const store=memory({'runout.collection.5':raw})
    const loaded=load(store,day)
    assert.equal(loaded.blocked,'invalid')
    assert.equal(save(store,loaded),false)
    assert.deepEqual(store.data,{'runout.collection.5':raw})
  }
  const denied={getItem(){throw Error('denied')},setItem(){assert.fail('unexpected write')}}
  const s=load(denied,day)
  assert.equal(s.blocked,'unavailable')
  createCollection(s,denied).persist()
})

test('failed migration, write and undo publish nothing, retry charges once',()=>{
  const legacy=JSON.stringify({rows:empty(),page:0})
  const store=memory({'runout.collection.5':legacy}),write=store.setItem
  const deny=()=>{throw Object.assign(Error('full'),{name:'QuotaExceededError'})}
  store.setItem=deny
  const warnings=[],loaded=load(store,day),c=createCollection(loaded,store,w=>warnings.push(w))
  let renders=0
  c.subscribe(()=>renders++)
  assert.equal(c.persist(),false)
  const action={type:'add',item:lp()}
  assert.equal(c.apply(action,day).error,'write')
  assert.equal(c.get(),loaded)
  assert.equal(renders,0)
  assert.deepEqual(store.data,{'runout.collection.5':legacy})
  assert.equal(warnings.at(-1),'quota')
  store.setItem=write
  const added=c.apply(action,day),undo={type:'undo',token:added.undo}
  assert.equal(added.state.dailyCount,1)
  const bytes=store.data[key]
  store.setItem=deny
  for(const a of [undo,{type:'edit',id,note:'lost'},{type:'delete',id},{type:'move',item:action.item,r:1}]){
    assert.equal(c.apply(a,day).error,'write')
    assert.equal(c.get(),added.state)
    assert.equal(store.data[key],bytes)
    assert.equal(renders,1)
  }
  store.setItem=write
  assert.ifError(c.apply(undo,day).error)
  assert.equal(c.get().dailyCount,1)
  assert.equal(c.get().records.size,0)
  assert.equal(load(store,day).records.size,0)
  assert.equal(store.data['runout.collection.5'],legacy)
  assert.equal(warnings.at(-1),null)
})

test('shared edits invalidate stale undo but never rebuild physical rows or geometry',()=>{
  const c=createCollection(three())
  const m=c.apply({type:'move',item:c.get().rows[0][0],r:1},day)
  const {geometry,rows}=c.get()
  c.apply({type:'edition',id,editionId:'2026'},day)
  c.apply({type:'edit',id,rating:5},day)
  assert.equal(c.get().rows,rows)
  assert.equal(c.get().geometry,geometry)
  assert.equal(c.apply({type:'undo',token:m.undo},day).error,'stale')
})

test('unplaced records round-trip and unknown legacy envelopes block migration',()=>{
  const disk=memory()
  const s=ok(initial(day),{type:'store',id,note:'saved',rating:3,editionId:'original'})
  save(disk,s)
  assert.deepEqual(load(disk,day),s)
  const placed=ok(load(disk,day),{type:'copy',id,page:0,format:'LP'})
  assert.equal(placed.dailyCount,1)
  assert.deepEqual(placed.records,s.records)
  rejected(placed,{type:'delete',item:{...placed.rows[0][0],uid:'stale'}})
  for(const extra of [{schemaVersion:99},{records:[]}]){
    const store=memory({'runout.collection.5':JSON.stringify({rows:empty(),page:0,...extra})})
    const snapshot=load(store,day)
    assert.equal(snapshot.blocked,'invalid')
    assert.equal(save(store,snapshot),false)
    assert.equal(store.getItem(key),null)
  }
})

test('counts above a lowered limit survive primary and legacy saves until the next day',()=>{
  assert.equal(dailyLimit,10)
  for(const version of [2,3,4,5,6]){
    const storageKey='runout.collection.'+version
    const item={...lp(),face:false}
    const rows=version===2?[[item],[]]:[[item],[],[]]
    const original=JSON.stringify({version,rows,page:0,dailyCount:17,limitDate:day,
      unlockedShelves:1,...version===6?{records:[{id,editionId:null,addedAt:null}]}:{}})
    const disk=memory({[storageKey]:original})
    const s=load(disk,day)
    assert.equal(s.blocked,undefined)
    assert.equal(s.dailyCount,17)
    assert.equal(s.limitExhausted,true)
    assert.equal(s.rows[0][0].uid,item.uid)
    assert.equal(apply(s,{type:'add',item:lp(1)}).error,'limit')
    const edited=ok(s,{type:'edit',id,rating:4.5})
    assert.equal(edited.dailyCount,17)
    assert.ok(save(disk,edited))
    assert.equal(load(disk,day).dailyCount,17)
    assert.equal(load(disk,day).records.get(id).rating,4.5)
    if(version!==6)assert.equal(disk.data[storageKey],original)
    const reset=load(disk,localDay(new Date(2026,11,21)))
    assert.equal(reset.dailyCount,0)
    assert.equal(reset.limitExhausted,false)
    assert.equal(reset.rows[0][0].uid,item.uid)
  }
})
