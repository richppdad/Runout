import React from 'react'
const el=React.createElement
const {useLayoutEffect,useRef}=React

export function cabinetIsEmpty(rows,page){
  return rows.slice(3*page,3*page+3).every(row=>!row.length)
}

export function SearchTrigger({open,icon,empty=false}){
  const label=empty?'Добавить первый альбом':'Поиск альбомов'
  return el('button',{className:'searchTrigger glass'+(empty?' firstAlbum':''),onClick:open,title:'Поиск · ⌘ K','aria-label':empty?label:'Открыть поиск'},
    el('span',null,label),el('i',{'aria-hidden':true}),icon('search',23))
}
export function SearchQuota({left}){
  return el('div',{className:'searchQuota'+(left<=3?' low':''),role:'status',
    title:'Осталось новых альбомов до полуночи'},left?'Новые альбомы сегодня: '+left:'Лимит новых альбомов исчерпан')
}

export function CabinetExpansion({count,threshold,page,pages,open,icon}){
  const available=count>=threshold,atEnd=page===pages-1
  return el('div',{className:'cabinetExpansion'},
    el('span',null,atEnd?(available?'Новый шкаф доступен':'Новый шкаф · '+count+' / '+threshold):'Шкаф '+(page+1)+' / '+pages),
    el('button',{className:'secondary',onClick:open,
      'aria-label':atEnd?'Добавить шкаф':'Следующий шкаф'},atEnd?icon('plus',17):icon('right',17),
      atEnd?'Открыть шкаф':'Следующий'))
}

export function CabinetControls({page,pages,go,goRelative,icon}){
  const dots=useRef()
  useLayoutEffect(()=>{
    const belt=dots.current,selected=belt?.children[page]
    if(!selected)return
    function reveal(){
      const a=selected.getBoundingClientRect(),b=belt.getBoundingClientRect()
      if(a.left<b.left)belt.scrollLeft-=b.left-a.left
      else if(a.right>b.right)belt.scrollLeft+=a.right-b.right
    }
    reveal()
    const resize=new ResizeObserver(reveal)
    resize.observe(belt)
    return ()=>resize.disconnect()
  },[page,pages])
  return el('nav',{className:'cabinetControls glass','aria-label':'Шкафы'},
    el('button',{className:'cabinetArrow','aria-label':'Предыдущий шкаф',disabled:!page,onClick:()=>goRelative(-1)},icon('left',18)),
    el('div',{className:'cabinetDots',ref:dots},
      ...Array.from({length:pages},(_,i)=>el('button',{key:i,'aria-label':'Шкаф '+(i+1),'aria-current':page===i?'true':undefined,
        onClick:()=>go(i)}))),
    el('button',{className:'cabinetArrow','aria-label':'Следующий шкаф',disabled:page+1>=pages,onClick:()=>goRelative(1)},icon('right',18)))
}
