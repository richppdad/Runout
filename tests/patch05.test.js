import test from 'node:test'
import assert from 'node:assert/strict'
import {albums} from '../src/albums.js'
import {createCollection,change,initial,load,save,fresh,dailyLimit,key,localDay,insertion,locate} from '../src/collection.js'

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
  assert.deepEqual(s,{...initial(today),...JSON.parse(raw)})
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
  const store=memory({[key]:JSON.stringify(s)})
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
  assert.equal(c.get().rows[0][0].note,'still here')
  const added=c.apply({type:'add',item:item(2)},tomorrow)
  c.apply({type:'expand'},tomorrow)
  assert.equal(c.apply({type:'undo',token:added.undo},tomorrow).error,'stale')
  assert.equal(c.get().page,1)
})
test('ratings and notes persist through physical edits at the limit without a new UID',()=>{
  const c=createCollection(filled()),a=c.get().rows[0][0],store=memory()
  const edit=patch=>c.apply({type:'edit',item:a,...patch},today)
  const find=()=>locate(c.get().rows,a.uid).item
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
  assert.deepEqual(JSON.parse(JSON.stringify(find())),locate(copy.rows,a.uid).item)
  assert.equal(copy.dailyCount,dailyLimit)
  assert.ifError(edit({note:''}).error)
})
