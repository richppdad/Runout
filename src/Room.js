import React from 'react'
import {albums} from './albums.js'
import {createCollection,dailyLimit,noteLimit,words,catalog,clamp,cover,formats,fresh,insertion,layout,load,locate,matches,pageCount,save,span,used,pageOf,smallRow} from './collection.js'
import {RoomView,W,H,base,hit,planeFactor} from './Scene.js'

const el=React.createElement
const {useState,useRef,useLayoutEffect,useEffect}=React
const icons={
  shelf:'M3 6h18M3 12h10M3 18h10M18 13v8M14 17h8',
  down:'M5 9l7 7 7-7',
  search:'M17 17l5 5 M19 10.8a8.2 8.2 0 1 1-16.4 0 8.2 8.2 0 1 1 16.4 0Z',
  plus:'M12 4v16M4 12h16',close:'M5 5l14 14M5 19 19 5',left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',
  list:'M4 4v16M8 4v16M12 4v16M16 4l5 15',trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  move:'M12 2v20M2 12h20M8 6l4-4 4 4M6 8l-4 4 4 4M8 18l4 4 4-4M18 8l4 4-4 4'
}
function icon(name,size=20){
  return el('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.5,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},el('path',{d:icons[name]}))
}
const num=n=>String(n).padStart(2,'0')
const label=r=>smallRow(r)?'CD и кассеты':'Полка '+num(pageOf(r)*2+r%3+1)
const destination=i=>i.format==='LP'?'на полку':'в секцию'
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
  quota:'В хранилище нет свободного места.',
  write:'Не удалось записать изменения.'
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
      rating&&el('button',{className:'reset','aria-label':'Сбросить оценку',onClick:()=>rate(null)},icon('close',15))),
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
      el('small',{id:'word-limit',role:'status'},excess?'Не больше '+noteLimit+' слов':words(note)+' из '+noteLimit+' слов')))
}

// Keep pointer feedback out of the shelf and catalog render path.
const Peek=React.forwardRef(function Peek(_,ref){
  const [tip,setTip]=useState(null)
  React.useImperativeHandle(ref,()=>setTip,[])
  return tip&&el('div',{className:'tip',style:{left:clamp(tip.x+(tip.x>innerWidth*.64?-99:99),83,innerWidth-83),top:clamp(tip.y-64,22,innerHeight-174)}},
      el('img',{src:cover(catalog.get(tip.item.id)),alt:''}),el('strong',null,catalog.get(tip.item.id).title),el('span',null,catalog.get(tip.item.id).artist))
})

export function Room({storage}){
  const [collection]=useState(()=>createCollection(load(storage)))
  const state=React.useSyncExternalStore(collection.subscribe,collection.get)
  const {rows,page}=state
  const [warning,setWarning]=useState(state.blocked)
  const [fallback,setFallback]=useState(false)
  const [panel,setPanel]=useState(null),[expanded,expand]=useState(false)
  const [q,setQ]=useState(''),[format,setFormat]=useState('')
  const [active,setActive]=useState(null),[drag,setDrag]=useState(null)
  const peek=useRef(),[note,setNote]=useState(null)
  const [slice,setSlice]=useState(40)
  const canvas=useRef(),stage=useRef(),viewport=useRef(),view=useRef(),input=useRef(),closeButton=useRef()
  const revealFrame=useRef(),revealTimer=useRef()
  const pending=useRef(),timer=useRef(),arrive=useRef(),restore=useRef(),last=useRef(),scroll=useRef(null)
  const owned=React.useMemo(()=>new Map(rows.flatMap((row,r)=>row.map(item=>[item.id,{item,r}]))),[rows])
  const count=owned.size
  const visible=drag?.plan?.rows||rows
  const pages=pageCount(rows)
  const valid=drag?.plan
  const moving=!!drag
  const current=active&&locate(rows,active.uid)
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
    view.current?.highlight(item?.uid)
    peek.current?.(item?{item,...screen}:null)
  }
  function search(mode='catalog',open=false){
    expand(open||mode==='mine')
    announce(null);setNote(null);setPanel(mode);setQ('');setSlice(40)
  }
  function go(p){
    announce(null)
    collection.apply({type:'page',page:p})
  }
  function commit(action){
    const result=collection.apply(action)
    if(result.error){
      if(drag||pending.current?.lifted)dismiss()
      notify(errors[result.error])
      return
    }
    const {arrival,r,undo}=result
    arrive.current=arrival
    scroll.current=null
    setDrag(null);setActive(null);setPanel(null);announce(null)
    pending.current=null
    const message={remove:'Убрано из коллекции',turn:'Разворот сохранён',format:'Формат изменён'}
    notify(message[action.type]||label(r)+' · '+catalog.get(action.item.id).title,()=>{
      collection.apply({type:'undo',token:undo})
      setNote(null)
    })
  }
  function edit(fields){
    if(current)collection.apply({type:'edit',item:active,...fields})
    else setActive(prev=>({...prev,...fields}))
  }
  function inspect(item,point){
    scroll.current=viewport.current.scrollLeft
    restore.current=document.activeElement
    announce(null);setPanel(null);setActive(item);setNote(null)
    view.current?.show(item,'view',point)
    view.current?.point(0,0)
  }
  function dismiss(){
    pending.current=null
    announce(null);setActive(null);setPanel(null);setDrag(null)
    view.current?.show(null)
    if(active)restore.current?.focus?.({preventScroll:true})
  }
  function coord(x,y){
    const rect=stage.current.getBoundingClientRect()
    return {x:((x-rect.left)/rect.width-.5)*W,y:(.5-(y-rect.top)/rect.height)*H}
  }
  function target(item,x,y){
    const box=viewport.current.getBoundingClientRect(), p=coord(x,y)
    const screenY=H/2-p.y
    const row=page*3+(screenY>=base+441?2:screenY>=base+14?1:0)
    const compact=smallRow(row)
    const inside=x>=box.left&&x<=box.right&&y>=box.top&&y<=box.bottom&&
      Math.abs(p.x)<985&&screenY>base-395&&screenY<base+599&&compact===(item.format!=='LP')
    const floor=base+(compact?588:(row%3)*405)
    const point={x:p.x/planeFactor}
    if(!item.face){
      // Invert the same sloped projection used for each pointer target.
      const rowCells=layout(rows[row].filter(i=>i.uid!==item.uid))
      const t=clamp((floor-screenY)/315,0,1)
      const near=rowCells.find(c=>c.x-c.shift*t>=point.x)??rowCells.at(-1)
      if(near)point.x+=t*near.shift
    }
    const plan=inside?insertion(rows,item,row,point.x):null
    return {item,plan,row,inside,x:point.x}
  }
  function grab(e,item,fromCatalog=false){
    if(e.button!==0||!e.isPrimary||moving||active)return
    last.current=null
    const point={item,x:e.clientX,y:e.clientY,id:e.pointerId,fromCatalog,adding:!owned.has(item.id)}
    pending.current=point
    if(e.pointerType==='touch'&&!fromCatalog){
      point.delay=setTimeout(()=>{if(pending.current===point)lift(point,point.x,point.y)},340)
    }
  }
  function lift(p,x,y){
    p.lifted=true
    clearTimeout(p.delay);announce(null);setPanel(null);setNote(null)
    last.current={x,y}
    setDrag(target(p.item,x,y))
    view.current?.show(p.item,'drag',coord(x,y))
  }
  function choose(item){
    dismiss()
    setNote(null)
    setDrag({item,manual:true,plan:null,adding:!current})
  }
  function drop(t,adding){
    pending.current=null
    if(!t.inside){dismiss();notify('Перенос отменён');return}
    commit({type:adding?'add':'move',item:t.item,r:t.row,x:t.x})
  }
  useLayoutEffect(()=>{
    try{view.current=new RoomView(canvas.current)}
    catch(error){console.warn('WebGL unavailable',error);setFallback(true)}
    return ()=>{
      cancelReveal();clearTimeout(timer.current);clearTimeout(pending.current?.delay)
      view.current?.destroy();view.current=null
    }
  },[])
  useLayoutEffect(()=>{
    const v=viewport.current
    const center=()=>{v.scrollLeft=(v.scrollWidth-v.clientWidth)/2}
    if(!active&&scroll.current!=null){
      v.scrollLeft=scroll.current
      scroll.current=null
    }else if(active||!rows.slice(page*3,page*3+3).some(row=>row.length))center()
    else v.scrollLeft=0
    if(active||!count){
      window.addEventListener('resize',center)
      return ()=>window.removeEventListener('resize',center)
    }
  },[page,active?.uid,!!count])
  useLayoutEffect(()=>{
    // An external-store update can render before the batched drag/dialog cleanup.
    // Consume the landing only once the new mesh can actually be inserted.
    if(arrive.current&&(moving||active))return
    if(view.current)view.current.reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
    if(view.current)view.current.stowing=!!drag&&drag.item.format!=='LP'
    view.current?.populate(visible,page,drag?.item.uid||current?.item.uid,arrive.current)
    if(arrive.current){
      const placed=locate(rows,arrive.current)
      const container=viewport.current
      if(placed&&stage.current.clientWidth>container.clientWidth){
        const slot=layout(rows[placed.r])[placed.at]
        container.scrollLeft=stage.current.clientWidth*(.5+slot.x/W)-container.clientWidth/2
      }
    }
    arrive.current=null
    if(!moving&&!active)view.current?.show(null)
  // Ratings and notes change the saved rows but leave every mesh untouched.
  },[state.geometry,drag?.plan,page,moving,active?.uid])
  useLayoutEffect(()=>{
    if(panel)input.current?.focus()
    if(active)closeButton.current?.focus({preventScroll:true})
  },[panel,active?.uid])
  useEffect(()=>{
    if(state.blocked||state!==collection.get())return
    try{save(storage,state);setWarning(null)}
    catch(e){setWarning(e.name==='QuotaExceededError'?'quota':'write')}
  },[state,collection,storage])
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
    window.addEventListener('focus',reset)
    document.addEventListener('visibilitychange',reset)
    return ()=>{
      clearTimeout(midnight)
      window.removeEventListener('focus',reset)
      document.removeEventListener('visibilitychange',reset)
    }
  },[collection])
  useEffect(()=>{
    function move(e){
      if(active){view.current?.point((e.clientX/innerWidth-.5)*1200,(.5-e.clientY/innerHeight)*690);return}
      const p=pending.current
      if(!p||e.pointerId!==p.id)return
      const dx=e.clientX-p.x,dy=e.clientY-p.y
      if(!p.lifted){
        if(Math.hypot(dx,dy)<6)return
        if(e.pointerType==='touch'&&!p.fromCatalog){clearTimeout(p.delay);pending.current=null;return}
        lift(p,e.clientX,e.clientY)
      }
      last.current={x:e.clientX,y:e.clientY}
      const pos=coord(e.clientX,e.clientY)
      view.current?.point(pos.x,pos.y)
      const t=target(p.item,e.clientX,e.clientY)
      if(t.plan?.item.anchor!==drag?.plan?.item.anchor||t.plan?.at!==drag?.plan?.at||t.plan?.r!==drag?.plan?.r||t.inside!==drag?.inside||drag?.row!==t.row)
        setDrag(t)
    }
    function up(e){
      const p=pending.current
      if(!p||p.id!==e.pointerId)return
      clearTimeout(p.delay)
      pending.current=null
      if(p.lifted)drop(target(p.item,e.clientX,e.clientY),p.adding)
      else if(Math.hypot(e.clientX-p.x,e.clientY-p.y)<7)inspect(p.item,coord(p.x,p.y))
    }
    function abort(){
      const p=pending.current
      if(p){clearTimeout(p.delay);pending.current=null;if(p.lifted)dismiss()}
    }
    function keydown(e){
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
        if(e.key==='PageDown')go(page+1)
        if(e.key==='PageUp')go(page-1)
      }
    }
    const handlers={pointermove:move,pointerup:up,pointercancel:abort,blur:abort,keydown}
    for(const [k,fn] of Object.entries(handlers))window.addEventListener(k,fn)
    return ()=>{for(const [k,fn] of Object.entries(handlers))window.removeEventListener(k,fn)}
  })
  useEffect(()=>{
    if(!moving||drag.manual)return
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
        if(Date.now()>nextTime){go(page+direction);nextTime=0}
      }else nextTime=0
      if(direction||drag.plan?.r!==undefined&&pageOf(drag.plan.r)!==page){
        const pos=coord(p.x,p.y)
        view.current?.point(pos.x,pos.y)
        setDrag(target(drag.item,p.x,p.y))
      }
    },45)
    return ()=>clearInterval(handle)
  },[moving,page])
  function shelf(j){
    const r=page*3+j, row=visible[r]||[],compact=smallRow(r)
    const cells=layout(row)
    const manual=drag?.manual
    const start=100*(compact?base+433:base+405*j-377)/H
    return el('section',{key:r,className:'shelf','aria-label':label(r)},
      !count&&j===0&&!moving&&el('button',{className:'ghost',onClick:()=>search(),'aria-label':'Добавь первый альбом'},
        el('span',{className:'ghostLP'}),el('span',{className:'paper'},el('b',null,icon('plus',24)),el('strong',null,'Добавь первый альбом'))),
      ...(cells.map((s,index)=>{
        const item=s.item,placeholder=item.uid===drag?.item.uid
        const targetBox=hit(s,j,cells),style=percent(targetBox)
        if(!item.face){
          const skew='skewX('+Math.asin(s.shift/s.h)+'rad)'
          style.transform=skew
          if(!placeholder&&!fallback){
            // Keep the hit strip in subpixel transform space. Independent
            // rounding of 1–2 px layout boxes makes adjacent records overlap.
            style.left=0
            style.width='100%'
            style.transformOrigin='0 50%'
            style.transform='translateX('+targetBox.left+'%) '+skew+' scaleX('+(targetBox.width/100)+')'
          }
        }
        if(placeholder&&!item.face){
          style.left=(50+100*(s.x-s.shift/2-2)*planeFactor/W)+'%'
          style.width='max(3px,.2%)'
        }
        if(fallback&&item.face)style.backgroundImage='url("'+cover(catalog.get(item.id))+'")'
        if(fallback&&!item.face){style.width='max(4px, .18%)';style.backgroundColor=catalog.get(item.id).edge[5]}
        if(placeholder)return el('i',{key:'insert',className:'insert',style})
        return el('button',{key:item.uid,className:'hit',style,'aria-label':title(item)+' · '+fmt(item.format),
          onContextMenu:e=>e.preventDefault(),
          onPointerDown:e=>grab(e,item),
          onKeyDown:e=>{
            if(!['ArrowLeft','ArrowRight'].includes(e.key))return
            e.preventDefault()
            const neighbour=e.key==='ArrowLeft'?e.currentTarget.previousElementSibling:e.currentTarget.nextElementSibling
            if(neighbour?.classList.contains('hit'))neighbour.focus()
          },
          onPointerEnter:e=>{if(!moving&&!panel&&!active&&e.pointerType!=='touch'){const b=e.currentTarget.getBoundingClientRect();announce(item,{x:b.left+b.width/2,y:b.top+b.height/2})}},
          onPointerLeave:()=>announce(null),
          onFocus:e=>{if(!moving&&e.target.matches(':focus-visible')){
            const b=e.target.getBoundingClientRect()
            announce(item,{x:b.x+b.width/2,y:b.y+20})
          }},onBlur:()=>announce(null),
          onClick:e=>{if(e.detail===0&&!moving)inspect(item)}})
      })),
      moving&&compact===(drag.item.format!=='LP')&&el('button',{className:'zone'+(drag.row===r?' over':'')+(manual?' manual':''),
        style:{top:start+'%',height:(compact?100-start:377/H*100)+'%'},
        onClick:e=>drop(e.detail===0?{inside:true,item:drag.item,row:r}:target(drag.item,e.clientX,e.clientY),drag.adding)},
        el('span',null,compact?'CD и кассеты':label(r)+' · '+Math.max(0,Math.floor(span-used(row)))+' мм свободно')))
  }
  // While editing a note the inspector hides the shelf controls. Keep them
  // mounted for focus restoration without laying out every spine per keystroke.
  const shelfControls=React.useMemo(()=>[shelf(0),shelf(1),shelf(2)],
    [active?null:visible,page,drag,panel,fallback,active?.uid])
  const hits=!panel?[]:panel==='mine'?[...owned.values()].map(v=>({...v,a:catalog.get(v.item.id)})):albums.map(a=>({a,...owned.get(a.id)}))
  const results=panel?hits.filter(v=>matches(v.a,q)):[]
  function result({a,item,r}){
    const id=item||fresh(a,format||a.format)
    return el('div',{className:'result',key:item?.uid||a.id},
      el('button',{className:'preview',onPointerDown:e=>grab(e,id,true),onClick:e=>{if(!e.detail)inspect(id)},'aria-label':'Открыть '+a.title},
        el('img',{src:cover(a),draggable:false,alt:'',loading:'lazy'})),
      el('button',{className:'text',onClick:()=>inspect(id)},el('strong',null,a.title),el('small',null,a.artist+' · '+a.year+' · '+fmt(id.format)+(item?' · '+label(r):''))),
      el('button',{className:'round',onClick:()=>{if(item){setPanel(null);go(pageOf(r));reveal(item,r)}else commit({type:'add',item:id})},
        'aria-label':item?'Уже в коллекции · показать '+a.title:'Добавить '+a.title,title:item?'Показать в коллекции':'Добавить '+destination(id)},icon(item?'right':'plus',18)))
  }
  function reveal(item,r){
    cancelReveal()
    revealFrame.current=requestAnimationFrame(()=>{
      const v=viewport.current, cell=layout(rows[r]).find(s=>s.item.uid===item.uid)
      if(!cell)return
      v.scrollLeft=stage.current.clientWidth*(.5+cell.x/W)-v.clientWidth/2
      view.current?.highlight(item.uid)
      revealTimer.current=setTimeout(()=>{if(view.current?.hot===item.uid)view.current.highlight(null)},1600)
      notify(title(item)+' · '+label(r))
    })
  }
  function list(){
    const full=expanded||!!q
    return el('div',{className:'curtain',onPointerDown:e=>{if(e.target===e.currentTarget)dismiss()}},
      el('aside',{className:'catalog'+(full?' open':''),role:'dialog','aria-label':'Поиск по альбомам'},
        el('div',{className:'search glass'},el('span',{className:'brand'},'Runout'),icon('search',19),el('input',{ref:input,placeholder:'Альбом или исполнитель',value:q,onKeyDown:e=>{if(e.key==='ArrowDown'||e.key==='Enter'){e.preventDefault();expand(true);if(full&&results.length&&e.key==='Enter'){const v=results[0];inspect(v.item||fresh(v.a,format||v.a.format))}}},onChange:e=>{setQ(e.target.value);setSlice(40)},'aria-label':'Поиск',autoComplete:'off'}),
          el('button',{className:'end',type:'button',onClick:()=>full?dismiss():expand(true),'aria-label':full?'Закрыть поиск':'Показать каталог'},icon(full?'close':'down',17))),
        full&&el('div',{className:'matches glass'},
        el('div',{className:'bar'},
          el('div',{className:'tabs',style:{'--part':panel==='mine'?1:0}},...['catalog','mine'].map((tab,i)=>el('button',{key:tab,className:panel===tab?'selected':'',onClick:()=>search(tab,true)},i?'Мои · '+count:'Каталог'))),
          panel==='catalog'&&el('label',{className:'formatLabel'},el('span',null,'Формат'),el('select',{className:'filters','aria-label':'Формат при добавлении',value:format,onChange:e=>setFormat(e.target.value)},...['',...formats].map(f=>el('option',{key:f,value:f},fmt(f)||'Авто'))))),
        el('div',{className:'results'},...results.slice(0,slice).map(result),
          !results.length&&el('p',null,panel==='mine'&&!count?'Коллекция пока пуста':'Ничего не найдено'),
          results.length>slice&&el('button',{className:'secondary',onClick:()=>setSlice(slice+40)},'Показать ещё')))))
  }
  function detail(){
    return el('div',{className:'detail',role:'dialog','aria-modal':true,'aria-label':a.title,onClick:e=>{if(e.target===e.currentTarget)dismiss()}},
      el('button',{className:'close round',onClick:dismiss,ref:closeButton,'aria-label':'Закрыть'},icon('close')),
      fallback&&el('img',{className:'backup',src:cover(a),alt:a.title}),
      el('article',{className:'glass'},
        el('h1',null,a.title),el('p',null,a.artist),
        el('div',{className:'metadata'},a.year+'  ·  '+a.genre),
        el('div',{className:'versions',style:{'--part':formats.indexOf(active.format)}},...formats.map(f=>el('button',{key:f,'aria-pressed':f===active.format,onClick:()=>{
          if(active.format===f)return
          const updated={...active,format:f,face:f!=='LP',anchor:undefined}
          setActive(updated)
          view.current?.show(updated,'view')
        }},fmt(f)))),
        active.format==='LP'&&el('div',{className:'orientation',style:{'--part':+active.face}},...[false,true].map(face=>el('button',{key:String(face),'aria-pressed':face===active.face,onClick:()=>setActive({...active,face})},face?'Обложкой':'Корешком'))),
        el(Personal,{key:active.uid,item:current?.item||active,edit}),
        !current?el('button',{className:'primary',onClick:()=>commit({type:'add',item:active})},icon('plus'),'Добавить в коллекцию'):
          current.item.format!==active.format?el('button',{className:'primary',onClick:()=>commit({type:'format',item:active})},'Заменить на '+fmt(active.format)):
          active.face!==current.item.face?el('button',{className:'primary',onClick:()=>commit({type:'turn',item:active})},active.face?'Развернуть обложкой':'Поставить корешком'):
          el('button',{className:'primary',onClick:dismiss},'Вернуть на место'),
        el('div',{className:'actions'},
          el('button',{className:'secondary',onClick:()=>choose(active)},icon('move',17),current?'Переместить':'Выбрать место'),
          current&&el('button',{className:'secondary',onClick:()=>commit({type:'remove',item:active}),'aria-label':'Удалить из коллекции',title:'Удалить из коллекции'},icon('trash',18)))))
  }
  return el('div',{className:'room'+(fallback?' fallback':'')+(moving?' moving':'')+(active?' inspecting':'')+(panel?' searching':'')+(visible[3*page+2]?.length?' extra':'')},
    el('svg',{className:'optics',width:0,height:0,'aria-hidden':true},
      el('filter',{id:'refract',x:'0%',y:'0%',width:'100%',height:'100%',colorInterpolationFilters:'sRGB'},
        el('feTurbulence',{type:'fractalNoise',baseFrequency:'.008 .021',numOctaves:1,seed:5,result:'flow'}),
        el('feDisplacementMap',{in:'SourceGraphic',in2:'flow',scale:9,xChannelSelector:'R',yChannelSelector:'G'}))),
    !panel&&!active&&el('nav',{className:'dock glass'},
      el('button',{className:'add',onClick:()=>moving?dismiss():search(),title:moving?'Отмена':'Поиск  ⌘ K','aria-label':moving?'Отмена':'Открыть поиск'},icon(moving?'close':'search',20)),
      !moving&&el('button',{className:'library',onClick:()=>search('mine'),'aria-label':'Коллекция '+count,title:'Коллекция'},icon('list',19),el('b',null,count)),
      !moving&&el('span',{className:'quota',role:'status',title:'Осталось добавлений до полуночи',
        'aria-label':'Осталось добавлений сегодня: '+(dailyLimit-state.dailyCount)},icon('plus',14),el('span',null,'Осталось'),dailyLimit-state.dailyCount),
      pages>1&&el('button',{'aria-label':'Предыдущие полки',disabled:!page,onClick:()=>go(page-1)},icon('left',16)),
      pages>1&&el('select',{'aria-label':'Перейти к полкам',value:page,onChange:e=>go(+e.target.value)},...Array.from({length:pages},(_,i)=>el('option',{value:i,key:i},num(i*2+1)+' – '+num(i*2+2)))),
      pages>1&&el('button',{'aria-label':'Следующие полки',disabled:page+1>=pages,onClick:()=>go(page+1)},icon('right',16)),
      el('button',{className:'expand',onClick:()=>{announce(null);collection.apply({type:'expand'});setNote(null)},title:'Добавить две полки','aria-label':'Добавить две полки'},icon('shelf',19))),
    panel&&list(),
    el('main',{ref:viewport},el('div',{className:'stage'+(visible[3*page+2]?.length||drag&&drag.item.format!=='LP'?' withSmall':''),ref:stage},el('canvas',{ref:canvas}),...shelfControls)),
    !moving&&!active&&!panel&&el(Peek,{ref:peek}),
    moving&&el('div',{className:'notice movingNote'},drag.manual?'Выбери место '+(drag.item.format==='LP'?'на полке':'в секции'):drag.inside&&!valid?'Нет места':valid?label(valid.r):'Перенеси '+destination(drag.item)),
    note&&!moving&&el('div',{className:'notice',style:active||panel?{zIndex:21,bottom:'3%'}:undefined,role:'status'},note.text,note.undo&&el('button',{onClick:note.undo},'Отменить')),
    (warning||fallback)&&el('div',{className:'warning',role:'alert'},warning?warnings[warning]+' Изменения только до перезагрузки.':'WebGL недоступен. Упрощённый вид.'),
    active&&detail())
}
