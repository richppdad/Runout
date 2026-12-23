import test from 'node:test'
import assert from 'node:assert/strict'
import {installFan} from '../src/FanInput.js'
import {layout} from '../src/collection.js'
import {frame,shelfY} from '../src/Dimensions.js'

const row=(n,prefix='a')=>Array.from({length:n},(_,index)=>({
  uid:prefix+index,id:String(index),format:'LP',face:false
}))
const face=item=>({dataset:{face:item.uid}})
const rect={left:0,top:40,width:1280}
const scale=rect.width/frame.width
function projected(items,i,j=0){
  const c=layout(items)[i]
  const x=(c.x-c.shift*.5)*frame.distance/(frame.distance+c.inset)
  const y=frame.eye+frame.height/2-frame.offset-shelfY(j)-157.5
  return {clientX:rect.width/2+x*scale,clientY:rect.top+y*scale,pointerType:'mouse'}
}
function emit(el,type,{target,...init}={}){
  const e=Object.assign(new Event(type,{cancelable:true}),init)
  if(target)Object.defineProperty(e,'target',{value:target})
  el.dispatchEvent(e)
  return e
}
function setup(t,rows){
  t.mock.timers.enable({apis:['setTimeout']})
  globalThis.innerWidth=rect.width
  globalThis.window=new EventTarget()
  const parent=new EventTarget(),stage=Object.assign(new EventTarget(),{
    style:{},parentNode:parent,getBoundingClientRect:()=>rect
  })
  const view={
    warmed:[],opened:[],deltas:[],picks:0,
    primeFan(ribbon){this.warmed.push(ribbon.entryUid)},
    beginFan(ribbon,caption){
      this.opened.push(ribbon)
      this.fan={selected:ribbon.entryUid,caption}
      return true
    },
    endFan(){this.fan=null},
    fanPick(){this.picks++;return this.hit},
    selectFan(id){this.fan.selected=id},
    stepFan(n){this.step=n},
    scrollFan(delta){this.deltas.push(delta)}
  }
  const calls={captions:[],grabs:[],inspected:[]}
  const input=installFan({stage,view,rows,busy:()=>!!view.busy,
    announce:(item,p)=>calls.captions.push([item?.uid,p]),
    grab:(e,item)=>calls.grabs.push(item.uid),inspect:item=>calls.inspected.push(item.uid)})
  const move=p=>emit(stage,'pointermove',p)
  const key=(key,props)=>emit(window,'keydown',{key,...props})
  const wheel=delta=>emit(stage,'wheel',{deltaX:0,deltaY:0,deltaMode:0,...delta})
  const tick=ms=>t.mock.timers.tick(ms)
  const show=()=>view.fan.caption(view.fan.selected,{left:-970,right:970,top:190,bottom:515,x:45})
  t.after(()=>{input.dispose();delete globalThis.innerWidth;delete globalThis.window})
  return {input,view,stage,parent,calls,move,key,wheel,tick,show}
}

test('physical entry survives the opening, scrolling and a stationary pointer',t=>{
  const items=row(300),at=projected(items,174)
  const {view,stage,calls,move,key,wheel,tick,show}=setup(t,[items,[],[]])
  move(at)
  tick(240)
  assert.deepEqual(view.warmed,['a174'])
  assert.equal(view.fan.selected,'a174')
  view.hit='a166'
  show()
  assert.equal(view.fan.selected,'a174')
  assert.equal(calls.captions.at(-1)[1].fan.x,640+45*scale)
  const step=view.opened[0].stride*scale
  assert.equal(wheel({deltaX:step,deltaY:4}).defaultPrevented,true)
  assert.equal(view.deltas[0],1)
  for(let i=0;i<48;i++)wheel({deltaX:-step/48})
  assert.ok(Math.abs(view.deltas.reduce((a,b)=>a+b,0))<1e-8)
  wheel({deltaMode:1,deltaY:-3})
  assert.equal(view.deltas.at(-1),-1)
  wheel({deltaMode:2,deltaY:1})
  assert.equal(view.deltas.at(-1),view.opened[0].count-1)
  assert.equal(view.opened.length,1)
  view.fan.selected='a172'
  show()
  move(at)
  assert.equal(view.picks,0)
  assert.equal(calls.captions.at(-1)[0],'a172')
  emit(stage,'pointerdown',{...at,button:0})
  assert.deepEqual(calls.grabs,['a172'])
  move({...at,clientX:at.clientX+30})
  assert.equal(view.fan.selected,'a166')
  view.hit='a168'
  emit(stage,'pointerdown',{...at,clientX:at.clientX+30,button:0})
  assert.deepEqual(calls.grabs,['a172','a168'])
  key('Enter')
  assert.deepEqual(calls.inspected,['a166'])
})

test('keyboard, cabinet wheel and drag priority are scoped to one ribbon',t=>{
  const items=row(5),at=projected(items,2)
  const {view,move,key,wheel,tick,show}=setup(t,[items,[],[]])
  assert.equal(wheel({deltaX:70}).defaultPrevented,false)
  move(at);tick(240);show()
  assert.equal(key('ArrowRight',{target:{tagName:'INPUT'}}).defaultPrevented,false)
  assert.equal(key('ArrowLeft').defaultPrevented,true)
  assert.equal(view.step,-1)
  key('ArrowRight')
  assert.equal(view.step,1)
  assert.equal(key('PageDown').defaultPrevented,true)
  assert.equal(key('PageUp').defaultPrevented,true)
  assert.equal(wheel({deltaY:-90,ctrlKey:true}).defaultPrevented,false)
  view.busy=true
  assert.equal(wheel({deltaX:100}).defaultPrevented,true)
  assert.equal(view.deltas.length,0)
  view.busy=false
  wheel({deltaY:100})
  assert.ok(view.deltas[0]>0)
  assert.equal(key('Escape').defaultPrevented,true)
  assert.equal(view.fan,null)
  assert.equal(wheel({deltaX:80}).defaultPrevented,false)
  assert.equal(key('ArrowLeft').defaultPrevented,false)
})

test('a face-out entry includes adjacent spines, then switches to the other row without table items',t=>{
  const upper=row(5),lower=row(5,'b'),cd={uid:'cd',format:'CD',face:true}
  upper[2].face=true
  const {view,move,tick,show}=setup(t,[upper,lower,[cd]])
  move({...projected(upper,2),target:face(upper[2])})
  tick(240);show()
  assert.equal(view.fan.selected,'a2')
  assert.deepEqual(view.opened[0].cells.map(c=>c.item),upper)
  move(projected(lower,4,1))
  tick(120);tick(240)
  assert.equal(view.fan.selected,'b4')
  assert.deepEqual(view.opened[1].cells.map(c=>c.item),lower)
  move({clientX:600,clientY:480,target:{...face(cd),getBoundingClientRect:()=>rect}})
  tick(120);tick(240)
  assert.equal(view.fan,null)
  assert.equal(view.opened.length,2)
})

test('solo rows, touch and interrupted dwell never start a stray fan',t=>{
  const items=row(5)
  const {input,view,stage,parent,move,tick,calls}=setup(t,[row(1,'one'),items,[]])
  move(projected(row(1,'one'),0))
  tick(260)
  assert.equal(calls.captions.at(-1)[0],'one0')
  const p=projected(items,3,1)
  move({...p,pointerType:'touch'})
  assert.equal(emit(stage,'pointerdown',{...p,pointerType:'touch',button:0}).cancelBubble,false)
  assert.equal(calls.grabs.length,0)
  for(const [target,type] of [[window,'resize'],[window,'blur'],[stage,'pointercancel'],[parent,'scroll'],[stage,'pointerleave']]){
    move(p);tick(50)
    emit(target,type)
    tick(300)
    assert.equal(input.owns(),false)
  }
  move(p)
  input.dispose()
  tick(400);move(p);tick(400)
  assert.deepEqual(view.warmed,[])
  assert.deepEqual(view.opened,[])
})

test('empty shelf, cancelled retries and stale callbacks cannot reopen a ribbon',t=>{
  const items=row(2),at=projected(items,1,1)
  const {input,view,move,tick,key,calls}=setup(t,[[],items,[]])
  move(projected(items,1))
  tick(300)
  assert.equal(input.owns(),false)
  const begin=view.beginFan
  let attempts=0
  view.beginFan=()=>{attempts++;return false}
  move(at);tick(240)
  assert.equal(attempts,1)
  key('Escape')
  tick(300)
  assert.equal(attempts,1)
  view.beginFan=begin
  move(at);tick(240)
  const stale=view.fan.caption
  input.reset()
  const count=calls.captions.length
  stale('a1',{left:-980,right:980,top:600,bottom:890,x:12})
  assert.equal(calls.captions.length,count)
  assert.equal(input.owns(),false)
})
