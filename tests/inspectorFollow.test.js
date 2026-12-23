import test from 'node:test'
import assert from 'node:assert/strict'
import {attachMatteFollow} from '../src/ClearGlass.js'

function inspector(t){
  const node=new EventTarget(),style=new Map(),frames=new Map()
  const rect={left:170,top:80,width:420,height:480}
  const fine=Object.assign(new EventTarget(),{matches:true})
  const reduced=Object.assign(new EventTarget(),{matches:false})
  let id=0
  globalThis.window={matchMedia:q=>q.includes('reduced')?reduced:fine}
  globalThis.requestAnimationFrame=fn=>{frames.set(++id,fn);return id}
  globalThis.cancelAnimationFrame=key=>frames.delete(key)
  node.getBoundingClientRect=()=>rect
  node.style={setProperty:style.set.bind(style),removeProperty:style.delete.bind(style)}
  const dispose=attachMatteFollow(node)
  t.after(()=>{
    dispose()
    delete globalThis.window
    delete globalThis.requestAnimationFrame
    delete globalThis.cancelAnimationFrame
  })
  function send(type,x,y,pointerType='mouse'){
    node.dispatchEvent(Object.assign(new Event(type),{clientX:rect.left+x,clientY:rect.top+y,pointerType}))
  }
  function tick(time){
    for(const [key,fn] of [...frames]){frames.delete(key);fn(time)}
  }
  return {rect,frames,style,send,tick,dispose,fine,reduced}
}

test('matte tracking uses the current card bounds and fades only near the four edges',t=>{
  const {rect,frames,style,send}=inspector(t)
  send('pointerenter',210,220)
  assert.equal(style.size,0)
  for(const [x,y] of [[50,210],[370,210],[200,38],[200,442]]){
    send('pointermove',x,y)
    assert.equal(style.get('--matte-x'),x.toFixed(2)+'px')
    assert.equal(style.get('--matte-y'),y.toFixed(2)+'px')
    assert.equal(Number(style.get('--matte-alpha')),.5)
    send('pointermove',210,220)
    assert.equal(style.get('--matte-alpha'),'0')
    assert.equal(frames.size,0)
  }
  rect.height=305
  send('pointermove',205,305)
  assert.equal(Number(style.get('--matte-alpha')),1)
  assert.equal(style.size,3)
})

test('matte motion uses 80 ms inertia, settles, and keeps the last reflection still on exit',t=>{
  const {frames,style,send,tick}=inspector(t)
  send('pointerenter',10,2)
  send('pointermove',55,8)
  send('pointermove',120,10)
  assert.equal(frames.size,1)
  tick(10)
  assert.equal(style.get('--matte-x'),(120-110*Math.exp(-16/80)).toFixed(2)+'px')
  for(let i=1;i<50;i++)tick(10+i*16)
  assert.equal(frames.size,0)
  assert.equal(style.get('--matte-x'),'120.00px')
  for(const type of ['pointerleave','pointercancel']){
    send('pointerenter',120,10)
    send('pointermove',280,15)
    send(type)
    assert.equal(style.get('--matte-alpha'),'0')
    assert.equal(style.get('--matte-x'),'120.00px')
    assert.equal(frames.size,0)
  }
})

test('matte tracking ignores touch, stops on preference changes and detaches on close',t=>{
  const {fine,reduced,frames,style,send,dispose}=inspector(t)
  send('pointerenter',7,120,'touch')
  assert.equal(style.size,0)
  for(const media of [fine,reduced]){
    send('pointerenter',10,10)
    send('pointermove',40,8)
    assert.equal(frames.size,1)
    media.matches=!media.matches
    media.dispatchEvent(new Event('change'))
    send('pointermove',3,100)
    assert.equal(style.size,0)
    assert.equal(frames.size,0)
    media.matches=!media.matches
  }
  send('pointerenter',10,10)
  send('pointermove',60,15)
  dispose()
  send('pointermove',10,100)
  assert.equal(frames.size,0)
  assert.equal(style.size,0)
})
