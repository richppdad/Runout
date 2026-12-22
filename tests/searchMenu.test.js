import test from 'node:test'
import assert from 'node:assert/strict'
import {crownBounds,searchGap,menuHeight,compactSearch} from '../src/SearchMenu.js'
import {CabinetExpansion,SearchQuota} from '../src/MinimalInterface.js'

test('R5 leaves the crown clear without stretching the list gap on taller stages',()=>{
  for(const [w,h] of [[1280,640],[1440,720],[1440,900],[1200,600],[1280,700],[390,844]]){
    const height=w===390?507:Math.min(w/2,h)
    const crown=crownBounds({top:(h-height)/2,height})
    const y=Math.max(6,Math.min(w===390?60:10,crown.top-62))
    const size=Math.max(57,Math.min(crown.top-y-5,Math.max(64,Math.min(80,.04*w+12))))
    const gap=searchGap(Math.round(y),Math.round(size),crown)
    assert.ok(crown.top-y-size>=4.99)
    const edge=Math.round(y)+Math.round(size)+gap
    assert.ok(edge<=crown.top-5||edge>=crown.bottom+5)
    assert.equal(gap,({640:27,720:29,600:26})[h]??13)
  }
})
test('a raised portrait trigger and wrapped controls leave room above the keyboard',()=>{
  assert.equal(compactSearch(410,390,59),false)
  assert.equal(compactSearch(320,390,59),true)
  assert.equal(compactSearch(320,667,9),false)
  assert.equal(compactSearch(410,320,59),true)
})
test('filter height uses available space below trigger including compact viewports',()=>{
  assert.equal(menuHeight(105,900),252)
  assert.equal(menuHeight(165,320),145)
  assert.equal(menuHeight(175,215),48)
})
test('drawer keeps original quota and album search shares warning states',()=>{
  assert.equal(SearchQuota({left:4}).props.children,'Новые альбомы сегодня: 4')
  assert.equal(SearchQuota({left:4,concise:true}).props.children,'Осталось сегодня: 4')
  assert.equal(SearchQuota({left:3,concise:true}).props.className,'searchQuota low')
  assert.equal(SearchQuota({left:0,concise:true}).props.children,'Лимит новых альбомов исчерпан')
  const footer=CabinetExpansion({count:15,threshold:15,page:0,pages:1,icon:()=>null})
  assert.equal(footer.props.children[0].props.children,'Новый шкаф доступен')
})
