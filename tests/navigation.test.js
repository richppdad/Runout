import test from 'node:test'
import assert from 'node:assert/strict'
import {CabinetTrack,cabinetWheel,cabinetTarget,advanceCabinet} from '../src/navigation.js'

function simulate(){
  const wheel=cabinetWheel(),directions=[]
  let time=0
  return {directions,send(dx,dt=16,edge=true){
    time+=dt
    const result=wheel(dx,time,edge)
    if(result.direction)directions.push(result.direction)
    return result
  },stroke(dir,gap=16){this.send(dir*12,gap);this.send(dir*17);this.send(dir*20)}}
}

test('slow and quick independent gestures each issue one request',()=>{
  const s=simulate()
  s.stroke(1);s.stroke(1,110);s.stroke(-1,520)
  assert.deepEqual(s.directions,[1,1,-1])
})
test('a continuous stroke and its long decaying tail issue just one request',()=>{
  const s=simulate()
  s.stroke(1)
  for(let i=0;i<50;i++)s.send(14,16)
  for(const dx of [11,9,8,6,5,4,3,2,1,1,1])s.send(dx,16)
  for(let i=0;i<20;i++)s.send(3,175)
  assert.deepEqual(s.directions,[1])
})
test('an accelerating stroke after a decayed momentum tail can rearm early',()=>{
  const s=simulate()
  s.stroke(1)
  for(const dx of [16,10,7,5,3,2])s.send(dx)
  s.send(13,60);s.send(18);s.send(25)
  assert.deepEqual(s.directions,[1,1])
})
test('small reverse deltas do not unlock the original stroke; firm reversal does',()=>{
  const s=simulate()
  s.stroke(1)
  s.send(-2);s.send(-3);s.send(20);s.send(30)
  assert.deepEqual(s.directions,[1])
  s.stroke(-1)
  assert.deepEqual(s.directions,[1,-1])
  s.send(-30);s.send(-15)
  assert.deepEqual(s.directions,[1,-1])
})
test('native horizontal shelf panning does not contribute to a cabinet swipe',()=>{
  const s=simulate()
  assert.equal(s.send(40,16,false).consume,false)
  assert.equal(s.send(20,16,true).direction,undefined)
  assert.equal(s.send(30,16,true).direction,1)
})

test('five quick swipes change the active target and never stop at intermediate cabinets',()=>{
  const axis={position:0,velocity:0,target:0},positions=[]
  for(let i=0;i<5;i++){
    const before={...axis}
    axis.target=cabinetTarget(axis.position,axis.target,1,10)
    assert.equal(axis.position,before.position)
    assert.equal(axis.velocity,before.velocity)
    assert.equal(axis.target,i+1)
    for(let f=0;f<6;f++){
      assert.equal(advanceCabinet(axis,1/60,10),false)
      assert.ok(axis.velocity>0)
      positions.push(axis.position)
    }
  }
  for(let f=0;f<120;f++){
    if(advanceCabinet(axis,1/60,10))break
    positions.push(axis.position)
  }
  assert.ok(positions.every((p,i)=>!i||p>=positions[i-1]))
  assert.equal(axis.position,5);assert.equal(axis.velocity,0)
})
test('reversal targets a nearby cabinet using the visual position, not a distant goal',()=>{
  const axis={position:1.6,velocity:7,target:5}
  axis.target=cabinetTarget(axis.position,axis.target,-1,10)
  assert.equal(axis.target,1)
  assert.equal(axis.velocity,7)
  let reversed=false
  for(let f=0;f<120;f++){
    const prev=axis.position
    const done=advanceCabinet(axis,1/60,10)
    assert.ok(Math.abs(axis.position-prev)<=7.5/60+.000001)
    reversed||=axis.velocity<0
    if(done)break
  }
  assert.ok(reversed);assert.equal(axis.position,1);assert.equal(axis.velocity,0)
})
test('position is exact and finite even for far targets, long frames and boundaries',()=>{
  const axis={position:0,velocity:0,target:40}
  for(let f=0;f<400;f++){
    const prev=axis.position
    const done=advanceCabinet(axis,f%17===0?.3:1/60,41)
    assert.ok(axis.position>=0&&axis.position<=40)
    assert.ok(Math.abs(axis.position-prev)<=7.5*.05+.000001)
    if(done)break
  }
  assert.equal(axis.position,40);assert.equal(axis.velocity,0)
  assert.equal(cabinetTarget(40,40,1,41),40)
  assert.equal(cabinetTarget(0,0,-1,41),0)
})

// Capture is optional presentation. Its failure must never strand the live
// stage, even when the failure occurs before the first frame is scheduled.
function captureFixture(t){
  const frames=new Map(),layers=new Set(),warnings=[],rendered=[],captures=[]
  let id=0
  const makeNode=()=>({style:{},width:1280,height:640,clientHeight:640,offsetTop:0,
    setAttribute(){},appendChild(child){child.parent=this},
    remove(){layers.delete(this)}})
  const viewport={scrollLeft:0,clientWidth:1280,appendChild(node){layers.add(node)}}
  const stage={parentElement:viewport,clientWidth:1280,offsetLeft:0,offsetTop:0,style:{visibility:''}}
  const view={canvas:makeNode(),textureEpoch:0,wakes:0,
    snapshot(){const node=makeNode();captures.push(node);return node},cabinetSnapshot(rows,page){rendered.push(page);return this.snapshot()},
    preloadCabinets(){},renderCabinet(rows,page){rendered.push(page)},renderNow(){},wake(){this.wakes++}}
  t.mock.method(console,'warn',(...args)=>warnings.push(args))
  const globals={document:{createElement:makeNode},getComputedStyle:()=>({maskImage:'none'}),
    matchMedia:()=>({matches:false}),requestAnimationFrame:fn=>{frames.set(++id,fn);return id},
    cancelAnimationFrame:id=>frames.delete(id)}
  for(const [key,value] of Object.entries(globals)){
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})
    t.after(()=>descriptor?Object.defineProperty(globalThis,key,descriptor):delete globalThis[key])
  }
  const rows=Array.from({length:30},()=>[])
  const track=new CabinetTrack(stage,view)
  function step(dt=16){
    const [id,fn]=frames.entries().next().value
    frames.delete(id);fn(track.last+dt)
  }
  function clean(page,visibility=''){
    assert.equal(track.running,false);assert.equal(track.frame,0)
    assert.equal(frames.size,0);assert.equal(track.tiles.size,0);assert.equal(track.layer,null)
    assert.equal(stage.style.visibility,visibility)
    assert.equal(layers.size,0);assert.ok(captures.every(node=>node.width===0&&node.height===0))
    assert.equal(track.axis.position,page);assert.equal(track.axis.velocity,0)
    assert.equal(rendered.at(-1),page)
  }
  return {track,stage,rows,view,step,clean,warnings,frames,layers}
}
test('failed initial capture restores the stage and permits another trip',t=>{
  const f=captureFixture(t)
  f.view.snapshot=()=>{throw Error('initial capture')}
  f.track.to(0,3,f.rows)
  f.clean(3)
  assert.equal(f.view.wakes,1);assert.equal(f.warnings.length,1)
  f.view.snapshot=()=>({style:{},remove(){}})
  f.track.to(3,4,f.rows)
  for(let n=0;f.track.running&&n<300;n++)f.step()
  f.clean(4)
})
test('failed capture on a later frame settles the newest retarget',t=>{
  const f=captureFixture(t)
  f.stage.style.visibility='visible'
  f.track.to(0,1,f.rows)
  f.track.to(0,8,f.rows)
  f.view.cabinetSnapshot=()=>{throw Error('later capture')}
  f.step()
  f.clean(8,'visible')
  assert.equal(f.view.wakes,1);assert.equal(f.warnings.length,1)
})
test('long healthy transition retains at most two tiles and settles exactly',t=>{
  const f=captureFixture(t)
  f.track.to(0,9,f.rows)
  let peak=0
  for(let n=0;f.track.running&&n<600;n++){f.step();peak=Math.max(peak,f.track.tiles.size)}
  assert.equal(peak,2)
  f.clean(9)
  assert.equal(f.warnings.length,0)
})

test('a failed destination render still releases temporary captures',t=>{
  const f=captureFixture(t)
  f.track.to(0,2,f.rows)
  f.view.cabinetSnapshot=()=>{throw Error('capture')}
  f.view.renderCabinet=()=>{throw Error('renderer unavailable')}
  assert.throws(()=>f.step(),/renderer unavailable/)
  assert.equal(f.track.running,false);assert.equal(f.track.frame,0)
  assert.equal(f.frames.size,0);assert.equal(f.layers.size,0)
  assert.equal(f.track.tiles.size,0);assert.equal(f.stage.style.visibility,'')
  assert.equal(f.view.wakes,1)
})
