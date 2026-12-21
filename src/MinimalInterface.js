import React from 'react'
import {cabinetDefault,cabinetTitle,cabinetLabel,cabinetInput} from './collection.js'
const el=React.createElement
const {useLayoutEffect,useRef,useState}=React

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

export function CabinetControls({page,pages,go,goRelative,icon,names}){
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
      ...Array.from({length:pages},(_,i)=>el('button',{key:i,'aria-label':cabinetLabel(names,i),title:cabinetLabel(names,i),'aria-current':page===i?'true':undefined,
        onClick:()=>go(i)}))),
    el('button',{className:'cabinetArrow','aria-label':'Следующий шкаф',disabled:page+1>=pages,onClick:()=>goRelative(1)},icon('right',18)))
}


// Local editor, keyed by cabinet identity in Room. Unmounting (navigation,
// search, inspection or placement) abandons the draft without saving it.
export function CabinetName({page,names,rename,icon}){
  const [draft,setDraft]=useState(null),[error,setError]=useState('')
  const root=useRef(),field=useRef(),pencil=useRef(),composing=useRef(false),restore=useRef(false)
  const editing=draft!==null,label=cabinetTitle(names,page)
  function close(focus=false){
    restore.current=focus
    composing.current=false
    setDraft(null);setError('')
  }
  function update(value){
    const next=cabinetInput(value)
    if(next===null){setError('Недопустимый символ в названии');return}
    setDraft(next);setError('')
  }
  function save(){
    if(composing.current||error)return
    if(rename(page,draft))close(true)
  }
  useLayoutEffect(()=>{
    if(!editing){
      if(restore.current){restore.current=false;pencil.current?.focus({preventScroll:true})}
      return
    }
    field.current?.focus({preventScroll:true})
    field.current?.select()
    const outside=e=>{if(!root.current?.contains(e.target))close()}
    document.addEventListener('pointerdown',outside,true)
    return ()=>document.removeEventListener('pointerdown',outside,true)
  },[editing])
  return el('div',{className:'cabinetName',ref:root,onKeyDown:e=>{
    if(!editing)return
    e.stopPropagation()
    if(e.key==='Escape'&&!composing.current&&!e.nativeEvent?.isComposing){e.preventDefault();close(true)}
  }},
    editing?el(React.Fragment,null,
      el('input',{ref:field,className:'cabinetField',value:draft,placeholder:cabinetDefault(page),
        'aria-label':'Название шкафа',autoComplete:'off','aria-invalid':!!error,
        onCompositionStart:()=>{composing.current=true},
        onCompositionEnd:e=>{composing.current=false;update(e.currentTarget.value)},
        onPaste:e=>{if(cabinetInput(e.clipboardData.getData('text'))===null){e.preventDefault();setError('Недопустимый символ в названии')}},
        onChange:e=>composing.current?setDraft(e.target.value):update(e.target.value),
        onKeyDown:e=>{
          if(e.key==='Enter'&&!composing.current&&!e.nativeEvent?.isComposing&&e.keyCode!==229){e.preventDefault();save()}
        }}),
      el('button',{className:'cabinetEditButton',type:'button','aria-label':'Сохранить название',title:'Сохранить',onClick:save,disabled:!!error},icon('check',17)),
      el('button',{className:'cabinetEditButton',type:'button','aria-label':'Отменить переименование',title:'Отменить',onClick:()=>close(true)},icon('close',17)),
      error&&el('span',{className:'cabinetNameError',role:'alert'},error)):
      el(React.Fragment,null,
        el('span',{className:'cabinetTitle',title:label},label),
        el('button',{ref:pencil,className:'cabinetEditButton','aria-label':'Переименовать шкаф',title:'Переименовать '+label,onClick:()=>{
          setError('');setDraft(names?.[page]||'')
        }},icon('pencil',17))))
}
