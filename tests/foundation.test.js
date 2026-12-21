import test from 'node:test'
import assert from 'node:assert/strict'
import {albums} from '../src/albums.js'
import {sample} from './fixtures.js'
import {change,createCollection,dailyLimit,deskSize,empty,fresh,initial,key,layout,
  load,localDay,lookup,place,progress,save,unplacedBackupKey} from '../src/collection.js'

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
  const a=ok(s,{type:'add',item:lp(1),r:6})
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
  const s=ok(initial(day),{type:'add',item:{...lp(),rating:4.5,note:'keep'}})
  assert.equal(lookup(s,id).placements.length,1)
  assert.equal(progress(s.rows),1)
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

test('remove one, detach last, reject bulk delete, undo and re-add without refund',()=>{
  const s=ok(three(),{type:'edit',id,note:'mine',rating:5})
  rejected(s,{type:'delete',id})
  const removed=apply(s,{type:'remove',item:s.rows[5][0],expectedLast:false})
  assert.ifError(removed.error)
  assert.equal(lookup(removed.state,id).placements.length,2)
  assert.equal(removed.state.records,s.records)
  assert.deepEqual(ok(removed.state,{type:'undo',token:removed.undo}).rows,s.rows)
  const next=ok(removed.state,{type:'detach',item:s.rows[0][0]})
  assert.equal(next.records.get(id).rating,5)
  const del=apply(next,{type:'detach',item:s.rows[8][0]})
  assert.ifError(del.error)
  assert.equal(lookup(del.state,id),null)
  assert.equal(progress(del.state.rows),0)
  assert.equal(del.state.dailyCount,1)
  assert.equal(roundtrip(del.state).unlockedShelves,3)
  const restored=ok(del.state,{type:'undo',token:del.undo})
  assert.deepEqual(restored.rows,next.rows)
  assert.deepEqual(restored.records,next.records)
  assert.equal(lookup(ok(next,{type:'delete',id}),id),null)
  const again=ok(del.state,{type:'add',item:lp()})
  assert.equal(again.dailyCount,2)
  assert.equal(again.records.get(id).note,undefined)
  rejected(again,{type:'undo',token:del.undo})
  rejected(s,{type:'remove',item:s.rows[5][0],expectedLast:true})
  rejected(next,{type:'remove',item:s.rows[8][0],expectedLast:false})
})
test('quota limits only creation and resets once at local midnight or after absence',()=>{
  let s=opened()
  for(let i=0;i<dailyLimit;i++)s=ok(s,{type:'add',item:lp(i)})
  rejected(s,{type:'store',id:albums[dailyLimit].id})
  rejected(s,{type:'add',item:lp(dailyLimit)})
  s=ok(s,{type:'copy',id,page:1,format:'CD'})
  s=ok(s,{type:'edit',id,rating:1})
  s=ok(s,{type:'edition',id,editionId:'original'})
  s=ok(s,{type:'move',item:s.rows[0][0],r:7})
  s=ok(s,{type:'format',item:{...s.rows[7][0],format:'CD',face:true}})
  assert.equal(s.dailyCount,dailyLimit)
  const one=ok(s,{type:'remove',item:lookup(s,id).placements[0].item})
  rejected(ok(one,{type:'delete',id}),{type:'add',item:lp()})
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
  for(let i=0;i<14;i++){
    const current=localDay(new Date(2026,11,19+Math.floor(i/dailyLimit)))
    s=change(s,{type:'add',item:lp(i)},current).state
  }
  assert.equal(progress(s.rows),14)
  const placed=apply(s,{type:'add',item:lp(14)})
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

test('unplaced records are excluded only after an exact backup; unknown legacy envelopes block migration',()=>{
  const s=ok(initial(day),{type:'add',item:lp(1)})
  const disk=memory()
  save(disk,s)
  const data=JSON.parse(disk.data[key])
  data.records.push({id,note:'saved',rating:3,editionId:'original',addedAt:123})
  const raw=JSON.stringify(data)
  disk.data[key]=raw
  disk.data[unplacedBackupKey]='older backup'
  const restored=load(disk,day)
  assert.deepEqual(restored,s)
  assert.equal(disk.data[key],raw)
  assert.equal(disk.data[unplacedBackupKey],'older backup')
  assert.equal(disk.data[unplacedBackupKey+'.1'],raw)
  assert.deepEqual(load(disk,day),s)
  assert.equal(Object.keys(disk.data).length,3)
  save(disk,restored)
  assert.deepEqual(load(disk,day),s)
  const placed=ok(restored,{type:'add',item:lp()})
  assert.equal(placed.dailyCount,2)
  assert.equal(placed.records.get(id).note,undefined)
  rejected(placed,{type:'delete',item:{...placed.rows[0][0],uid:'stale'}})
  rejected(restored,{type:'store',id})
  rejected(restored,{type:'copy',id,page:0,format:'LP'})
  const stored=ok(restored,{type:'store',item:lp()})
  assert.equal(lookup(stored,id).placements.length,1)
  for(const extra of [{schemaVersion:99},{records:[]}]){
    const store=memory({'runout.collection.5':JSON.stringify({rows:empty(),page:0,...extra})})
    const snapshot=load(store,day)
    assert.equal(snapshot.blocked,'invalid')
    assert.equal(save(store,snapshot),false)
    assert.equal(store.getItem(key),null)
  }
})

test('backup refusal or unverifiable write preserves the only original and permits only session changes',()=>{
  const raw=JSON.stringify({version:6,records:[{id,editionId:'old',addedAt:123,note:'keep'}],
    rows:empty(),page:0,unlockedShelves:1,dailyCount:10,limitDate:day})
  for(const fail of ['throw','ignore','read']){
    const disk=memory({[key]:raw}),set=disk.setItem,get=disk.getItem
    disk.setItem=(k,v)=>{if(k!==key){if(fail==='throw')throw Error('denied');if(fail==='ignore')return}set(k,v)}
    if(fail==='read')disk.getItem=k=>{if(k!==key)throw Error('read denied');return get(k)}
    const restored=load(disk,day)
    assert.equal(restored.blocked,'backup')
    assert.equal(restored.records.size,0)
    assert.equal(restored.dailyCount,10)
    const c=createCollection(restored,disk)
    assert.ok(c.persist())
    assert.equal(c.apply({type:'add',item:lp()},day).error,'limit')
    assert.equal(disk.data[key],raw)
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

test('B2 queued last instance is removed atomically and undo restores identical locations',()=>{
  const desk=sample(deskSize+1,'CD')
  const rows=[...desk,...empty()]
  const records=new Map(rows.flat().map(i=>[i.id,{id:i.id,editionId:'edition',addedAt:123,rating:4.5,note:'shared'}]))
  const s={...initial(day),rows,records,unlockedShelves:rows.length/3,dailyCount:10,limitExhausted:true}
  const queued=rows[2][deskSize]
  assert.equal(queued.slot,undefined)
  const removed=apply(s,{type:'remove',item:queued,expectedLast:true})
  assert.ifError(removed.error)
  assert.equal(removed.state.records.has(queued.id),false)
  assert.equal(removed.state.dailyCount,10)
  assert.equal(removed.state.unlockedShelves,s.unlockedShelves)
  const restored=ok(removed.state,{type:'undo',token:removed.undo})
  assert.deepEqual(restored.rows,s.rows)
  assert.deepEqual(restored.records,s.records)
  assert.equal(restored.dailyCount,10)
  rejected(restored,{type:'undo',token:removed.undo})
})

test('B2 failed last deletion and failed undo retain the previous persisted snapshot',()=>{
  const s=ok(opened(),{type:'add',item:{...lp(),rating:4.5,note:'keep this'}})
  const item=s.rows[0][0],store=memory()
  save(store,s)
  let fail=false,published=0,warnings=[]
  const db=createCollection(s,{getItem:store.getItem,setItem:(k,v)=>{
    if(fail)throw Error('denied')
    store.setItem(k,v)
  }},w=>warnings.push(w))
  db.subscribe(()=>published++)
  const before=store.data[key]
  fail=true
  assert.equal(db.apply({type:'remove',item,expectedLast:true},day).error,'write')
  assert.equal(store.data[key],before);assert.equal(db.get(),s);assert.equal(published,0)
  fail=false
  const removed=db.apply({type:'remove',item,expectedLast:true},day)
  assert.ifError(removed.error)
  const after=store.data[key]
  fail=true
  assert.equal(db.apply({type:'undo',token:removed.undo},day).error,'write')
  assert.equal(store.data[key],after);assert.equal(db.get(),removed.state);assert.equal(published,1)
  fail=false
  assert.ifError(db.apply({type:'undo',token:removed.undo},day).error)
  assert.deepEqual(db.get().rows,s.rows);assert.deepEqual(db.get().records,s.records)
  assert.equal(db.get().dailyCount,s.dailyCount);assert.equal(published,2)
  assert.ok(warnings.includes('write'))
})

test('B2 1000 locations count as one unique album; deletion never closes cabinets',()=>{
  const s=opened(1000),record={id,editionId:null,addedAt:null}
  s.records.set(id,record)
  for(let p=0;p<1000;p++)s.rows[p*3]=[{...lp(),uid:'b2-'+p}]
  assert.equal(progress(s.rows),1)
  const target=s.rows[1500][0]
  const result=apply(s,{type:'remove',item:target,expectedLast:false})
  assert.ifError(result.error)
  assert.equal(result.state.unlockedShelves,1000)
  assert.equal(lookup(result.state,id).placements.length,999)
  assert.equal(result.state.records.get(id),record)
  const restored=ok(result.state,{type:'undo',token:result.undo})
  assert.deepEqual(restored.rows,s.rows)
})
