import {layout,clamp} from './collection.js'
import {frame,rack} from './Dimensions.js'
import {spineAt,groupAt,planFan} from './Fan.js'

const delay=235,leaveDelay=110
const arrows=['ArrowLeft','ArrowRight']

// One session for the whole cabinet. No pointer-frequency React state and
// no new hit strips over the row. Touch continues through the shelf buttons.
export function installFan({stage,view,rows,announce,grab,inspect,busy}){
  const lanes=rows.slice(0,2).map(layout)
  const container=stage.parentNode
  let warming,waiting,opening,leaving,solo,session,lastPoint
  const point=e=>({x:e.clientX,y:e.clientY,face:e.target?.dataset?.face?e.target:null})
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
  function coords(p){
    const rect=stage.getBoundingClientRect(),scale=rect.width/frame.width
    const center=rect.left+rect.width/2
    return {x:(p.x-center)/scale,y:(p.y-rect.top)/scale,scale,rect,center}
  }
  function locate(p){
    if(p.face)return
    const space=coords(p),{x,y,scale,center}=space
    const left=Math.max(-rack.width/2-20,(10-center)/scale)
    const right=Math.min(rack.width/2+20,(innerWidth-10-center)/scale)
    for(const [row,cells] of lanes.entries()){
      const i=spineAt(cells,row,x,y,scale)
      if(i<0)continue
      const group=groupAt(cells,i,scale,(right-left)*scale)
      return {space,left,right,group,cell:cells[i]}
    }
  }
  function disarm(){
    clearTimeout(warming)
    clearTimeout(opening)
    waiting=null
  }
  function reset(immediate=true){
    disarm()
    clearTimeout(leaving)
    leaving=null
    if(session||solo)announce(null)
    solo=session=null
    stage.style.cursor=''
    view.endFan(immediate)
  }
  function caption(){
    const {group,index,box}=session
    if(!box)return
    const {center,scale,rect}=coords(session.origin)
    const fan={left:center+box.left*scale,right:center+box.right*scale,
      top:rect.top+box.top*scale,bottom:rect.top+box.bottom*scale}
    announce(group[index].item,{fan,y:(fan.top+fan.bottom)/2})
  }
  function select(index){
    if(index===session.index||index<0)return
    session.index=index
    view.fan.selected=session.group[index].item.uid
    view.wake()
    caption()
  }
  function pick(p){
    const {x,y}=coords(p)
    const id=view.fanPick(x,y)
    return id==null?-1:session.group.findIndex(c=>c.item.uid===id)
  }
  function follow(p){
    const hit=pick(p)
    if(hit>=0){
      clearTimeout(leaving)
      leaving=null
      if(distance(p,session.last)>2.5){
        session.last=p
        select(hit)
      }
      return
    }
    const {x,y,scale}=coords(p),b=session.box
    const pad=10/scale
    if(x>=b.left-pad&&x<=b.right+pad&&y>=b.top-pad&&y<=b.bottom+pad||
       distance(p,session.origin)<12){
      clearTimeout(leaving)
      leaving=null
    }else exit()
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
  function open(){
    if(!waiting||busy())return disarm()
    const found=locate(lastPoint)
    if(!found?.group.length)return disarm()
    const {group,cell,space,left,right}=found
    const index=group.indexOf(cell)
    const plan=planFan(group,index,space.x,left,right,space.scale)
    if(!view.beginFan(plan,cell.item.uid,box=>{
      session.box=box
      // At a side wall the whole pack is shifted inward. The leaf under
      // the stationary pointer must agree with the caption and next click.
      const under=pick(session.origin)
      if(under>=0&&!session.keyboard)select(under)
      caption()
      if(lastPoint)follow(lastPoint)
    })){
      // Wait for the previous return or for a just-dropped LP to land.
      opening=setTimeout(open,60)
      return
    }
    session={group,index,origin:lastPoint,last:lastPoint}
    disarm()
    announce(null)
    stage.style.cursor='grab'
  }
  function track(p,resuming=false){
    // A face may receive pointerenter under the open fan. Restore its usual
    // preview once the pointer has actually left the pack, even if it stops.
    if(p.face&&(resuming||waiting||solo)){
      disarm()
      solo=null
      stage.style.cursor=''
      const item=rows.flat().find(c=>c.uid===p.face.dataset.face)
      const b=p.face.getBoundingClientRect()
      if(item)announce(item,{x:b.left+b.width/2,y:b.top+b.height/2})
      return
    }
    const found=locate(p)
    if(!found||found.group.length){
      if(solo){solo=null;announce(null)}
      if(!found){disarm();stage.style.cursor='';return}
      stage.style.cursor='grab'
      if(!waiting||distance(p,waiting.point)>8||!found.group.includes(waiting.cell)){
        disarm()
        waiting={point:p,cell:found.cell}
        warming=setTimeout(()=>view.primeFan(found.group),90)
        opening=setTimeout(open,delay)
      }
    }else{
      disarm()
      stage.style.cursor='grab'
      if(solo!==found.cell){
        solo=found.cell
        announce(solo.item,p)
      }
    }
  }
  function move(e){
    if(e.pointerType==='touch'||e.buttons||busy())return
    lastPoint=point(e)
    if(!session){track(lastPoint);return}
    if(session.box)follow(lastPoint)
    else if(distance(lastPoint,session.origin)>frame.width*coords(lastPoint).scale*.26)exit()
    else {clearTimeout(leaving);leaving=null}
  }
  function leave(){lastPoint=null;exit()}
  function down(e){
    if(e.pointerType==='touch'){reset();return}
    if(e.button!==0||busy())return
    disarm()
    const p=point(e)
    let cell
    if(session){
      const i=pick(p)
      if(i>=0)cell=session.group[i]
      else if(distance(p,session.origin)<=12)cell=session.group[session.index]
      else reset()
    }
    cell??=locate(p)?.cell
    if(!cell)return
    e.stopPropagation()
    grab(e,cell.item)
  }
  function key(e){
    if(e.key==='Escape'){reset(false);return}
    if(!session)return
    if(e.key==='Tab'){reset();return}
    if(!arrows.includes(e.key)&&e.key!=='Enter'&&e.key!==' ')return
    e.stopPropagation()
    e.preventDefault()
    if(arrows.includes(e.key)){
      session.keyboard=true
      const step=e.key==='ArrowLeft'?-1:1
      select(clamp(session.index+step,0,session.group.length-1))
    }else inspect(session.group[session.index].item)
  }
  const abort=()=>reset()
  const events=[
    [stage,'pointermove',move],[stage,'pointerdown',down],[stage,'pointerleave',leave],
    [window,'keydown',key],[window,'blur',abort],[window,'resize',abort],
    [container,'scroll',abort],[stage,'pointercancel',abort]
  ]
  for(const [el,type,fn] of events)el.addEventListener(type,fn,true)
  return {
    reset,
    owns:()=>!!(session||waiting||solo),
    dispose(){
      for(const [el,type,fn] of events)el.removeEventListener(type,fn,true)
      reset()
    }
  }
}
