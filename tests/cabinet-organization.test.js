import test from 'node:test'
import assert from 'node:assert/strict'
import {albums} from '../src/albums.js'
import {catalog,initial,empty,fresh,change,createCollection,load,save,key,localDay,deskSize,
  cabinetInput,cabinetTitle,cabinetLabel,cabinetNamesBackupKey,unplacedBackupKey} from '../src/collection.js'
import {indexLocations,mineResults,mineSorts} from '../src/cabinetOrganization.js'
const day='2026-12-20'
function disk(data={}){
  return {data,getItem:k=>data[k]??null,setItem:(k,v)=>{data[k]=v}}
}
const make=()=>({...initial(day),rows:[...empty(),...empty(),...empty()],unlockedShelves:3,dailyCount:10,limitExhausted:true})
const rename=(s,page,name)=>change(s,{type:'rename',page,name},day)
function fixture(){
  const s=make()
  const ids=albums.slice(0,4).map(a=>a.id)
  const [a,b,c,d]=ids
  s.rows[0]=[{uid:'a1',id:a,format:'LP',face:false},{uid:'b1',id:b,format:'LP',face:false}]
  s.rows[3]=[{uid:'b2',id:b,format:'LP',face:true,anchor:0}]
  s.rows[5]=[{uid:'c2',id:c,format:'CD',face:true,slot:2},{uid:'a2',id:a,format:'CD',face:true,slot:6}]
  s.rows[6]=[{uid:'d3',id:d,format:'LP',face:true}]
  s.records=new Map(ids.map((id,i)=>[id,{id,addedAt:[100,300,null,200][i],editionId:'ed',rating:[4.5,null,5,3][i],note:'note'}]))
  return s
}
test('names are optional, trim, case and duplicate names, empty resets and identity remain',()=>{
  let s=fixture(),old=s
  assert.equal(cabinetTitle(s.cabinetNames,0),'Шкаф 1')
  for(const page of [0,1,2])s=rename(s,page,'  Любимое  ').state
  assert.equal(cabinetLabel(s.cabinetNames,1),'Любимое · Шкаф 2')
  assert.equal(s.rows,old.rows);assert.equal(s.records,old.records)
  assert.equal(s.dailyCount,10);assert.equal(s.unlockedShelves,3);assert.equal(s.page,0)
  s=rename(s,1,' ').state
  assert.equal(cabinetTitle(s.cabinetNames,1),'Шкаф 2')
  assert.equal(s.cabinetNames[0],'Любимое')
  const m=disk();save(m,s);assert.deepEqual(load(m,day),s)
})
test('grapheme limit, mixed alphabets and rejected controls/invalid cabinet IDs',()=>{
  const s=make(),emoji='👩🏽‍🎤',accent='e\u0301'
  assert.equal(cabinetInput(emoji.repeat(31)),emoji.repeat(30))
  assert.equal(cabinetInput(accent.repeat(31)),accent.repeat(30))
  assert.equal(cabinetInput('A'.repeat(31)),'A'.repeat(30))
  assert.equal(rename(s,2,'Jazz / Джаз № 2').state.cabinetNames[2],'Jazz / Джаз № 2')
  assert.equal(rename(s,0,' '.repeat(2)+'A'.repeat(30)+' ').state.cabinetNames[0],'A'.repeat(30))
  for(const name of ['a\nb','a\tb','\u0000','\ud800','a\u2028b','a\u202eb','a'.repeat(31),null,42]){
    assert.equal(rename(s,0,name).error,'metadata')
    assert.equal(rename(s,0,name).state,s)
  }
  for(const p of [-1,3,1.2,'1',null,NaN])assert.equal(rename(s,p,'OK').error,'stale')
})
test('legacy v2-v5 and v6 without names preserve collection, metadata, day and cabinets',()=>{
  const a=albums[0].id,b=albums[1].id
  for(const version of [2,3,4,5]){
    const first={uid:'legacy-a',id:a,format:'LP',face:false,rating:4.5,note:'keep'}
    const second={uid:'legacy-b',id:b,format:'LP',face:false}
    const stride=version===2?2:3
    const rows=Array.from({length:stride*2},()=>[]);rows[0]=[first];rows[stride]=[second]
    const legacy=JSON.stringify({version,rows,page:1,unlockedShelves:2,limitDate:day,dailyCount:7})
    const m=disk({['runout.collection.'+version]:legacy}),s=load(m,day)
    assert.equal(s.blocked,undefined);assert.equal(s.page,1);assert.equal(s.unlockedShelves,2)
    assert.equal(s.rows[0][0].uid,'legacy-a');assert.equal(s.rows[3][0].uid,'legacy-b')
    assert.equal(s.records.get(a).rating,4.5);assert.equal(s.records.get(a).note,'keep')
    assert.equal(s.dailyCount,7);assert.equal(s.cabinetNames,undefined)
    const named=rename(s,1,'Jazz').state;save(m,named)
    assert.deepEqual(load(m,day),named);assert.equal(m.data['runout.collection.'+version],legacy)
  }
  const m=disk(),s=fixture();save(m,s);assert.deepEqual(load(m,day),s);assert.ok(!('cabinetNames' in JSON.parse(m.data[key])))
})
test('malformed optional names protect exact original, preserve valid records and names, reuse backup',()=>{
  const s=fixture(),m=disk();save(m,s)
  const original=JSON.parse(m.data[key]);original.cabinetNames={0:'Jazz',1:'a\nb',2:'',99:'lost',x:'bad'}
  const raw=JSON.stringify(original);m.data[key]=raw
  m.data[cabinetNamesBackupKey]='previous backup'
  const loaded=load(m,day)
  assert.deepEqual(loaded.cabinetNames,{0:'Jazz'})
  assert.equal(loaded.namesRecovered,true);assert.equal(loaded.blocked,undefined)
  assert.equal(m.data[cabinetNamesBackupKey+'.1'],raw)
  assert.deepEqual(loaded.rows,s.rows);assert.deepEqual(loaded.records,s.records)
  load(m,day);assert.equal(Object.keys(m.data).length,3)
  assert.ok(save(m,loaded));assert.equal(load(m,day).namesRecovered,undefined)
  const denied=disk({[key]:raw});denied.setItem=()=>{throw Error('denied')}
  const blocked=load(denied,day);assert.equal(blocked.blocked,'backup')
  assert.deepEqual(blocked.rows,s.rows);assert.deepEqual(blocked.records,s.records)
  assert.equal(save(denied,rename(blocked,1,'Temporary').state),false)
  assert.equal(denied.data[key],raw)
  for(const names of [null,[],false,'malformed']){
    const d=disk({[key]:JSON.stringify({...original,cabinetNames:names})});const l=load(d,day)
    assert.ok(l.namesRecovered);assert.deepEqual(l.rows,s.rows)
  }
})
test('invalid optional names and unplaced records share the existing exact backup safety',()=>{
  const s=fixture(),m=disk();save(m,s);const data=JSON.parse(m.data[key])
  data.records.push({id:albums[5].id,addedAt:null,editionId:null})
  data.cabinetNames={0:'Jazz',1:'wrong\nname'}
  const raw=JSON.stringify(data);m.data[key]=raw
  const loaded=load(m,day)
  assert.equal(m.data[unplacedBackupKey],raw);assert.equal(loaded.records.size,s.records.size)
  assert.equal(loaded.cabinetNames[0],'Jazz')
})
test('transactional rename neither changes geometry nor cancels physical undo; write failure preserves state',()=>{
  const s=fixture(),m=disk();save(m,s);let warning
  const c=createCollection(s,m,w=>warning=w)
  const item=s.rows[6][0],removed=c.apply({type:'remove',item,expectedLast:true},day)
  const before=c.get();assert.ok(removed.undo)
  const r=c.apply({type:'rename',page:2,name:'Classic'},day);assert.ifError(r.error)
  assert.equal(c.get().rows,before.rows);assert.equal(c.get().records,before.records);assert.equal(c.get().geometry,before.geometry)
  const undo=c.apply({type:'undo',token:removed.undo},day);assert.ifError(undo.error)
  assert.equal(c.get().cabinetNames[2],'Classic');assert.deepEqual(c.get().rows,s.rows);assert.deepEqual(c.get().records,s.records)
  const stable=c.get(),raw=m.data[key];m.setItem=()=>{throw Object.assign(Error('quota'),{name:'QuotaExceededError'})}
  const failure=c.apply({type:'rename',page:2,name:'lost'},day)
  assert.equal(failure.error,'write');assert.equal(warning,'quota');assert.equal(c.get(),stable);assert.equal(m.data[key],raw)
  const next=change(stable,{type:'rename',page:0,name:'Tomorrow'},'2026-12-21').state
  assert.equal(next.dailyCount,0);assert.equal(next.cabinetNames[2],'Classic')
})
test('newly unlocked cabinets start unnamed; existing names survive expansion and add/undo',()=>{
  const s=initial(day);s.cabinetNames={0:'My records'}
  const items=albums.slice(0,15).map((a,i)=>({uid:'unlock-'+i,id:a.id,format:'LP',face:false}))
  s.rows[0]=items.slice(0,14)
  s.records=new Map(items.slice(0,14).map(i=>[i.id,{id:i.id,addedAt:null,editionId:null}]))
  const added=change(s,{type:'add',item:items[14]},day)
  assert.equal(added.unlocked,true);assert.equal(cabinetTitle(added.state.cabinetNames,1),'Шкаф 2')
  assert.equal(added.state.cabinetNames[0],'My records')
  const named=rename(added.state,1,'New').state
  const undone=change(named,{type:'undo',token:added.undo},day).state
  assert.equal(undone.unlockedShelves,2);assert.equal(undone.cabinetNames[1],'New')
})
test('physical order, filter copy UID, text search, empty cabinet and queue',()=>{
  const s=fixture(),index=indexLocations(s.rows),ids=s.rows[0].map(i=>i.id)
  const [a,b]=ids,c=s.rows[5][0].id,d=s.rows[6][0].id
  const all=mineResults(index,s.records)
  assert.deepEqual(all.map(v=>v.a.id),[a,b,c,d]);assert.equal(all[0].entries.length,2)
  const here=mineResults(index,s.records,{page:1})
  assert.deepEqual(here.map(v=>v.a.id),[b,c,a])
  assert.deepEqual(here.map(v=>v.entries[0].item.uid),['b2','c2','a2'])
  assert.equal(mineResults(index,s.records,{page:1,query:catalog.get(a).artist}).some(v=>v.a.id===a),true)
  assert.deepEqual(mineResults(index,s.records,{page:3}),[])
  const queueRows=[[],[],[{uid:'desk',id:a,format:'CD',slot:1},{uid:'queue',id:b,format:'CD'}]]
  assert.deepEqual(mineResults(indexLocations(queueRows),s.records).map(v=>v.entries[0].item.uid),['desk','queue'])
  assert.equal(s.rows[5][1].uid,'a2');assert.equal(index.size,4)
})
test('six deterministic sorts, numeric/case ties, unknown values last; no mutations',()=>{
  const ids=['qa-sort-a','qa-sort-b','qa-sort-c','qa-sort-d']
  const entries=[
    {artist:'Artist 10',title:'Abc 10',year:2000},
    {artist:'artist 2',title:'Abc 2',year:1990},
    {artist:'Artist 2',title:'Abc 2',year:null},
    {artist:'Ян',title:'Альбом',year:2010}
  ]
  const rows=[ids.map((id,i)=>({uid:'qa-'+i,id,format:'LP',face:false})),[],[]]
  const records=new Map(ids.map((id,i)=>[id,{id,addedAt:[5,5,null,10][i],rating:[3,5,null,4][i]}]))
  ids.forEach((id,i)=>catalog.set(id,{id,...entries[i]}))
  try{
    const index=indexLocations(rows),frozen=JSON.stringify(rows),rec=JSON.stringify([...records])
    const sorted=sort=>mineResults(index,records,{sort}).map(x=>x.a.id)
    assert.deepEqual(sorted('position'),ids)
    assert.deepEqual(sorted('date'),[ids[3],ids[1],ids[0],ids[2]])
    assert.deepEqual(sorted('year'),[ids[1],ids[0],ids[3],ids[2]])
    assert.deepEqual(sorted('rating'),[ids[1],ids[3],ids[0],ids[2]])
    for(const order of ['artist','title']){
      const list=sorted(order);assert.ok(list.indexOf(ids[1])<list.indexOf(ids[0]))
      assert.ok(list.indexOf(ids[1])<list.indexOf(ids[2]))
    }
    for(const [sort] of mineSorts)assert.deepEqual(sorted(sort),sorted(sort))
    assert.equal(JSON.stringify(rows),frozen);assert.equal(JSON.stringify([...records]),rec)
  }finally{for(const id of ids)catalog.delete(id)}
})
