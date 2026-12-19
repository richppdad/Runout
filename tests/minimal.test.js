import test from 'node:test'
import assert from 'node:assert/strict'
import {cabinetIsEmpty,SearchTrigger} from '../src/MinimalInterface.js'

test('only all three empty rows of the selected cabinet show the empty search action',()=>{
  const rows=Array.from({length:12},()=>[])
  assert.deepEqual([0,1,2,3].map(i=>cabinetIsEmpty(rows,i)),[true,true,true,true])
  rows[0].push({format:'LP'})
  rows[5].push({format:'CD'})
  rows[11].push({format:'Кассета'})
  assert.deepEqual([0,1,2,3].map(i=>cabinetIsEmpty(rows,i)),[false,false,true,false])
  rows[0].pop()
  rows[6].push({format:'LP',face:true})
  assert.deepEqual([0,1,2,3].map(i=>cabinetIsEmpty(rows,i)),[true,false,false,false])
})

test('empty and occupied cabinets share one search button and the same handler',()=>{
  const icon=(name,size)=>({name,size})
  const open=()=>{}
  for(const empty of [true,false]){
    const button=SearchTrigger({empty,open,icon})
    assert.equal(button.type,'button')
    assert.equal(button.props.onClick,open)
    assert.equal(button.props.className,'searchTrigger glass'+(empty?' firstAlbum':''))
    assert.equal(button.props['aria-label'],empty?'Добавить первый альбом':'Открыть поиск')
    const [label,separator,loupe]=button.props.children
    assert.equal(label.props.children,empty?'Добавить первый альбом':'Поиск альбомов')
    assert.equal(separator.props['aria-hidden'],true)
    assert.deepEqual(loupe,{name:'search',size:23})
  }
})

test('compact overflow counts as media even when the two LP shelves are empty',()=>{
  const rows=[[],[],Array.from({length:45},()=>({format:'CD'}))]
  assert.equal(cabinetIsEmpty(rows,0),false)
})
