import test from 'node:test'
import assert from 'node:assert/strict'
import {albums} from '../src/albums.js'
import {legacyRecords} from './fixtures.js'
import {catalog,createCollection,change,initial,load,save,fresh,dailyLimit,key,localDay,insertion,locate} from '../src/collection.js'

const today='2026-12-18',tomorrow='2026-12-19'
const item=i=>fresh(albums[i],'LP')
const run=(s,a)=>change(s,a,today)
function memory(data={}){
  return {getItem:k=>data[k]??null,setItem:(k,v)=>{data[k]=v}}
}
function filled(){
  let s=initial(today)
  for(let i=0;i<dailyLimit;i++){
    const next=run(s,{type:'add',item:item(i),...[{}, {r:1,x:10},{r:0}][i%3]})
    assert.equal(next.error,undefined)
    assert.equal(next.state.dailyCount,i+1)
    s=next.state
  }
  return s
}
test('04 migration keeps positions and identifiers, original record remains intact',()=>{
  const {rows,page}=filled(),raw=JSON.stringify({rows,page})
  const store=memory({'runout.collection.4':raw})
  const s=load(store,today)
  assert.deepEqual(s,{...initial(today),...JSON.parse(raw),records:legacyRecords(rows)})
  save(store,s)
  assert.equal(store.getItem('runout.collection.4'),raw)
  assert.equal(load(store,today).rows.flat().length,dailyLimit)
})
test('unavailable, malformed and partially valid records remain protected',()=>{
  assert.equal(load({getItem(){throw Error('disabled')}}).blocked,'unavailable')
  for(const raw of ['','{','null',JSON.stringify({rows:[[],42,[]]}),JSON.stringify({...filled(),dailyCount:-1})]){
    const store=memory({[key]:raw}),s=load(store,today)
    assert.ok(s.blocked)
    const result=run(s,{type:'add',item:item(13)})
    assert.equal(result.state.dailyCount,s.dailyCount+1)
    assert.equal(save(store,result.state),false)
    assert.equal(store.getItem(key),raw)
  }
  const s=filled()
  Object.assign(s.rows[0][0],{rating:.5,note:'a '.repeat(11)})
  s.rows[1].push({uid:'ghost',id:'missing'})
  const store=memory({'runout.collection.5':JSON.stringify({...s,records:undefined})})
  const recovered=load(store,today)
  assert.equal(recovered.blocked,'invalid')
  assert.equal(recovered.rows.flat().length,dailyLimit)
  assert.equal(recovered.rows[0][0].rating,undefined)
  assert.equal(recovered.rows[0][0].note,undefined)
  assert.equal(recovered.dailyCount,dailyLimit)
})
test('daily cap covers automatic, pointer and keyboard placements after reload',()=>{
  const store=memory()
  save(store,filled())
  const s=load(store,today)
  for(const placement of [{},{r:0,x:0},{r:1}]){
    const result=run(s,{type:'add',item:item(13),...placement})
    assert.equal(result.error,'limit')
    assert.equal(result.state,s)
  }
  assert.equal(localDay(new Date(2026,11,18,23,59)),today)
  assert.equal(load(store,tomorrow).dailyCount,0)
  assert.equal(change(s,{type:'day'},tomorrow).state.dailyCount,0)
  assert.equal(change(s,{type:'add',item:item(11)},tomorrow).state.dailyCount,1)
})
test('preview cannot replace newer changes or reuse a consumed slot',()=>{
  const c=createCollection(initial(today))
  const a=item(0),b=item(1),preview=insertion(c.get().rows,a,0,0)
  assert.equal(c.apply({type:'add',item:a,r:2},today).error,'space')
  assert.equal(c.get().dailyCount,0)
  c.apply({type:'add',item:b},today)
  c.apply({type:'add',item:a,r:0,x:0,plan:preview},today)
  assert.equal(c.get().rows.flat().length,2)
  assert.equal(c.apply({type:'add',item:item(1)},today).error,'duplicate')
  assert.equal(c.apply({type:'add',item:a},today).error,'duplicate')
  assert.equal(c.get().dailyCount,2)
  assert.equal(c.apply({type:'move',item:item(2),r:1},today).error,'stale')
})
test('undo preserves quota and date, rejects obsolete snapshots and clamps the page',()=>{
  const c=createCollection(initial(today)),a=item(0)
  const first=c.apply({type:'add',item:a},today)
  c.apply({type:'undo',token:first.undo},today)
  assert.equal(c.get().dailyCount,1)
  assert.equal(c.get().rows.flat().length,0)
  const second=c.apply({type:'add',item:a},today)
  c.apply({type:'edit',item:a,note:'still here'},today)
  assert.equal(c.apply({type:'undo',token:second.undo},today).error,'stale')
  const removed=c.apply({type:'remove',item:a},today)
  assert.equal(c.get().dailyCount,2)
  c.apply({type:'undo',token:removed.undo},tomorrow)
  assert.equal(c.get().dailyCount,0)
  assert.equal(c.get().records.get(c.get().rows[0][0].id).note,'still here')
  const added=c.apply({type:'add',item:item(2)},tomorrow)
  assert.equal(c.apply({type:'expand'},tomorrow).error,'locked')
  c.apply({type:'add',item:item(3)},tomorrow)
  assert.equal(c.apply({type:'undo',token:added.undo},tomorrow).error,'stale')
  assert.equal(c.get().page,0)
})
test('ratings and notes persist through physical edits at the limit without a new UID',()=>{
  const c=createCollection(filled()),a=c.get().rows[0][0],store=memory()
  const edit=patch=>c.apply({type:'edit',item:a,...patch},today)
  const find=()=>({...locate(c.get().rows,a.uid).item,...c.get().records.get(a.id)})
  for(const rating of [1,1.5,5,null,3.5]){
    assert.ifError(edit({rating}).error)
    assert.equal(find().rating,rating)
  }
  for(const rating of [.5,0,3.1,6,'1',NaN])assert.equal(edit({rating}).error,'metadata')
  const note='один два три четыре пять шесть семь восемь девять десять'
  assert.ifError(edit({note}).error)
  assert.equal(edit({note:note+' ещё'}).error,'metadata')
  assert.equal(c.get().geometry,undefined)
  for(const op of [{type:'turn',item:{...a,face:true}},{type:'move',item:a,r:1,x:-60},
    {type:'format',item:{...a,format:'CD',face:true}}]){
    assert.ifError(c.apply(op,today).error)
    assert.equal(c.get().dailyCount,dailyLimit)
    assert.equal(find().rating,3.5)
    assert.equal(find().note,note)
  }
  save(store,c.get())
  const copy=load(store,today)
  assert.equal(copy.blocked,undefined)
  assert.deepEqual(JSON.parse(JSON.stringify(find())),{...locate(copy.rows,a.uid).item,...copy.records.get(a.id)})
  assert.equal(copy.dailyCount,dailyLimit)
  assert.ifError(edit({note:''}).error)
})

test('unlock thresholds, legacy expansion, removal and undo preserve earned cabinets',()=>{
  let s=initial(today)
  const expected=[15,35,60,100,150,200]
  let unlocked=1
  for(let n=1;n<=201;n++){
    catalog.set('release'+n,albums[n%albums.length])
    const day=localDay(new Date(2026,11,19+Math.floor((n-1)/dailyLimit)))
    const next=change(s,{type:'add',item:{uid:'lp'+n,id:'release'+n,format:'LP',face:false}},day)
    assert.ifError(next.error)
    s=next.state
    assert.equal(s.limitExhausted,n%dailyLimit===0)
    assert.equal(s.dailyCount,1+(n-1)%dailyLimit)
    assert.equal(next.unlocked,expected.includes(n))
    if(next.unlocked){
      unlocked++
      assert.equal(s.page,unlocked-1)
      const undone=change(s,{type:'undo',token:next.undo},day).state
      assert.equal(undone.rows.flat().length,n-1)
      assert.equal(undone.rows.length,3*unlocked)
      assert.equal(undone.dailyCount,s.dailyCount)
      const removed=change(s,{type:'remove',item:s.rows.flat()[0]},day).state
      assert.equal(removed.unlockedShelves,unlocked)
    }
    assert.equal(s.unlockedShelves,unlocked)
    assert.equal(change(s,{type:'expand'},day).error,'locked')
  }
  const old={...initial(today),rows:[albums.slice(0,15).map(a=>fresh(a,'LP')),[],[]]}
  old.records=legacyRecords(old.rows)
  const expanded=run(old,{type:'expand'}).state
  assert.equal(expanded.page,1)
  const store=memory()
  save(store,expanded)
  assert.deepEqual(load(store,today),expanded)
})

test('drawer is persistent, promotes the oldest waiting case and accepts a manual swap',async()=>{
  const {sample}=await import('./fixtures.js')
  const rows=sample(36,'CD')
  const [first,...rest]=rows[2]
  const hidden=rest[29]
  const state={...initial(today),rows,records:legacyRecords(rows)}
  const next=run(state,{type:'move',item:hidden,r:2,x:0}).state
  assert.equal(next.rows[2][0].uid,hidden.uid)
  assert.equal(next.rows[2].length,36)
  assert.equal(next.dailyCount,0)
  const removed=run(state,{type:'remove',item:first}).state
  assert.equal(removed.rows[2][0].uid,hidden.uid)
  const store=memory()
  save(store,removed)
  assert.deepEqual(load(store,today),removed)
})
