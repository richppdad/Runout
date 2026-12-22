import React from 'react'
import {useClearGlass} from './ClearGlass.js'
import {cabinetTitle,cabinetInput} from './collection.js'
const el=React.createElement
const {useLayoutEffect,useRef,useState}=React

export function cabinetIsEmpty(rows,page){
  return rows.slice(3*page,3*page+3).every(row=>!row.length)
}

export function SearchTrigger({open,icon,empty=false,glassRef}){
  const label=empty?'Добавить первый альбом':'Поиск альбомов'
  return el('button',{ref:glassRef,className:'searchTrigger glass'+(empty?' firstAlbum':''),onClick:open,title:'Поиск · ⌘ K','aria-label':empty?label:'Открыть поиск'},
    el('span',null,label),icon('search',23))
}
export function SearchQuota({left,concise=false}){
  return el('div',{className:'searchQuota'+(left<=3?' low':''),role:'status',
    title:'Осталось новых альбомов до полуночи'},left?(concise?'Осталось сегодня: ':'Новые альбомы сегодня: ')+left:'Лимит новых альбомов исчерпан')
}

export function CabinetExpansion({count,threshold,page,pages,open,previous,icon}){
  const available=count>=threshold,atEnd=page===pages-1
  return el('div',{className:'cabinetExpansion'},
    el('span',null,atEnd?(available?'Новый шкаф доступен':'Новый шкаф · '+count+' / '+threshold):'Шкаф '+(page+1)+' / '+pages),
    el('div',{className:'cabinetExpansionActions'},
      page>0&&el('button',{type:'button',className:'secondary',onClick:previous,'aria-label':'Предыдущий шкаф'},
        icon('left',17),'Предыдущий'),
      el('button',{type:'button',className:'secondary',onClick:open,'aria-label':atEnd?'Добавить шкаф':'Следующий шкаф'},
        atEnd?icon('plus',17):icon('right',17),atEnd?'Открыть шкаф':'Следующий')))
}

export function CabinetControls({page,pages,goRelative,icon,names,renamable,rename}){
  return el('nav',{ref:useClearGlass(true),className:'cabinetPill','aria-label':'Шкафы'},
    el('button',{className:'cabinetArrow','aria-label':'Предыдущий шкаф',disabled:!page,onClick:()=>goRelative(-1)},icon('left',18)),
    el(CabinetName,{key:page,page,names,renamable,rename}),
    el('button',{className:'cabinetArrow','aria-label':'Следующий шкаф',disabled:page+1>=pages,onClick:()=>goRelative(1)},icon('right',18)))
}

function CabinetName({page,names,renamable,rename}){
  const [draft,setDraft]=useState(null),[error,setError]=useState(''),[failed,setFailed]=useState(false)
  const field=useRef(),title=useRef(),composing=useRef(false),restore=useRef(false)
  const committed=useRef(false),saveRef=useRef(),outsidePending=useRef(false)
  const editing=draft!==null,label=cabinetTitle(names,page)
  function close(focus=false){
    committed.current=true
    restore.current=focus
    composing.current=false
    setDraft(null);setError('');setFailed(false)
  }
  function update(value){
    const next=cabinetInput(value)
    setFailed(false)
    if(next===null){setError('Недопустимый символ в названии');return}
    setDraft(next);setError('')
  }
  function save(focus=false){
    if(!renamable||!editing||committed.current||composing.current||error)return
    if(!draft.trim())return close(focus)
    if(rename(page,draft))close(focus)
    else setFailed(true)
  }
  saveRef.current=save
  useLayoutEffect(()=>{
    if(!editing){
      if(restore.current){restore.current=false;title.current?.focus({preventScroll:true})}
      return
    }
    if(!renamable){close();return}
    field.current.focus({preventScroll:true})
    field.current.select()
    function outside(e){
      if(field.current?.contains(e.target))return
      // A pointer press can also blur the field, even after a failed write.
      outsidePending.current=true
      saveRef.current()
    }
    document.addEventListener('pointerdown',outside,true)
    return ()=>document.removeEventListener('pointerdown',outside,true)
  },[editing,renamable])
  const message=error||(failed?'Не удалось сохранить название':'')
  return el('div',{className:'cabinetName',onKeyDown:e=>{
    if(!editing)return
    e.stopPropagation()
    if(composing.current||e.nativeEvent?.isComposing||e.keyCode===229)return
    if(e.key==='Escape'){e.preventDefault();close(true)}
    if(e.key==='Enter'){e.preventDefault();saveRef.current(true)}
  }},
    editing&&renamable?el(React.Fragment,null,
      el('input',{ref:field,className:'cabinetField',value:draft,
        'aria-label':'Название шкафа',autoComplete:'off','aria-invalid':!!message,
        onCompositionStart:()=>{composing.current=true},
        onCompositionEnd:e=>{composing.current=false;update(e.currentTarget.value)},
        onPaste:e=>{if(cabinetInput(e.clipboardData.getData('text'))===null){e.preventDefault();setError('Недопустимый символ в названии')}},
        onChange:e=>composing.current?setDraft(e.target.value):update(e.target.value),
        onFocus:()=>{outsidePending.current=false},
        onBlur:()=>{if(!outsidePending.current)saveRef.current();outsidePending.current=false}}),
      message&&el('span',{className:'cabinetNameError',role:'alert'},message)):
      el('button',{ref:title,className:'cabinetTitle',type:'button',title:label,disabled:!renamable,
        'aria-label':'Переименовать шкаф · '+label,onClick:()=>{
          committed.current=false;outsidePending.current=false
          setDraft('')
        }},label))
}
