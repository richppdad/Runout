import React from 'react'
const {useLayoutEffect,useRef,useState,useId}=React
const el=React.createElement

// R10.2 Crown bounds projected from y=318..346, z=-364..8.76 into the 1502px frame.
export function crownBounds({top,height}){
  return {top:top+height*.1149665221,bottom:top+height*.1412338669}
}
export function searchGap(y,h,crown){
  const candidate=y+h+13
  return candidate>=crown.top-5&&candidate<crown.bottom+5
    ?Math.max(13,Math.ceil(crown.bottom+5-y-h)):13
}
export function menuHeight(bottom,height){
  return Math.max(48,Math.min(252,height-bottom-10))
}
export function compactSearch(height,width,anchorTop=9){
  // Budget for the header, filters, a complete row and navigation.
  // At 370px and below the filters and footer wrap onto extra lines.
  return height<310+Math.max(0,anchorTop-9)+(width<=370?60:0)
}
const visibleHeight=()=>Math.min(window.innerHeight,window.visualViewport?.height||window.innerHeight)

// Coalesce layout reads and never observe the results list that these writes resize.
function watchSize(nodes,measure){
  let frame=0
  function schedule(){
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;measure()})
  }
  const observer=new ResizeObserver(schedule)
  for(const node of nodes)observer.observe(node)
  window.addEventListener('resize',schedule)
  window.visualViewport?.addEventListener('resize',schedule)
  measure()
  return ()=>{
    observer.disconnect()
    window.removeEventListener('resize',schedule)
    window.visualViewport?.removeEventListener('resize',schedule)
    if(frame)cancelAnimationFrame(frame)
  }
}

export function useSearchLayout(stage,open){
  const dialog=useRef(null),anchor=useRef(null)
  function capture(){
    const trigger=stage.current?.closest('.room')?.querySelector('.searchTrigger')
    if(!trigger){anchor.current=null;return}
    const rect=trigger.getBoundingClientRect()
    anchor.current={width:trigger.offsetWidth,height:trigger.offsetHeight,
      top:Math.max(0,rect.top+(rect.height-trigger.offsetHeight)/2)}
  }
  useLayoutEffect(()=>{
    if(!open)return
    const node=dialog.current,field=node.firstChild,scene=stage.current,curtain=node.parentNode
    const put=(key,value,target=node)=>{
      const name='--sl-'+key
      if(target.style.getPropertyValue(name)!==value)target.style.setProperty(name,value)
    }
    const start=anchor.current
    if(start)put('anchor-top',start.top+'px')
    function measure(){
      const crown=crownBounds(scene.getBoundingClientRect()),height=visibleHeight()
      put('crown-top',crown.top.toFixed(2)+'px')
      put('crown-bottom',crown.bottom.toFixed(2)+'px')
      put('visible-height',height+'px',curtain)
      node.toggleAttribute('data-compact',compactSearch(height,window.innerWidth,start?.top))
      const y=node.offsetTop,h=field.offsetHeight
      put('catalog-y',y+'px')
      put('search-h',h+'px')
      put('gap',searchGap(y,h,crown)+'px')
    }
    const stop=watchSize([scene,field],measure)
    if(start){
      const scale=(a,b)=>String(Math.max(.25,Math.min(1,a/b)))
      put('start-x',scale(start.width,node.offsetWidth))
      put('start-y',scale(start.height,field.offsetHeight))
    }
    return ()=>{
      stop()
      curtain.style.removeProperty('--sl-visible-height')
    }
  },[open,stage])
  return {dialog,capture}
}

export function SearchFilter({label,value,options,onChange,icon}){
  const id=useId(),root=useRef(),button=useRef(),list=useRef()
  const [active,setActive]=useState(null)
  const open=active!==null,selected=Math.max(0,options.findIndex(([key])=>key===value))
  const title=options[selected][1]
  function choose(i){
    onChange(options[i][0])
    setActive(null)
    button.current.focus({preventScroll:true})
  }
  useLayoutEffect(()=>{
    if(!open)return
    const host=root.current,trigger=button.current
    function outside(event){if(!host.contains(event.target))setActive(null)}
    function fit(){
      const bottom=trigger.getBoundingClientRect().bottom
      const height=visibleHeight()
      if(bottom>height-58)trigger.scrollIntoView({block:'center'})
      host.style.setProperty('--filter-menu-height',menuHeight(trigger.getBoundingClientRect().bottom,height)+'px')
    }
    const stop=watchSize([host],fit)
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('focusin',outside,true)
    return ()=>{
      stop()
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('focusin',outside,true)
    }
  },[open])
  useLayoutEffect(()=>{
    if(!open)return
    const menu=list.current,item=menu.children[active]
    // The keyboard can shrink the list without changing the active option.
    function reveal(){
      const start=item.offsetTop,end=start+item.offsetHeight
      if(start<menu.scrollTop||item.offsetHeight>menu.clientHeight)menu.scrollTop=start
      else if(end>menu.scrollTop+menu.clientHeight)menu.scrollTop=end-menu.clientHeight+5
    }
    reveal()
    const observer=new ResizeObserver(reveal)
    observer.observe(menu)
    return ()=>observer.disconnect()
  },[active,open])
  function keydown(e){
    if(e.ctrlKey||e.metaKey||e.altKey||e.nativeEvent.isComposing)return
    const key=e.key
    if(key==='Tab'){setActive(null);return}
    if(key==='Escape'&&!open)return
    let next=active
    switch(key){
      case 'Escape':next=null;break
      case 'ArrowDown':next=open?Math.min(active+1,options.length-1):selected;break
      case 'ArrowUp':next=open?Math.max(active-1,0):selected;break
      case 'Home':next=0;break
      case 'End':next=options.length-1;break
      case 'Enter':case ' ':
        if(open)choose(active)
        else setActive(selected)
        e.preventDefault();e.stopPropagation();return
      default:{
        if(!key||key.length!==1)return
        for(let n=1;n<=options.length;n++){
          const i=((active??selected)+n)%options.length
          if(options[i][1].toLowerCase().startsWith(key.toLowerCase())){next=i;break}
        }
      }
    }
    e.preventDefault();e.stopPropagation()
    setActive(next)
  }
  return el('div',{ref:root,className:'runout-filter','data-open':open},
    el('button',{ref:button,className:'runout-filter-trigger',type:'button',role:'combobox',
      'aria-label':label,'aria-haspopup':'listbox','aria-expanded':open,title,
      'aria-controls':open?id:undefined,'aria-activedescendant':open?id+'-'+active:undefined,
      onKeyDown:keydown,onClick:()=>{button.current.focus({preventScroll:true});setActive(open?null:selected)}},
      el('span',{className:'runout-filter-value'},title),icon('down',14)),
    open&&el('div',{ref:list,id,role:'listbox','aria-label':label,className:'runout-filter-menu',
      onMouseDown:e=>e.preventDefault()},
      ...options.map(([key,text],i)=>el('div',{key,id:id+'-'+i,className:'runout-filter-option',
        role:'option','aria-selected':selected===i,'data-active':active===i,
        onPointerMove:e=>{if(e.pointerType!=='touch')setActive(i)},onClick:()=>choose(i)},
        el('span',null,text),selected===i&&icon('check',13)))))
}
