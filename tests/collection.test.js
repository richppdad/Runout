import {sample,legacyRecords} from './fixtures.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {albums} from '../src/albums.js'
import {deskDepth,initial,empty,automatic,place,used,layout,smallRow,insertion,key,load,save,span,fresh,without,matches,locate} from '../src/collection.js'
import {spring} from '../src/Scene.js'
function check(rows,n){
  assert.equal(rows.flat().length,n)
  assert.equal(new Set(rows.flat().map(i=>i.uid)).size,n)
  assert.equal(new Set(rows.flat().map(i=>i.id)).size,n)
  for(const [r,row] of rows.entries()){
    assert.ok(row.every(i=>smallRow(r)===(i.format!=='LP')))
    if(smallRow(r)){
      const onTable=layout(row)
      assert.equal(onTable.length,Math.min(row.length,30))
      assert.equal(new Set(onTable.map(s=>s.item.slot)).size,onTable.length)
      for(const slot of onTable){
        assert.ok(Math.abs(slot.x)+slot.w/2<995)
        assert.ok(slot.along-slot.h/2>0&&slot.along+slot.h/2<deskDepth)
      }
      continue
    }
    assert.ok(used(row)<=span+1e-6)
    let edge=-span/2
    for(const s of layout(row)){
      assert.ok(s.x-s.w/2>=edge-.0001)
      edge=s.x+s.w/2
      assert.ok(edge<=span/2)
      assert.ok(s.d<=315&&s.h<=315)
    }
  }
}
test('empty, search and first LP',()=>{
  const state=load({getItem:()=>null})
  assert.deepEqual(state.rows,empty())
  assert.ok(matches(albums[4],'flower tyler'))
  assert.ok(matches(albums[5],'RADIOHEAD'))
  const first=automatic(state.rows,fresh(albums[4]))
  check(first.rows,1)
  assert.ok(layout(first.rows[0])[0].x<0)
  assert.equal(first.r,0)
  assert.equal(first.item.face,false)
})
test('stable insertion opens space in a row; reorder, move, delete',()=>{
  const rows=sample(16), a=rows[0][2]
  const b=layout(rows[0])
  const next=insertion(rows,fresh(albums[0]),0,b[6].x-.01)
  assert.equal(next.at,6)
  const c=layout(next.rows[0])
  assert.ok(c[5].x===b[5].x && c[7].x>b[6].x)
  assert.equal(next.item.face,false)
  const moved=place(next.rows,a,1)
  assert.equal(moved.rows[1].at(-1).uid,a.uid)
  check(moved.rows,17)
  const reordered=place(moved.rows,a,0,0)
  assert.equal(reordered.rows[0][0].uid,a.uid)
  check(without(reordered.rows,a.uid),16)
})
test('overflow spills onto next shelf, invalid manual drop cannot overwrite',()=>{
  const rows=sample(Math.floor(span/3.115),'LP')
  assert.equal(place(rows,fresh(albums[0]),0),null)
  const result=automatic(rows,fresh(albums[0]))
  assert.equal(result.r,1)
  check(result.rows,rows[0].length+1)
})
for(const n of [10,100,500,1000])test(n+' items: bounds, restore and address',()=>{
  const rows=sample(n)
  check(rows,n)
  const state={...initial(),rows,records:legacyRecords(rows),unlockedShelves:rows.length/3,page:rows.length/3-1}
  const storage={setItem(k,v){this[k]=v},getItem(k){return this[k]}}
  save(storage,state)
  assert.ok(storage[key].length<160000)
  const copy=load(storage)
  assert.deepEqual(copy,state)
  assert.ok(locate(copy.rows,'test-'+(n-1)))
})
test('inertia converges after long frame and reversal',()=>{
  const s={x:0,v:0}
  spring(s,200,.016)
  assert.ok(s.x>0&&s.x<60&&s.v>0)
  for(let i=0;i<140;i++)spring(s,-320,i===0?.42:.016)
  assert.deepEqual(s,{x:-320,v:0})
})

test('duplicate release rejected even across formats, explicit conversion keeps one uid',()=>{
  const item=fresh(albums[0])
  const {rows}=automatic(empty(),item)
  assert.equal(automatic(rows,fresh(albums[0])),null)
  assert.equal(place(rows,fresh(albums[0],'CD'),2),null)
  const updated=automatic(rows,{...item,format:'CD',face:true})
  check(updated.rows,1)
  assert.equal(updated.r,2)
  assert.equal(place(rows,item,2),null)
})
test('legacy library deduplicates, keeps first copy and moves small media to the table',()=>{
  const old={rows:[[fresh(albums[0]),fresh(albums[0],'CD')],[fresh(albums[1],'Кассета')]],page:0}
  old.rows[0][0].face=true
  const result=load({getItem:k=>k==='runout.collection.2'?JSON.stringify(old):null})
  assert.deepEqual(result.rows.map(r=>r.length),[1,0,1])
  assert.equal(result.rows[0][0].face,false)
  assert.equal(result.blocked,'invalid')
})
test('manual insert on the table resolves collisions',()=>{
  let rows=empty()
  for(let i=0;i<11;i++)rows=insertion(rows,fresh(albums[i],i%2?'Кассета':'CD'),2,710).rows
  check(rows,11)
})
test('small media overflow stays in the drawer without filling LP shelves',()=>{
 const rows=sample(100,'CD')
 assert.equal(rows.length,3)
 assert.equal(rows[2].slice(30).length,70)
 assert.ok(rows.every((row,i)=>smallRow(i)||!row.length))
 check(rows,100)
})

test('V3 storage retains LP orientation, removes table coordinates and safely overflows',()=>{
 const old={rows:[[],[],albums.map((a,i)=>({...fresh(a,'CD'),x:i*4,z:330}))],page:0}
 const data=load({getItem:k=>k==='runout.collection.3'?JSON.stringify(old):null})
 check(data.rows,20)
 assert.ok(data.rows.flat().every(i=>i.x===undefined))
})

test('automatic wraps from preferred cabinet, skips full rows and preserves placement metadata',()=>{
  const full=Array.from({length:Math.floor(span/3.115)},(_,i)=>({id:'full-'+i,uid:'full-'+i,format:'LP',face:false}))
  const item={id:'candidate',uid:'candidate',format:'LP',face:true,anchor:25,rating:4.5,note:'keep me'}
  const rows=[[],[],[],full,full.map(i=>({...i,id:i.id+'b',uid:i.uid+'b'})),[]]
  const frozen=rows.map(row=>Object.freeze(row.map(i=>Object.freeze(i))))
  Object.freeze(frozen)
  const result=automatic(frozen,item,1)
  assert.equal(result.r,0);assert.equal(result.at,0)
  assert.deepEqual(result.item,item);assert.equal(result.rows[3],frozen[3])
  assert.deepEqual(frozen[0],[])
  assert.equal(automatic(result.rows,{...item,uid:'other'}),null)
  const moved=automatic(result.rows,item,1)
  assert.deepEqual(moved,result)
})
test('LP capacity, allowTurn and automatic overflow retain the original semantics',()=>{
  const face={id:'face',uid:'face',format:'LP',face:true}
  const full=Array.from({length:Math.floor(span/3.115)-1},(_,i)=>({id:'f'+i,uid:'f'+i,format:'LP',face:false}))
  const rows=[full,full.map(i=>({...i,id:i.id+'b',uid:i.uid+'b'})),[]]
  assert.equal(place(rows,face,0),null)
  const turned=place(rows,face,0,3,true)
  assert.equal(turned.at,3);assert.equal(turned.item.face,false)
  const overflow=automatic(rows,face)
  assert.equal(overflow.r,3);assert.equal(overflow.rows.length,6)
  assert.equal(overflow.item.face,true)
  assert.equal(rows.length,3)
})
test('automatic conversion frees its original table slot and promotes the first waiting case',()=>{
  const table=Array.from({length:32},(_,i)=>({id:'cd'+i,uid:'cd'+i,format:'CD',face:true,slot:i<30?i:undefined,rating:3,note:'note'}))
  const rows=[[],[],table,[],[],[]]
  const result=automatic(rows,{...table[7],format:'LP',face:false,anchor:42},1)
  assert.equal(result.r,3);assert.equal(result.at,0)
  assert.equal(result.rows[2].find(i=>i.uid==='cd30').slot,7)
  assert.equal(result.rows[2].find(i=>i.uid==='cd31').slot,undefined)
  assert.equal(result.item.rating,3);assert.equal(result.item.note,'note');assert.equal(result.item.anchor,42)
  assert.equal(table[7].slot,7)
  const back=place(result.rows,{...result.item,format:'Кассета'},5,4)
  assert.equal(back.r,5);assert.equal(back.item.slot,4);assert.equal(back.item.face,true)
  assert.ok(!('anchor' in back.item));assert.equal(back.rows[3].length,0)
})
