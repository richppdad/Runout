import test from 'node:test'
import assert from 'node:assert/strict'
import {cabinetWheel,cabinetTarget,advanceCabinet} from '../src/navigation.js'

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
