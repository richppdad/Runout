import React from 'react'
import {SearchFilter,useSearchLayout} from './SearchMenu.js'
import {attachMatteFollow,useClearGlass} from './ClearGlass.js'
import {albums} from './albums.js'
import {rack,shelfY} from './Dimensions.js'
import {sizes,headroom,width,createCollection,dailyLimit,noteLimit,words,catalog,clamp,cover,formats,fresh,insertion,copyPlan,layout,load,locate,matches,pageCount,localDay,span,used,pageOf,smallRow,footprint,deskSize,goal,cabinetLabel} from './collection.js'
import {RoomView,W,H,base,hit,planeFactor,frontZ,tableSlot,tablePolygon} from './Scene.js'

import {installFan} from './FanInput.js'
import {CabinetTrack,cabinetTarget,slideHeldAlbum,clickSound,useCabinetSwipe} from './navigation.js'
import {CabinetControls,cabinetIsEmpty,SearchTrigger,SearchQuota,CabinetExpansion} from './MinimalInterface.js'

import {indexLocations,mineResults,mineSorts} from './cabinetOrganization.js'

const el=React.createElement
const {useState,useRef,useLayoutEffect,useEffect}=React
const icons={
  down:'M5 9l7 7 7-7',
  pencil:'M4 20l4.5-1 12-12-3.5-3.5-12 12L4 20zm11-14 3.5 3.5M5 16l3 3',check:'M5 12l5 5L19 7',
  search:'M17 17l5 5 M19 10.8a8.2 8.2 0 1 1-16.4 0 8.2 8.2 0 1 1 16.4 0Z',
  plus:'M12 4v16M4 12h16',close:'M5 5l14 14M5 19 19 5',left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',
  list:'M4 4v16M8 4v16M12 4v16M16 4l5 15',trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  move:'M12 2v20M2 12h20M8 6l4-4 4 4M6 8l-4 4 4 4M8 18l4 4 4-4M18 8l4 4-4 4'
}
function icon(name,size=20){
  return el('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.5,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},el('path',{d:icons[name]}))
}
const num=n=>String(n).padStart(2,'0')
const label=r=>smallRow(r)?'Стол':'Полка '+num(pageOf(r)*2+r%3+1)
const destination=i=>i.format==='LP'?'на полку':'на стол'
const title=i=>catalog.get(i.id).artist+' — '+catalog.get(i.id).title
const fmt=s=>s==='LP'?'Винил':s
const percent=values=>Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v+'%']))
const errors={
  duplicate:'Этот альбом уже в коллекции',
  space:'Недостаточно места. Выбери другую полку',
  stale:'Коллекция изменилась. Выбери альбом заново',
  limit:'Лимит на сегодня исчерпан. Добавления откроются в полночь'
}
const warnings={
  unavailable:'Нет доступа к хранилищу.',
  json:'Не удалось прочитать запись коллекции. Оригинал сохранён.',
  invalid:'Часть данных повреждена. Показаны доступные записи, оригинал сохранён.',
  backup:'Не удалось создать резервную копию прежней библиотеки. Исходные данные сохранены.',
  names:'Некорректные названия шкафов исключены. Исходные данные сохранены в резервной копии.',
  quota:'В хранилище нет свободного места. Действия, которые не удалось сохранить, не применены.',
  write:'Не удалось записать изменения. Действия, которые не удалось сохранить, не применены.'
}

function Personal({item,edit}){
  const [open,setOpen]=useState(false)
  const [excess,setExcess]=useState(false)
  const [preview,setPreview]=useState(null)
  const field=useRef(),trigger=useRef()
  const {rating,note=''}=item
  const display=preview??rating??0
  const value=e=>{
    const box=e.currentTarget.getBoundingClientRect()
    return clamp(Math.ceil((e.clientX-box.left)*10/box.width)/2,1,5)
  }
  function rate(rating){setPreview(null);edit({rating})}
  function keys(e){
    const n=rating??0
    const map={ArrowLeft:Math.max(1,n-.5),ArrowDown:Math.max(1,n-.5),
      ArrowRight:Math.max(1,n+.5),ArrowUp:Math.max(1,n+.5),Home:1,End:5,Delete:null,Backspace:null}
    if(!Object.hasOwn(map,e.key))return
    e.preventDefault()
    rate(map[e.key]===null?null:Math.min(5,map[e.key]))
  }
  useLayoutEffect(()=>{if(open)field.current?.focus()},[open])
  return el('div',{className:'personal'},
    el('div',{className:'rating'},
      el('div',{role:'slider',className:'stars',tabIndex:0,'aria-label':'Оценка','aria-valuemin':1,'aria-valuemax':5,
        'aria-valuenow':rating??1,'aria-valuetext':rating?rating+' из 5':'Без оценки',
        onKeyDown:keys,onPointerMove:e=>{if(e.pointerType==='mouse')setPreview(value(e))},
        onPointerLeave:()=>setPreview(null),onClick:e=>rate(value(e))},
        ...Array.from({length:5},(_,i)=>el('i',{key:i,'aria-hidden':true,style:{'--fill':clamp(display-i,0,1)*100+'%'}}))),
      el('span',null,display?String(display).replace('.',','):'Без оценки'),
      rating&&el('button',{className:'reset','aria-label':'Сбросить оценку',onClick:()=>rate(null)},'Сбросить')),
    el('button',{className:'noteToggle',ref:trigger,'aria-expanded':open,'aria-controls':'personal-note',
      onClick:()=>{setOpen(!open);setExcess(false)}},el('span',null,open?'Заметка':note.trim()||'Добавить заметку'),icon('down',16)),
    open&&el('div',{className:'editor',id:'personal-note'},
      el('textarea',{ref:field,rows:2,value:note,'aria-label':'Заметка','aria-describedby':'word-limit',
        onKeyDown:e=>{if(e.key==='Escape'){e.stopPropagation();setOpen(false);setExcess(false);trigger.current?.focus()}},
        onChange:e=>{
          const note=e.target.value,over=words(note)>noteLimit
          setExcess(over)
          if(!over)edit({note})
        }}),
      el('small',{id:'word-limit',role:'status'},excess?'Не больше '+noteLimit+' слов':words(note)+' / '+noteLimit)))
}

// Keep pointer feedback out of the shelf and catalog render path.
const Peek=React.forwardRef(function Peek(_,ref){
  const [tip,setTip]=useState(null)
  const box=useRef(null),anchor=useRef(null)
  // Keep one cover and caption mounted through short gaps between spines.
  React.useImperativeHandle(ref,()=>next=>{
    setTip(prev=>next||(prev&&{...prev,leaving:true}))
  },[])
  useEffect(()=>{
    if(!tip?.leaving)return
    const timer=setTimeout(()=>setTip(current=>current===tip?null:current),200)
    return ()=>clearTimeout(timer)
  },[tip])
  function place(){
    const node=box.current,point=anchor.current
    if(!node||!point||point.leaving)return
    const {width,height}=node.getBoundingClientRect()
    if(point.fan){
      const {top,bottom,upper}=point.fan
      let x=point.fan.x-width/2
      let y=upper?top-height-10:bottom+10
      const search=upper&&node.closest('.room')?.querySelector('.searchTrigger')?.getBoundingClientRect()
      if(search&&y<search.bottom+4&&x+width>search.left-6&&x<search.right+6){
        // Keep short captions directly over the chosen fold. Move taller
        // titles beside the trigger if they cannot fit under it.
        if(search.bottom+4+height<=top+10)y=search.bottom+4
        else x=point.fan.x<innerWidth/2?search.left-width-8:search.right+8
      }
      node.style.left=clamp(x,10,Math.max(10,innerWidth-width-10))+'px'
      node.style.top=clamp(y,10,Math.max(10,innerHeight-height-10))+'px'
      return
    }
    const gap=point.item.face?12+Math.min(innerWidth,innerHeight*2)*.052:14
    // Keep the same side for neighbouring spines regardless of title length.
    const flip=point.x>clamp(innerWidth-385,innerWidth*.5,innerWidth*.71)
    const x=flip?point.x-gap-width:point.x+gap
    node.style.left=clamp(x,10,Math.max(10,innerWidth-width-10))+'px'
    node.style.top=clamp(point.y-height/2,10,Math.max(10,innerHeight-height-10))+'px'
  }
  useLayoutEffect(()=>{anchor.current=tip;place()},[tip])
  const mounted=!!tip
  useLayoutEffect(()=>{
    if(!mounted)return
    const observer=new ResizeObserver(place)
    observer.observe(box.current)
    window.addEventListener('resize',place)
    return ()=>{observer.disconnect();window.removeEventListener('resize',place)}
  },[mounted])
  if(!tip)return null
  const album=catalog.get(tip.item.id)
  return el('div',{ref:box,className:tip.leaving?'tip-out':'tip','aria-hidden':true},
    !tip.fan&&el('img',{src:cover(album),alt:''}),
    el('div',{className:'tip-caption',style:tip.fan?.upper?{maxWidth:'min(24em, 44vw)'}:undefined},el('strong',null,album.title),el('span',null,album.artist)))
})

function Remove({last,confirm}){
  const [deadline,arm]=useState(0)
  useEffect(()=>{
    if(!deadline)return
    const timer=setTimeout(()=>arm(0),Math.max(0,deadline-Date.now()))
    return ()=>clearTimeout(timer)
  },[deadline])
  const text=deadline?'Удалить альбом полностью?':last?'Удалить из коллекции':'Удалить экземпляр'
  return el('button',{className:'remove','aria-label':text,title:text,'data-confirm':!!deadline,
    onClick:()=>!last||Date.now()<deadline?confirm():arm(Date.now()+3000)},
    !deadline&&icon('trash',17),deadline?text:'Удалить')
}

// A dense run of 3 mm spines is one focusable control. Pick the nearest
// projected fold by binary search without mounting hundreds of hit strips.
function Spines({cells,j,announce,inspect,grab}){
  const current=useRef(0),last=useRef(null)
  const first=hit(cells[0],j,cells),end=hit(cells.at(-1),j,cells)
  const left=first.left-1,right=end.left+end.width+1
  const position=(e,index)=>{
    const box=e.currentTarget.getBoundingClientRect()
    const t=clamp(1-(e.clientY-box.top)/box.height,0,1)
    const cx=i=>(cells[i].x-cells[i].shift*t)*planeFactor
    if(index===undefined){
      const x=((left+(right-left)*(e.clientX-box.left)/box.width)/100-.5)*W
      let lo=0,hi=cells.length-1
      while(lo<hi){
        const mid=(lo+hi)>>1
        if(x<(cx(mid)+cx(mid+1))/2)hi=mid
        else lo=mid+1
      }
      index=lo
    }
    current.current=clamp(index,0,cells.length-1)
    const item=cells[current.current].item
    if(last.current!==item.uid){
      last.current=item.uid
      e.currentTarget.setAttribute('aria-label',title(item))
      const cell=cells[current.current]
      announce(item,{x:box.left+box.width*(50+100*(cell.x-cell.shift/2)*planeFactor/W-left)/(right-left),y:box.top+box.height/2})
    }
    return item
  }
  const leave=()=>{last.current=null;announce(null)}
  return el('button',{className:'hit dense','aria-label':title(cells[0].item),
    style:percent({...first,left,width:right-left}),
    onPointerDown:e=>grab(e,position(e)),onBlur:leave,
    onPointerLeave:e=>{if(e.pointerType==='touch')leave()},
    onFocus:e=>{if(e.currentTarget.matches(':focus-visible'))position(e,current.current)},
    onKeyDown:e=>{
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault()
        position(e,current.current+(e.key==='ArrowLeft'?-1:1))
      }
    },
    onClick:e=>{if(!e.detail)inspect(cells[Math.min(cells.length-1,current.current)].item)}})
}

export function Room({storage}){
  const [warning,setWarning]=useState(null)
  const [collection]=useState(()=>createCollection(load(storage),storage,setWarning))
  const state=React.useSyncExternalStore(collection.subscribe,collection.get)
  const {rows,page,cabinetNames}=state
  const problem=state.blocked||warning||(state.namesRecovered?'names':null)
  const [fallback,setFallback]=useState(false)
  const [panel,setPanel]=useState(null),[expanded,expand]=useState(false)
  const [q,setQ]=useState(''),[format,setFormat]=useState('')
  const [active,setActive]=useState(null),[drag,setDrag]=useState(null)
  const [draft,setDraft]=useState(null)
  const [mineOpen,setMineOpen]=useState(null),[drawerTarget,setDrawerTarget]=useState(null)
  const [minePage,setMinePage]=useState(null),[mineSort,setMineSort]=useState('position')
  const drawerFocus=useRef(null)
  const albumCard=useRef()
  const triggerGlass=useClearGlass(true),searchGlass=useClearGlass(),resultsGlass=useClearGlass()
  const fan=useRef(),peek=useRef(),[note,setNote]=useState(null)
  const [slice,setSlice]=useState(40)
  const canvas=useRef(),stage=useRef(),viewport=useRef(),view=useRef(),input=useRef(),closeButton=useRef()
  const searchLayout=useSearchLayout(stage,!!panel&&panel!=='drawer')
  const revealFrame=useRef(),revealTimer=useRef()
  const pending=useRef(),timer=useRef(),arrive=useRef(),restore=useRef(),last=useRef(),scroll=useRef(null)
  const locations=React.useMemo(()=>indexLocations(rows),[rows])
  const owned=React.useMemo(()=>{
    const here=new Map()
    for(let r=page*3;r<page*3+3;r++)for(const item of rows[r])here.set(item.id,{item,r})
    return here
  },[rows,page])
  const count=locations.size
  const visible=drag?.plan?.rows||rows
  const pages=pageCount(rows)
  const valid=drag?.plan
  const moving=!!drag
  const prior=useRef({page,pages,geometry:state.geometry}),handle=useRef()
  const left=Math.max(0,dailyLimit-state.dailyCount),threshold=goal(pages)
  const overflow=rows[page*3+2].slice(deskSize)
  const transition=useRef(null),dragTransition=useRef(null),instantPage=useRef(null)
  const vacant=cabinetIsEmpty(rows,page)
  const allowed=React.useMemo(()=>{
    if(!drag)return []
    if(drag.intent.type==='copy'){
      if(drag.intent.page!==page||!state.records.has(drag.item.id))return []
      return (drag.item.format==='LP'?[0,1]:[2]).filter(j=>copyPlan(rows,drag.item,{page,r:page*3+j}))
    }
    if(drag.item.format!=='LP')return [2]
    return [0,1].filter(j=>used(rows[page*3+j].filter(i=>i.uid!==drag.item.uid))+footprint(drag.item)<=span+.0001)
  },[drag?.item,drag?.intent,page,rows,state.records])
  useCabinetSwipe(viewport,stage,goRelative,!!(panel||active||moving),()=>transition.current?.running)
  const current=active&&!draft?locate(rows,active.uid):null
  const a=active&&catalog.get(active.id)
  function notify(text,undo=null){
    clearTimeout(timer.current)
    setNote({text,undo})
    timer.current=setTimeout(()=>setNote(null),undo?5500:2400)
  }
  function cancelReveal(){
    cancelAnimationFrame(revealFrame.current)
    clearTimeout(revealTimer.current)
  }
  function announce(item,screen){
    cancelReveal()
    if(!screen?.fan)view.current?.highlight(item?.uid)
    peek.current?.(item?{item,...screen}:null)
  }
  function search(mode='catalog',open=false){
    if(!panel&&mode!=='drawer')searchLayout.capture()
    expand(open||mode!=='catalog')
    announce(null);setNote(current=>current?.undo?current:null);setPanel(mode);setQ('');setSlice(40);setMineOpen(null);setDrawerTarget(null)
  }
  function goRelative(direction){
    const track=transition.current,snapshot=collection.get()
    const p=track?.running?cabinetTarget(track.axis.position,snapshot.page,direction,pageCount(snapshot.rows)):snapshot.page+direction
    return go(p)
  }
  function go(p,instant=false){
    const currentPage=collection.get().page
    const valid=p>=0&&p<pageCount(collection.get().rows)&&p!==currentPage
    if(moving&&dragTransition.current?.playState==='running')return true
    if(!valid){if(instant&&p===currentPage)transition.current?.settle();return !!transition.current?.running}
    instantPage.current=instant?p:null
    fan.current?.reset()
    announce(null)
    if((drag&&drag.intent.type!=='move')||(pending.current&&pending.current.intent.type!=='move')||draft){
      dismiss()
    }else if(drag)setDrag({...drag,plan:null,row:null})
    if(collection.apply({type:'page',page:p}).error)return false
    return true
  }
  function navigateMineCabinet(direction){
    if(transition.current?.running||dragTransition.current?.playState==='running')return
    const snapshot=collection.get(),target=snapshot.page+direction
    if(target<0||target>=pageCount(snapshot.rows))return
    if(!go(target,true)||collection.get().page!==target)return
    setPanel('mine');expand(true);setMineOpen(null)
    if(minePage!==null){setMinePage(target);setSlice(40)}
  }
  function expandCabinet(){
    if(transition.current?.running||dragTransition.current?.playState==='running')return
    if(page<pages-1)return navigateMineCabinet(1)
    const result=collection.apply({type:'expand'})
    if(result.error==='write')return
    if(result.error){notify('До следующего шкафа · '+count+' / '+threshold);return}
    setPanel(null);announce(null);clickSound();notify('Новый шкаф открыт')
  }
  function commit(action){
    const result=collection.apply(action)
    const albumId=action.item?.id??action.id
    if(result.error){
      if(drag||pending.current?.lifted)dismiss()
      if(result.error!=='write')notify(result.error==='duplicate'&&action.type==='copy'?'Этот альбом уже в этом шкафу':errors[result.error])
      return
    }
    const {arrival,r,undo}=result
    arrive.current=arrival
    scroll.current=null
    setDrag(null);setActive(null);setDraft(null);setPanel(null);announce(null)
    pending.current=null
    const message={remove:collection.get().records.has(albumId)?'Экземпляр удалён':'Альбом удалён из коллекции',turn:'Разворот сохранён',format:'Формат изменён'}
    if(result.unlocked)clickSound()
    const status=result.unlocked?'Открыт новый шкаф · '+label(r)+' · '+catalog.get(albumId).title:
      result.remaining===2?'Ещё 2 альбома — и откроется новый шкаф':
      result.remaining===1?'Ещё 1 альбом — и откроется новый шкаф':null
    notify(status||message[action.type]||label(r)+' · '+catalog.get(albumId).title,()=>{
      const result=collection.apply({type:'undo',token:undo})
      if(result.error==='write')return
      if(result.error){notify(errors[result.error]);return}
      setNote(null)
    })
  }
  function edit(fields){
    if(current)collection.apply({type:'edit',item:active,...fields})
    else if(draft?.type==='copy')collection.apply({type:'edit',id:active.id,...fields})
    else if(draft?.type==='add')setActive(prev=>({...prev,...fields}))
  }
  function inspect(item,point,intent=null){
    transition.current?.settle()
    scroll.current=viewport.current.scrollLeft
    restore.current=document.activeElement
    announce(null);setPanel(null);setActive(item);setDraft(intent);setNote(null)
    view.current?.show(item,'view',point)
    view.current?.point(0,0)
  }
  function dismiss(){
    pending.current=null
    announce(null);setActive(null);setDraft(null);setPanel(null);setDrag(null);setDrawerTarget(null)
    if(active?.format==='LP')view.current?.closeVinyl()
    else if(active?.format==='CD')view.current?.closeJewel()
    else view.current?.show(null)
    if(active)restore.current?.focus?.({preventScroll:true})
  }
  function coord(x,y){
    const rect=stage.current.getBoundingClientRect()
    return {x:((x-rect.left)/rect.width-.5)*W,y:(.5-(y-rect.top)/rect.height)*H}
  }
  function target(item,x,y,intent=drag?.intent){
    const box=viewport.current.getBoundingClientRect(), p=coord(x,y)
    const screenY=H/2-p.y
    const compact=item.format!=='LP'
    const j=compact?2:screenY>base-rack.top+rack.board/2?1:0
    const row=page*3+j,floor=base-shelfY(j)
    let cursor=compact?tableSlot(p.x,screenY):p.x/planeFactor
    const inside=x>=box.left&&x<=box.right&&y>=box.top&&y<=box.bottom&&
      (compact?cursor>=0:Math.abs(p.x)<=width/2&&screenY>=floor-headroom&&screenY<=floor)
    if(inside&&!item.face){
      // Invert the same sloped projection used for each pointer target.
      const rowCells=layout(rows[row].filter(i=>i.uid!==item.uid))
      const t=clamp((floor-screenY)/sizes.LP[1],0,1)
      const near=rowCells.find(c=>c.x-c.shift*t>=cursor)??rowCells.at(-1)
      if(near)cursor+=t*near.shift
    }
    let plan=null
    if(inside){
      if(intent?.type==='copy'){
        const snapshot=collection.get()
        if(snapshot.page===intent.page&&snapshot.records.has(item.id))
          plan=copyPlan(snapshot.rows,item,{page:intent.page,r:row,x:cursor})
      }else plan=insertion(rows,item,row,cursor)
    }
    return {item,plan,row:inside?row:null,inside,x:cursor,manual:drag?.manual,intent}
  }
  function previewSlot(e){
    if(pending.current||!drag?.manual||e.pointerType==='touch')return
    const t=target(drag.item,e.clientX,e.clientY)
    if(t.plan?.at!==valid?.at||t.plan?.item.slot!==valid?.item.slot||t.row!==drag.row)
      setDrag({...t,position:drag.position})
  }
  function grab(e,item,fromCatalog=false,intent={type:'move'}){
    if(e.button!==0||!e.isPrimary||moving||active)return
    if(transition.current?.running){if(!fromCatalog)return;transition.current.settle()}
    last.current=null
    const point={item,x:e.clientX,y:e.clientY,id:e.pointerId,fromCatalog,intent}
    pending.current=point
    if(e.pointerType==='touch'&&!fromCatalog){
      point.delay=setTimeout(()=>{if(pending.current===point)lift(point,point.x,point.y)},340)
    }
  }
  function lift(p,x,y){
    p.lifted=true
    clearTimeout(p.delay);announce(null);setPanel(null);setNote(null)
    last.current={x,y}
    setDrag(target(p.item,x,y,p.intent))
    view.current?.show(p.item,'drag',coord(x,y))
  }
  function choose(item){
    dismiss()
    setNote(null)
    centerItem(item,draft||{type:'move'})
  }
  function centerItem(item,intent){
    pending.current=null
    last.current=null
    const placement=item.format==='LP'?{...item,face:false,anchor:undefined}:item
    setDrag({item:placement,manual:true,plan:null,intent,position:{x:0,y:0}})
  }
  useLayoutEffect(()=>{
    if(!drag?.manual||pending.current)return
    const v=viewport.current
    function align(first=false){
      if(pending.current)return
      const rect=stage.current.getBoundingClientRect()
      const x=rect.width<=v.clientWidth ? .5 : ((v.scrollLeft||0)+(v.clientWidth||rect.width)/2)/rect.width
      const pos={x:(x-.5)*W,y:drag.item.format==='LP'?-60:drag.item.format==='CD'?-108:-143}
      if(handle.current)Object.assign(handle.current.style,{left:x*100+'%',top:(50-pos.y*100/H)+'%'})
      if(first)view.current?.show(drag.item,'drag',pos)
      else view.current?.point(pos.x,pos.y)
    }
    align(true)
    const follow=()=>align()
    v.addEventListener('scroll',follow)
    window.addEventListener('resize',follow)
    return ()=>{
      v.removeEventListener('scroll',follow)
      window.removeEventListener('resize',follow)
    }
  },[drag?.manual,drag?.item,drag?.position,page])
  function take(e){
    if(e.button!==0||!e.isPrimary)return
    e.preventDefault()
    setNote(null)
    setDrag({...drag,position:null})
    pending.current={item:drag.item,x:e.clientX,y:e.clientY,id:e.pointerId,lifted:true,intent:drag.intent}
  }
  function placeDraft(item,intent,r,x){
    if(collection.get().page!==intent.page){dismiss();notify(errors.stale);return}
    if(intent.type==='copy')
      commit({type:'copy',id:item.id,uid:item.uid,format:item.format,face:item.face,
        page:intent.page,expectedPage:intent.page,r,x})
    else commit({type:'add',item,r,x})
  }
  function drop(t,intent){
    pending.current=null
    if(intent.type!=='move'&&collection.get().page!==intent.page){dismiss();notify(errors.stale);return}
    if(drag?.manual&&(!t.inside||!t.plan&&t.x!==undefined)){
      centerItem(t.item,intent);notify('Нет места');return
    }
    if(!t.inside){dismiss();notify('Перенос отменён');return}
    if(intent.type!=='move'){placeDraft(t.item,intent,t.row,t.x);return}
    const source=locate(rows,t.item.uid)
    commit({type:source&&source.item.format!==t.item.format?'format':'move',item:t.item,r:t.row,x:t.x})
  }
  useLayoutEffect(()=>{
    try{view.current=new RoomView(canvas.current,null,()=>setFallback(true));transition.current=new CabinetTrack(stage.current,view.current)}
    catch(error){console.warn('WebGL unavailable',error);setFallback(true)}
    return ()=>{
      cancelReveal();clearTimeout(timer.current);clearTimeout(pending.current?.delay)
      transition.current?.cancel()
      dragTransition.current?.cancel()
      view.current?.destroy();view.current=null
    }
  },[])
  useLayoutEffect(()=>{
    if(!view.current||fallback||active||panel||moving)return
    const input=installFan({stage:stage.current,view:view.current,rows:rows.slice(page*3,page*3+3),
      announce,grab,inspect,busy:()=>!!pending.current||transition.current?.running||dragTransition.current?.playState==='running'})
    fan.current=input
    return ()=>{input.dispose();fan.current=null}
  },[rows,page,fallback,!!active,!!panel,moving])
  useLayoutEffect(()=>{
    const v=viewport.current
    // Maintain the existing pan throughout the virtual strip. This also
    // avoids a horizontal jump on narrow screens that can pan inside a room.
    if(page!==prior.current.page&&canTravel())return
    const center=()=>{v.scrollLeft=(v.scrollWidth-v.clientWidth)/2}
    if(!active&&scroll.current!=null){
      v.scrollLeft=scroll.current
      scroll.current=null
    }else if(active||!rows.slice(page*3,page*3+3).some(row=>row.length))center()
    else v.scrollLeft=stage.current.clientWidth*(.5-width/2/W)-v.clientWidth*.08
    if(active||!count){
      window.addEventListener('resize',center)
      return ()=>window.removeEventListener('resize',center)
    }
  },[page,active?.uid,!!count])
  function canTravel(){
    return !!(transition.current&&view.current?.canvas.dataset.ready&&!fallback&&!moving&&!active&&instantPage.current!==page&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
  }
  useLayoutEffect(()=>{
    // An external-store update can render before the batched drag/dialog cleanup.
    // Consume the landing only once the new mesh can actually be inserted.
    if(arrive.current&&(moving||active))return
    const before=prior.current, changed=page!==before.page,track=transition.current
    const geometryChanged=state.geometry!==before.geometry
    prior.current={page,pages,geometry:state.geometry}
    if(view.current)view.current.reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
    if(changed&&canTravel()&&(!track.running||!geometryChanged)&&!arrive.current){
      if(dragTransition.current?.playState==='running')dragTransition.current.cancel()
      track.to(before.page,page,visible)
      return
    }
    if(track?.running&&canTravel()&&!geometryChanged&&!arrive.current)return
    track?.cancel()
    instantPage.current=null
    if(changed&&moving)dragTransition.current=slideHeldAlbum(stage.current,view.current,Math.sign(page-before.page))
    else if(!moving&&dragTransition.current?.playState==='running')dragTransition.current.cancel()
    view.current?.populate(visible,page,drag?.item.uid||current?.item.uid,arrive.current)
    view.current?.preloadCabinets(visible,page)
    if(arrive.current){
      const placed=locate(rows,arrive.current)
      const container=viewport.current
      if(placed&&pageOf(placed.r)===page&&stage.current.clientWidth>container.clientWidth&&(!smallRow(placed.r)||placed.at<deskSize)){
        const slot=layout(rows[placed.r])[placed.at]
        container.scrollLeft=stage.current.clientWidth*(.5+slot.x/W)-container.clientWidth/2
      }
    }
    arrive.current=null
    if(!moving&&!active)view.current?.show(null)
  // Ratings and notes change the shared record but leave every mesh untouched.
  },[state.geometry,drag?.plan,page,moving,active?.uid,fallback])
  useLayoutEffect(()=>{
    if(active)closeButton.current?.focus({preventScroll:true})
    if(albumCard.current)return attachMatteFollow(albumCard.current)
  },[!!active])
  useLayoutEffect(()=>{if(panel)input.current?.focus()},[panel])
  useLayoutEffect(()=>{
    if(panel==='drawer'&&drawerTarget){
      drawerFocus.current?.focus({preventScroll:true})
      drawerFocus.current?.scrollIntoView?.({block:'nearest'})
    }
  },[panel,drawerTarget])
  useEffect(()=>{collection.persist()},[collection])
  useEffect(()=>{
    let midnight
    function reset(){
      clearTimeout(midnight)
      collection.apply({type:'day'})
      const now=new Date(),next=new Date(now)
      next.setHours(24,0,0,0)
      midnight=setTimeout(reset,next-now+50)
    }
    reset()
    const checkDate=()=>{if(collection.get().limitDate!==localDay())reset()}
    window.addEventListener('pointerdown',checkDate,true)
    window.addEventListener('keydown',checkDate,true)
    window.addEventListener('focus',reset)
    document.addEventListener('visibilitychange',reset)
    return ()=>{
      clearTimeout(midnight)
      window.removeEventListener('pointerdown',checkDate,true)
      window.removeEventListener('keydown',checkDate,true)
      window.removeEventListener('focus',reset)
      document.removeEventListener('visibilitychange',reset)
    }
  },[collection])
  useEffect(()=>{
    function move(e){
      if(active?.format==='LP'){
        if(!view.current||view.current.reduce)return
        if(e.pointerType==='touch'||albumCard.current?.contains(e.target))return view.current?.restVinyl()
        const p=coord(e.clientX,e.clientY)
        view.current?.hoverVinyl(p.x,p.y)
        return
      }
      if(active?.format==='CD'){
        if(!view.current||view.current.reduce)return
        if(e.pointerType==='touch'||albumCard.current?.contains(e.target))return view.current.restJewel()
        const p=coord(e.clientX,e.clientY)
        view.current.hoverJewel(p.x,p.y)
        return
      }
      if(active){view.current?.point((e.clientX/innerWidth-.5)*1200,(.5-e.clientY/innerHeight)*690);return}
      const p=pending.current
      if(!p||e.pointerId!==p.id)return
      const dx=e.clientX-p.x,dy=e.clientY-p.y
      if(!p.lifted){
        if(Math.hypot(dx,dy)<6)return
        if(e.pointerType==='touch'&&!p.fromCatalog){clearTimeout(p.delay);pending.current=null;return}
        lift(p,e.clientX,e.clientY)
        return
      }
      last.current={x:e.clientX,y:e.clientY}
      const pos=coord(e.clientX,e.clientY)
      view.current?.point(pos.x,pos.y)
      const t=target(p.item,e.clientX,e.clientY,p.intent)
      if(t.plan?.item.slot!==drag?.plan?.item.slot||t.plan?.item.anchor!==drag?.plan?.item.anchor||t.plan?.at!==drag?.plan?.at||t.plan?.r!==drag?.plan?.r||t.inside!==drag?.inside||drag?.row!==t.row)
        setDrag(t)
    }
    function up(e){
      const p=pending.current
      if(!p||p.id!==e.pointerId)return
      clearTimeout(p.delay)
      pending.current=null
      if(p.lifted&&drag?.manual&&Math.hypot(e.clientX-p.x,e.clientY-p.y)<5)centerItem(p.item,p.intent)
      else if(p.lifted)drop(target(p.item,e.clientX,e.clientY,p.intent),p.intent)
      else if(Math.hypot(e.clientX-p.x,e.clientY-p.y)<7)inspect(p.item,coord(p.x,p.y),p.intent.type==='move'?null:p.intent)
    }
    function abort(){
      view.current?.restVinyl()
      view.current?.restJewel()
      const p=pending.current
      if(p){clearTimeout(p.delay);pending.current=null;if(p.lifted)dismiss()}
    }
    function keydown(e){
      if(e.defaultPrevented||e.target?.closest?.('.cabinetName'))return
      if(e.key==='Escape'){e.preventDefault();dismiss();return}
      if((active||panel)&&e.key==='Tab'){
        const scope=active?'.detail':'.catalog'
        const btns=[...document.querySelectorAll(scope+' :is(button,input,textarea,select,[tabindex="0"]):not(:disabled)')]
        if(!e.shiftKey&&document.activeElement===btns.at(-1)){e.preventDefault();btns[0].focus()}
        if(e.shiftKey&&document.activeElement===btns[0]){e.preventDefault();btns.at(-1).focus()}
      }
      if(['INPUT','TEXTAREA','SELECT'].includes(e.target?.tagName)||e.target?.isContentEditable)return
      if((e.key==='/'&&!panel)||((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k')){
        e.preventDefault();dismiss();if(!panel)search();return
      }
      if(!active&&!panel&&e.target.tagName!=='SELECT'){
        if(e.key==='PageDown')goRelative(1)
        if(e.key==='PageUp')goRelative(-1)
      }
    }
    const handlers={pointermove:move,pointerup:up,pointercancel:abort,blur:abort,keydown}
    for(const [k,fn] of Object.entries(handlers))window.addEventListener(k,fn)
    return ()=>{for(const [k,fn] of Object.entries(handlers))window.removeEventListener(k,fn)}
  })
  useEffect(()=>{
    if(!moving||drag.manual&&drag.position)return
    let nextTime=0
    const handle=setInterval(()=>{
      const p=last.current, v=viewport.current
      if(!p||!pending.current?.lifted)return
      const box=v.getBoundingClientRect()
      const direction=p.x<box.left+32?-1:p.x>box.right-32?1:0
      const before=v.scrollLeft
      if(direction)v.scrollLeft+=direction*16
      if(direction&&before===v.scrollLeft){
        if(!nextTime)nextTime=Date.now()+680
        if(Date.now()>nextTime){go(page+direction);nextTime=0;if(!pending.current)return}
      }else nextTime=0
      if(direction||drag.plan?.r!==undefined&&pageOf(drag.plan.r)!==page){
        const pos=coord(p.x,p.y)
        view.current?.point(pos.x,pos.y)
        setDrag(target(drag.item,p.x,p.y))
      }
    },45)
    return ()=>clearInterval(handle)
  },[moving,page,drag?.item,!!drag?.position])
  function shelf(j){
    const r=page*3+j, row=visible[r]||[],compact=smallRow(r)
    const cells=layout(row)
    const manual=drag?.manual
    const ghost=valid?.r===r&&cells[valid.at]
    const ghostBox=ghost&&hit(ghost,j,cells)
    const dense=!fallback&&!compact&&cells.length>64&&cells.every(c=>!c.item.face)
    const start=100*(base-shelfY(j)-headroom)/H
    return el('section',{key:r,className:'shelf','aria-label':label(r)},
      dense&&!moving&&el(Spines,{cells,j,announce,inspect,grab}),
      ...(dense||moving?[]:cells.map(s=>{
        const item=s.item
        const targetBox=hit(s,j,cells),style=percent(targetBox)
        if(!item.face){
          const skew='skewX('+Math.asin(s.shift/s.h)+'rad)'
          style.transform=skew
          if(!fallback){
            // Keep the hit strip in subpixel transform space. Independent
            // rounding of 1–2 px layout boxes makes adjacent records overlap.
            style.left=0
            style.width='100%'
            style.transformOrigin='0 50%'
            style.transform='translateX('+targetBox.left+'%) '+skew+' scaleX('+(targetBox.width/100)+')'
          }
        }
        if(fallback&&item.face)style.backgroundImage='url("'+cover(catalog.get(item.id))+'")'
        if(fallback&&!item.face){style.width='max(4px, .18%)';style.backgroundColor=catalog.get(item.id).edge[5]}
        const normal=()=>!fan.current?.owns()&&(fallback||item.face||![cells[s.index-1],cells[s.index+1]].some(c=>c&&!c.item.face&&Math.abs(c.x-s.x)<16))
        return el('button',{key:item.uid,className:'hit',style,'data-face':item.face?item.uid:undefined,'aria-label':title(item)+' · '+fmt(item.format),
          onContextMenu:e=>e.preventDefault(),
          onPointerDown:e=>grab(e,item),
          onKeyDown:e=>{
            if(!['ArrowLeft','ArrowRight'].includes(e.key))return
            e.preventDefault()
            const neighbour=e.key==='ArrowLeft'?e.currentTarget.previousElementSibling:e.currentTarget.nextElementSibling
            if(neighbour?.classList.contains('hit'))neighbour.focus()
          },
          onPointerEnter:e=>{if(normal()&&!moving&&!panel&&!active&&e.pointerType!=='touch'){const b=e.currentTarget.getBoundingClientRect();announce(item,{x:b.left+b.width/2,y:b.top+b.height/2})}},
          onPointerLeave:()=>{if(normal())announce(null)},
          onFocus:e=>{if(!moving&&e.target.matches(':focus-visible')){
            const b=e.target.getBoundingClientRect()
            announce(item,{x:b.x+b.width/2,y:b.y+20})
          }},onBlur:()=>announce(null),
          onClick:e=>{if(e.detail===0&&!moving)inspect(item)}})
      })),
      ghost&&el('i',{className:'insert',style:ghost.small?{inset:0,clipPath:tablePolygon(ghost.item.slot)}:
        ghost.item.face?percent(ghostBox):{
          top:ghostBox.top+'%',height:ghostBox.height+'%',
          left:(50+100*(ghost.x-ghost.shift/2)*frontZ/(frontZ+ghost.inset)/W)+'%',
          transform:'translateX(-50%) skewX('+Math.asin(ghost.shift/ghost.h)+'rad)'
        }},!ghost.item.face&&el('i',{className:'ghost-slot'})),
      moving&&allowed.includes(j)&&el('button',{className:'zone'+(drag.row===r?' over':'')+(manual?' manual':''),
        'aria-label':compact?'Положить на стол':'Поставить на полку '+(j+1),
        style:compact?{inset:0,width:'100%',height:'100%',clipPath:tablePolygon()}: {left:(50-width*50/W)+'%',width:width/W*100+'%',top:start+'%',height:headroom/H*100+'%'},
        onPointerMove:previewSlot,onPointerLeave:()=>{
          if(!pending.current&&manual&&valid?.r===r)setDrag({...drag,plan:null,row:null})
        },
        onClick:e=>drop(e.detail===0?{inside:true,item:drag.item,row:r}:target(drag.item,e.clientX,e.clientY),drag.intent)},
        compact?null:el('span',null,label(r))))
  }
  // While editing a note the inspector hides the shelf controls. Keep them
  // mounted for focus restoration without laying out every spine per keystroke.
  const shelfControls=React.useMemo(()=>[shelf(0),shelf(1),shelf(2)],
    [active?null:visible,page,drag,panel,fallback,active?.uid])
  const mine=React.useMemo(()=>panel==='mine'?mineResults(locations,state.records,{page:minePage,sort:mineSort,query:q}):[],
    [panel,locations,state.records,minePage,mineSort,q])
  const hits=!panel||panel==='mine'?[]:panel==='drawer'?overflow.map(item=>({item,r:page*3+2,a:catalog.get(item.id)})):
    albums.map(a=>({a,...owned.get(a.id)}))
  const results=panel==='mine'?mine:hits.filter(v=>matches(v.a,q))
  function searchDraft(a){
    return {type:state.records.has(a.id)?'copy':'add',page}
  }
  function inspectResult({a,item,entries}){
    if(panel==='mine'){selectMine(a.id,entries);return}
    if(panel==='drawer')return inspect(item)
    if(item)return selectLocation(item.uid)
    inspect(fresh(a,format||a.format),undefined,searchDraft(a))
  }
  function selectLocation(uid){
    const found=locate(collection.get().rows,uid)
    if(!found){notify(errors.stale);return}
    const target=pageOf(found.r)
    if(target!==collection.get().page&&!go(target,true))return
    const snapshot=collection.get(),actual=locate(snapshot.rows,uid)
    if(!actual||pageOf(actual.r)!==snapshot.page){notify(errors.stale);return}
    inspect(actual.item)
  }
  function selectMine(id,entries){
    if(entries.length===1)selectLocation(entries[0].item.uid)
    else if(entries.length>1)setMineOpen(current=>current===id?null:id)
  }
  function locationLabel({item,r},queued=false){
    return cabinetLabel(cabinetNames,pageOf(r))+' · '+fmt(item.format)+' · '+(queued?'Ящик':label(r))
  }
  function mineResult({a,entries}){
    const multiple=entries.length>1,open=multiple&&mineOpen===a.id
    const select=()=>selectMine(a.id,entries)
    const info=entry=>locationLabel(entry,smallRow(entry.r)&&entry.item.slot===undefined)
    return el('div',{key:a.id,className:'mineResult'},
      el('div',{className:'result'},
        el('button',{className:'preview',onClick:select,'aria-label':'Найти '+a.title},el('img',{src:cover(a),alt:'',loading:'lazy'})),
        el('button',{className:'text',onClick:select,'aria-expanded':multiple?open:undefined},
          el('strong',null,a.title),el('small',{title:multiple?undefined:info(entries[0])},a.artist+' · '+a.year+' · '+(multiple?entries.length+' экз.':info(entries[0])))),
        el('button',{className:'round',onClick:select,'aria-expanded':multiple?open:undefined,
          'aria-label':multiple?'Расположения · '+a.title:'Показать '+a.title},icon(multiple?'down':'right',18))),
      open&&el('div',{className:'mineLocations'},...entries.map(entry=>el('button',{
        key:entry.item.uid,className:'mineLocation',onClick:()=>selectLocation(entry.item.uid),
        'aria-label':info(entry),title:info(entry)},el('span',null,info(entry)),icon('right',16)))))
  }
  function result(hit){
    if(panel==='mine')return mineResult(hit)
    const {a,item,r}=hit
    const medium=item?.format||format||a.format
    const copy=!item&&searchDraft(a).type==='copy'
    const open=()=>inspectResult(hit)
    // Only placed items can start a move. Their pointerup already handles a short click.
    const preview=item?{onPointerDown:e=>grab(e,item,true),onClick:e=>{if(!e.detail)open()}}:{onClick:open}
    return el('div',{className:'result'+(panel==='drawer'&&drawerTarget===item?.uid?' drawerTarget':''),key:item?.uid||a.id},
      el('button',{className:'preview',...preview,'aria-label':'Открыть '+a.title},
        el('img',{src:cover(a),draggable:false,alt:'',loading:'lazy'})),
      el('button',{className:'text',ref:panel==='drawer'&&drawerTarget===item?.uid?drawerFocus:undefined,onClick:open},el('strong',null,a.title),el('small',null,a.artist+' · '+a.year+' · '+fmt(medium)+(item?' · '+label(r):copy?' · В библиотеке':''))),
      el('button',{className:'round',onClick:open,'aria-haspopup':'dialog',
        'aria-label':item?'Уже в коллекции · показать '+a.title:'Добавить '+a.title,
        title:panel==='drawer'?'Показать в коллекции':item?'Открыть карточку':copy?'Выбрать носитель для этого шкафа':'Выбрать носитель и место'},icon(item?'right':'plus',18)))
  }
  function reveal(item,r){
    cancelReveal()
    revealFrame.current=requestAnimationFrame(()=>{
      const snapshot=collection.get(),found=locate(snapshot.rows,item.uid)
      if(!found||pageOf(found.r)!==snapshot.page)return
      r=found.r
      const v=viewport.current, cell=layout(snapshot.rows[r]).find(s=>s.item.uid===item.uid)
      if(!cell){
        search('drawer');setQ(catalog.get(item.id).title);setDrawerTarget(item.uid)
        revealTimer.current=setTimeout(()=>setDrawerTarget(null),1600)
        return
      }
      v.scrollLeft=stage.current.clientWidth*(.5+cell.x/W)-v.clientWidth/2
      view.current?.highlight(item.uid)
      revealTimer.current=setTimeout(()=>{if(view.current?.hot===item.uid)view.current.highlight(null)},1600)
      notify(title(item)+' · '+label(r))
    })
  }
  function list(){
    const full=expanded||!!q,drawer=panel==='drawer'
    return el('div',{className:'curtain',onPointerDown:e=>{if(e.target===e.currentTarget)dismiss()}},
      el('aside',{ref:drawer?null:searchLayout.dialog,className:'catalog'+(full?' open':'')+(drawer?'':' albumSearch'),role:'dialog','aria-label':'Поиск по альбомам'},
        el('div',{className:'search glass',ref:panel==='drawer'?null:searchGlass},drawer&&el('span',{className:'brand'},'Ящик'),icon('search',19),el('input',{ref:input,placeholder:'Альбом или исполнитель',value:q,onKeyDown:e=>{if(e.key==='ArrowDown'||e.key==='Enter'){e.preventDefault();expand(true);if(full&&results.length&&e.key==='Enter'){inspectResult(results[0])}}},onChange:e=>{setQ(e.target.value);setSlice(40);setMineOpen(null)},'aria-label':'Поиск',autoComplete:'off'}),
          el('button',{className:'end',type:'button',onClick:()=>full?dismiss():expand(true),'aria-label':full?'Закрыть поиск':'Показать каталог'},icon(full?'close':'down',17)),
          el(SearchQuota,{left,concise:!drawer})),
        full&&el('div',{className:'matches glass',ref:panel==='drawer'?null:resultsGlass},
        panel!=='drawer'&&el('div',{className:'bar'+(panel==='mine'?' mineBar':'')},
          el('div',{className:'tabs',style:{'--part':panel==='mine'?1:0}},...['catalog','mine'].map((tab,i)=>el('button',{key:tab,className:panel===tab?'selected':'',onClick:()=>search(tab,true)},i?'Мои · '+count:'Каталог'))),
          panel==='catalog'&&el('div',{className:'formatLabel'},el('span',null,'Формат'),
            el(SearchFilter,{label:'Формат при добавлении',value:format,icon,onChange:setFormat,
              options:['',...formats].map(f=>[f,fmt(f)||'Авто'])})),
          panel==='mine'&&el('div',{className:'mineFilters'},
            el(SearchFilter,{label:'Фильтр по шкафу',value:minePage===null?'':String(minePage),icon,
              options:[['','Все шкафы'],...Array.from({length:pages},(_,p)=>[String(p),cabinetLabel(cabinetNames,p)])],
              onChange:value=>{setMinePage(value===''?null:Number(value));setSlice(40);setMineOpen(null)}}),
            el(SearchFilter,{label:'Сортировка альбомов',value:mineSort,options:mineSorts,icon,
              onChange:value=>{setMineSort(value);setSlice(40)}}))),

        el('div',{className:'results'},...results.slice(0,slice).map(result),
          !results.length&&el('p',null,panel==='mine'&&!count?'Коллекция пока пуста':panel==='mine'&&minePage!==null&&!q?'В этом шкафу пока нет альбомов':'Ничего не найдено'),
          results.length>slice&&el('button',{className:'secondary',onClick:()=>setSlice(slice+40)},'Показать ещё')),
        panel==='mine'&&el(CabinetExpansion,{count,threshold,pages,page,open:expandCabinet,previous:()=>navigateMineCabinet(-1),icon}))))
  }
  function detail(){
    return el('div',{className:'detail',onPointerLeave:()=>active.format==='CD'?view.current?.restJewel():view.current?.restVinyl(),role:'dialog','aria-modal':true,'aria-label':a.title,onClick:e=>{if(e.target===e.currentTarget)dismiss()}},
      fallback&&el('img',{className:'backup',src:cover(a),alt:a.title}),
      el('article',{className:'glass',ref:albumCard},
        el('div',{className:'albumScroll'},
        el('button',{className:'close round',onClick:dismiss,ref:closeButton,'aria-label':'Закрыть'},icon('close')),
        el('h1',null,a.title),el('p',null,a.artist),
        el('div',{className:'metadata'},a.year+'  ·  '+a.genre),
        el('div',{className:'versions',style:{'--part':formats.indexOf(active.format)}},...formats.map(f=>el('button',{key:f,'aria-pressed':f===active.format,onClick:()=>{
          if(active.format===f)return
          const updated=fresh(a,f,current?.item||active)
          setActive(updated)
          view.current?.show(updated,'view')
        }},fmt(f)))),
        active.format==='LP'&&el('div',{className:'orientation',style:{'--part':+active.face}},...[false,true].map(face=>el('button',{key:String(face),'aria-pressed':face===active.face,onClick:()=>setActive({...active,face})},face?'Обложкой':'Корешком'))),
        el(Personal,{key:active.uid,item:current||draft?.type==='copy'?state.records.get(active.id)||active:active,edit}),
        !current?el('button',{className:'primary',onClick:()=>{if(draft)placeDraft(active,draft)}},icon('plus'),draft?.type==='copy'?'Разместить в этом шкафу':'Добавить в коллекцию'):
          current.item.format!==active.format?el('button',{className:'primary',onClick:()=>commit({type:'format',item:active})},'Сохранить формат'):
          active.face!==current.item.face?el('button',{className:'primary',onClick:()=>commit({type:'turn',item:active})},active.face?'Развернуть обложкой':'Поставить корешком'):
          el('button',{className:'primary',onClick:dismiss},'Вернуть на место'),
        el('div',{className:'actions'},
          el('button',{className:'secondary',onClick:()=>choose(active)},icon('move',17),current?'Переместить':'Выбрать место'),
          current&&el(Remove,{key:active.uid+':'+locations.get(active.id).length,last:locations.get(active.id).length===1,
            confirm:()=>commit({type:'remove',item:active,expectedLast:locations.get(active.id).length===1})})))))
  }
  return el('div',{className:'room'+(fallback?' fallback':'')+(moving?' moving':'')+(active?' inspecting':'')+(panel?' searching':'')},
    el('svg',{className:'optics',width:0,height:0,'aria-hidden':true},
      el('defs',{id:'clear-lenses'}),
      el('filter',{id:'refract',x:'0%',y:'0%',width:'100%',height:'100%',colorInterpolationFilters:'sRGB'},
        el('feTurbulence',{type:'fractalNoise',baseFrequency:'.008 .021',numOctaves:1,seed:5,result:'flow'}),
        el('feDisplacementMap',{in:'SourceGraphic',in2:'flow',scale:9,xChannelSelector:'R',yChannelSelector:'G'}))),
    moving&&drag.manual&&el('div',{className:'cancelArea',onPointerDown:dismiss}),
    !panel&&!active&&el('header',null,el('span',{className:'wordmark'},'Runout'),
      moving?el('div',{className:'tools glass'},el('button',{className:'add',onClick:dismiss,title:'Отмена','aria-label':'Отмена'},icon('close',20))):
        el(SearchTrigger,{glassRef:triggerGlass,open:()=>search(),icon,empty:vacant})),
    !panel&&!active&&el(CabinetControls,{page,pages,goRelative,icon,names:cabinetNames,renamable:!moving,rename:(target,name)=>{
      if(collection.get().page!==target)return false
      return !collection.apply({type:'rename',page:target,name}).error
    }}),
    !panel&&!active&&drag?.manual&&el('div',{className:'placementFormats glass'},
      el('div',{className:'versions',style:{'--part':formats.indexOf(drag.item.format)}},...formats.map(f=>
        el('button',{key:f,'aria-pressed':f===drag.item.format,onClick:()=>centerItem(f===drag.item.format?drag.item:fresh(catalog.get(drag.item.id),f,drag.item),drag.intent)},fmt(f))))),
    panel&&list(),
    el('main',{ref:viewport,className:(page?'prev ':'')+(page+1<pages?'next':''),
      onPointerDown:e=>{if(drag?.manual&&(e.target===e.currentTarget||e.target===stage.current||e.target===canvas.current))dismiss()}},
      el('div',{className:'stage',ref:stage},el('canvas',{ref:canvas}),...shelfControls,
        !moving&&!panel&&!active&&overflow.length>0&&el('button',{className:'drawer glass',onClick:()=>search('drawer')},'Ящик · '+overflow.length),
        drag?.manual&&el('button',{className:'handle',ref:handle,'aria-label':'Перетащить носитель',onPointerDown:take,
          style:fallback?(drag.item.format==='LP'?{width:'6px',backgroundColor:catalog.get(drag.item.id).edge[5]}:
            {backgroundImage:'url("'+cover(catalog.get(drag.item.id))+'")'}):undefined}))),
    !moving&&!active&&!panel&&el(Peek,{ref:peek}),
    moving&&el('div',{className:'notice movingNote'},drag.manual?note?.text||(!allowed.length?'Нет места':drag.item.format==='LP'?'Перетащи на полку':'Перетащи на стол'):drag.inside&&!valid?'Нет места':valid?label(valid.r):'Перенеси '+destination(drag.item)),
    note&&!moving&&el('div',{className:'notice',style:active||panel?{zIndex:21,bottom:'3%'}:undefined,role:'status'},note.text,note.undo&&el('button',{onClick:note.undo},'Отменить')),
    (problem||fallback)&&el('div',{className:'warning',role:'alert'},problem?warnings[problem]+(state.blocked?' Изменения только до перезагрузки.':''):'WebGL недоступен. Упрощённый вид.'),
    active&&detail())
}
