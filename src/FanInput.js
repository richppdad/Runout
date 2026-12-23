import {layout} from './collection.js'
import {frame,rack} from './Dimensions.js'
import {spineAt,createRibbon} from './Fan.js'

const delay=235,leaveDelay=110,capture={capture:true}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const point=e=>({x:e.clientX,y:e.clientY,face:e.target?.dataset?.face?e.target:null})
const editable=e=>e.target?.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(e.target?.tagName)

// An album unit follows one fold on the projected shelf. Preserve fractional
// trackpad packets, including reversals. RoomView integrates them in its RAF.
function wheelUnits(e,ribbon){
  const horizontal=Math.abs(e.deltaX)>Math.abs(e.deltaY)
  const delta=horizontal?e.deltaX:e.deltaY
  const step=ribbon.stride*ribbon.scale
  if(e.deltaMode===1)return delta/3
  if(e.deltaMode===2)return delta*(ribbon.count-1)
  return delta/(horizontal?step:Math.max(step,80))
}

// One input owner per cabinet. The table and touch gestures continue through
// their native controls. The complete physical rows are indexed once.
export function installFan({stage,view,rows,announce,grab,inspect,busy}){
  const lanes=rows.slice(0,2).map(layout)
  const physical=new Map()
  for(const cells of lanes)for(const cell of cells)physical.set(cell.item.uid,{cells,cell})
  const container=stage.parentNode
  let warming,waiting,opening,leaving,solo,session,lastPoint
  function coords(p){
    const rect=stage.getBoundingClientRect(),scale=rect.width/frame.width
    const center=rect.left+rect.width/2
    return {x:(p.x-center)/scale,y:(p.y-rect.top)/scale,scale,rect,center}
  }
  function locate(p){
    if(p.face)return physical.get(p.face.dataset.face)
    const {x,y,scale}=coords(p)
    for(const [row,cells] of lanes.entries()){
      const i=spineAt(cells,row,x,y,scale)
      if(i>=0)return {cells,cell:cells[i]}
    }
  }
  function plan(){
    const found=locate(lastPoint)
    if(!found||found.cells!==waiting.cells)return
    const {x,center,scale}=coords(lastPoint)
    const left=Math.max(-rack.width/2+4,(10-center)/scale)
    const right=Math.min(rack.width/2-4,(innerWidth-10-center)/scale)
    if(left>=right)return
    return createRibbon(found.cells,found.cell.index,x,left,right,scale)
  }
  function disarm(){
    clearTimeout(warming)
    clearTimeout(opening)
    waiting=null
  }
  function stay(){
    clearTimeout(leaving)
    leaving=null
  }
  function reset(immediate=true){
    disarm()
    stay()
    if(session||solo)announce(null)
    solo=session=null
    stage.style.cursor=''
    view.endFan(immediate)
  }
  function pick(p){
    const {x,y}=coords(p)
    return view.fanPick(x,y)
  }
  function follow(p){
    // The entry fold or wheel/keyboard selection owns a stationary pointer,
    // even when the projected covers have moved underneath it.
    if(distance(p,session.last)<=2.5){stay();return}
    const hit=pick(p)
    if(hit!=null){
      stay()
      session.last=p
      session.locked=false
      if(view.fan.selected!==hit)view.selectFan(hit)
      return
    }
    const {x,y,scale}=coords(p),b=session.box
    const pad=10/scale
    const behind=locate(p)
    if(x>=b.left-pad&&x<=b.right+pad&&y>=b.top-pad&&y<=b.bottom+pad&&
       (behind?behind.cells===session.ribbon.cells:!p.face))stay()
    else exit()
  }
  function exit(){
    disarm()
    if(!session){stage.style.cursor='';if(solo)reset(false);return}
    if(leaving)return
    leaving=setTimeout(()=>{
      reset(false)
      if(lastPoint&&!busy())track(lastPoint,true)
    },leaveDelay)
  }
  function caption(current,uid,box){
    if(!box||session!==current)return
    const first=!session.box
    session.box=box
    const {center,scale,rect}=session.space
    const fan={upper:session.ribbon.cells===lanes[0],left:center+box.left*scale,right:center+box.right*scale,
      top:rect.top+box.top*scale,bottom:rect.top+box.bottom*scale,x:center+box.x*scale}
    announce(physical.get(uid).cell.item,{fan,x:fan.x,y:(fan.top+fan.bottom)/2})
    if(first&&lastPoint)follow(lastPoint)
  }
  function open(){
    if(!waiting||busy())return disarm()
    const ribbon=plan()
    if(!ribbon)return disarm()
    const current={ribbon,origin:lastPoint,last:lastPoint,locked:true,space:coords(lastPoint)}
    session=current
    if(!view.beginFan(ribbon,(uid,box)=>caption(current,uid,box))){
      // Allow the previous row to finish returning or a dropped LP to land.
      session=null
      if(++waiting.retries>12)return disarm()
      opening=setTimeout(open,60)
      return
    }
    disarm()
    if(!current.box)announce(null)
    stage.style.cursor='grab'
  }
  function track(p,resuming=false){
    const found=locate(p)
    if(!found){
      // The table may have received pointerenter behind a moving fan.
      const missed=p.face&&(resuming||waiting||solo)
      disarm()
      if(solo){solo=null;announce(null)}
      stage.style.cursor=''
      if(missed){
        const item=rows[2]?.find(c=>c.uid===p.face.dataset.face)
        const b=p.face.getBoundingClientRect()
        if(item)announce(item,{x:b.left+b.width/2,y:b.top+b.height/2})
      }
      return
    }
    stage.style.cursor='grab'
    const {cells,cell}=found
    if(cells.length===1){
      disarm()
      if(solo!==cell){
        solo=cell
        announce(cell.item,p)
      }
      return
    }
    if(solo){solo=null;announce(null)}
    if(!waiting||cells!==waiting.cells||distance(p,waiting.point)>8){
      disarm()
      waiting={point:p,cells,retries:0}
      warming=setTimeout(()=>{
        const ribbon=plan()
        if(ribbon&&!busy())view.primeFan(ribbon)
      },90)
      opening=setTimeout(open,delay)
    }
  }
  function move(e){
    if(e.pointerType==='touch'||e.buttons||busy())return
    lastPoint=point(e)
    if(!session){track(lastPoint);return}
    if(session.box)return follow(lastPoint)
    // Allow the pointer to travel over the still-empty part of this row
    // during the spread. Only switching rows or leaving the shelf cancels it.
    const behind=locate(lastPoint)
    const {x,scale}=coords(lastPoint)
    if(Math.abs(x)>rack.width/2+14/scale||
       Math.abs(lastPoint.y-session.origin.y)>rack.clearance*scale||
       (behind&&behind.cells!==session.ribbon.cells)||lastPoint.face&&!behind)exit()
    else stay()
  }
  function leave(e){
    if(e.target!==stage)return
    lastPoint=null
    exit()
  }
  function down(e){
    if(e.pointerType==='touch'){reset();return}
    if(e.button!==0||busy())return
    disarm()
    const p=point(e)
    let cell
    if(session){
      const id=session.locked&&distance(p,session.last)<=2.5?view.fan.selected:pick(p)
      cell=physical.get(id)?.cell
      if(!cell)reset()
    }
    cell??=locate(p)?.cell
    if(!cell)return
    e.stopPropagation()
    grab(e,cell.item)
  }
  function wheel(e){
    if(!session||editable(e))return
    e.stopPropagation()
    if(e.ctrlKey||e.metaKey)return
    e.preventDefault()
    if(busy()||leaving)return
    const delta=wheelUnits(e,session.ribbon)
    if(!delta||!Number.isFinite(delta))return
    session.last=lastPoint
    session.locked=true
    view.scrollFan(delta)
  }
  function key(e){
    if(editable(e)||e.isComposing||e.defaultPrevented)return
    if(e.key==='Escape'&&(waiting||session||solo)){
      e.stopPropagation()
      e.preventDefault()
      reset(false)
      return
    }
    if(!session)return
    if(e.key==='Tab'){reset();return}
    if(e.ctrlKey||e.metaKey||e.altKey)return
    if(!['ArrowLeft','ArrowRight','Enter',' ','PageDown','PageUp'].includes(e.key))return
    e.stopPropagation()
    e.preventDefault()
    if(busy()||!lastPoint||e.key==='PageDown'||e.key==='PageUp')return
    session.last=lastPoint
    session.locked=true
    if(e.key==='ArrowLeft'||e.key==='ArrowRight')view.stepFan(e.key==='ArrowLeft'?-1:1)
    else if(e.key==='Enter'||e.key===' ')inspect(physical.get(view.fan.selected).cell.item)
  }
  const abort=()=>reset()
  const events=[
    [stage,'pointermove',move],[stage,'pointerdown',down],[stage,'pointerleave',leave],
    [stage,'wheel',wheel,{capture:true,passive:false}],
    [window,'keydown',key],[window,'blur',abort],[window,'resize',abort],
    [container,'scroll',abort],[stage,'pointercancel',abort]
  ]
  for(const [el,type,fn,options=capture] of events)el.addEventListener(type,fn,options)
  return {
    reset,
    owns:()=>!!(session||waiting||solo),
    dispose(){
      for(const [el,type,fn,options=capture] of events)el.removeEventListener(type,fn,options)
      reset()
    }
  }
}
