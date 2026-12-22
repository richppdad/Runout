import test from 'node:test'
import assert from 'node:assert/strict'
import {attachFollow} from '../src/ClearGlass.js'

function setup(t){
  const frames=new Map()
  let id=0
  const fine=Object.assign(new EventTarget(),{matches:true})
  const reduced=Object.assign(new EventTarget(),{matches:false})
  globalThis.window={matchMedia:q=>q.includes('reduced')?reduced:fine}
  globalThis.requestAnimationFrame=fn=>{frames.set(++id,fn);return id}
  globalThis.cancelAnimationFrame=key=>frames.delete(key)
  t.after(()=>{
    delete globalThis.window
    delete globalThis.requestAnimationFrame
    delete globalThis.cancelAnimationFrame
  })
  function surface(){
    const node=new EventTarget(),style=new Map()
    node.getBoundingClientRect=()=>({left:100,top:10,width:200,height:50})
    node.style={setProperty:style.set.bind(style),removeProperty:style.delete.bind(style)}
    const dispose=attachFollow(node)
    const send=(type,clientX,pointerType='mouse')=>node.dispatchEvent(
      Object.assign(new Event(type),{clientX,clientY:30,pointerType}))
    return {send,dispose,style}
  }
  function tick(time){
    for(const [key,fn] of [...frames]){frames.delete(key);fn(time)}
  }
  return {surface,frames,tick,fine,reduced}
}

test('Follow starts locally, coalesces moves, eases independently and stops at rest',t=>{
  const {surface,frames,tick}=setup(t)
  const a=surface(),b=surface()
  a.send('pointerenter',150)
  b.send('pointerenter',110)
  assert.equal(a.style.get('--lg-x'),'25.00%')
  assert.equal(a.style.get('--lg-y'),'40.00%')
  assert.equal(frames.size,0)
  a.send('pointermove',180)
  a.send('pointermove',310)
  assert.equal(frames.size,1)
  tick(10)
  assert.equal(a.style.get('--lg-x'),(100-75*Math.exp(-16/48)).toFixed(2)+'%')
  tick(110)
  assert.equal(a.style.get('--lg-x'),(100-75*Math.exp(-61/48)).toFixed(2)+'%')
  for(let i=1;i<30;i++)tick(110+i*16)
  assert.equal(frames.size,0)
  assert.equal(a.style.get('--lg-x'),'100.00%')
  assert.equal(b.style.get('--lg-x'),'5.00%')
  a.send('pointermove',160)
  a.send('pointerleave')
  assert.equal(a.style.get('--lg-x'),'100.00%')
  assert.equal(frames.size,0)
  a.send('pointerenter',120)
  assert.equal(a.style.get('--lg-x'),'10.00%')
  a.dispose();b.dispose()
})

test('touch, coarse pointer, reduced motion and disposal stop Follow',t=>{
  const {surface,frames,fine,reduced}=setup(t)
  const a=surface()
  a.send('pointerenter',150,'touch')
  assert.equal(a.style.size,0)
  for(const query of [fine,reduced]){
    a.send('pointerenter',120)
    a.send('pointermove',220)
    assert.equal(frames.size,1)
    query.matches=!query.matches
    query.dispatchEvent(new Event('change'))
    a.send('pointermove',200)
    assert.equal(a.style.size,0)
    assert.equal(frames.size,0)
    query.matches=!query.matches
    query.dispatchEvent(new Event('change'))
  }
  a.send('pointerenter',180)
  a.send('pointermove',210)
  a.dispose()
  a.send('pointerenter',150)
  assert.equal(a.style.size,0)
  assert.equal(frames.size,0)
})
