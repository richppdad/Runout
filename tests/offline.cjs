// Headless integration check of React events in the saved HTML. WebGL and DOM are mocked.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const html=fs.readFileSync(process.argv[2]||'Runout-Continuous-Shelf.html','utf8')
class Element{
 constructor(tag,doc,ns='http://www.w3.org/1999/xhtml'){
   this.nodeType=1;this.nodeName=this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.namespaceURI=ns;this.children=[];this.events={};this.style={getPropertyValue(k){return this[k]},removeProperty(k){delete this[k]},setProperty(k,v){this[k]=v}};this.attributes={};this.dataset={}
 }
 get options(){return this.children}
 get value(){return this._value??this.attributes.value??''}
 set value(v){this._value=String(v)}
 get type(){return this.attributes.type||'text'}
 set type(v){this.attributes.type=v}
 get clientWidth(){return 3004}
 get scrollWidth(){return 3004}
 matches(){return false}
 closest(selector){return selector==='.room'?root:null}
 querySelector(selector){return this.all.find(n=>n.attributes.class?.split(' ').includes(selector.slice(1)))}
 toggleAttribute(k,on){if(on)this.setAttribute(k,'');else this.removeAttribute(k)}
 get offsetHeight(){return 64}
 get offsetWidth(){return 480}
 get offsetTop(){return 10}
 scrollIntoView(){}
 focus(){doc.activeElement=this}
 select(){}
 contains(n){return this.all.includes(n)}
 getContext(){return {fillText(){}}}
 get firstChild(){return this.children[0]||null}
 get lastChild(){return this.children.at(-1)||null}
 appendChild(n){if(n.parentNode?.children.includes(n))n.parentNode.removeChild(n);n.parentNode=this;this.children.push(n);return n}
 removeChild(n){this.children.splice(this.children.indexOf(n),1)}
 insertBefore(n,b){n.parentNode=this;this.children.splice(this.children.indexOf(b),0,n)}
 setAttribute(k,v){this.attributes[k]=v}
 setAttributeNS(ns,k,v){this.setAttribute(k,v)}
 removeAttribute(k){delete this.attributes[k]}
 addEventListener(k,fn){(this.events[k]??=[]).push(fn)}
 removeEventListener(k,fn){this.events[k]=this.events[k]?.filter(f=>f!==fn)}
 showModal(){this.open=true}
 close(){this.open=false}
 getBoundingClientRect(){return {x:0,y:0,left:0,right:3004,top:0,width:3004,height:1502,bottom:1502}}
 get all(){return [this,...this.children.flatMap(n=>n.all)]}
}
const doc=new Element('document');doc.nodeType=9;doc.oninput=null
doc.createElement=t=>new Element(t,doc)
doc.createElementNS=(ns,t)=>new Element(t,doc,ns)
doc.createTextNode=t=>Object.assign(new Element('#text',doc),{nodeType:3,nodeValue:t})
doc.body=doc.createElement('body');doc.documentElement=doc.createElement('html')
let root=doc.body.appendChild(doc.createElement('div'));doc.getElementById=()=>root
const ctx={AbortController,fetch:()=>new Promise(()=>{}),document:doc,navigator:{userAgent:'Node'},innerWidth:1440,innerHeight:900,HTMLIFrameElement:class{},Element,HTMLElement:Element,console,performance,setInterval,clearInterval,setTimeout,clearTimeout,queueMicrotask,addEventListener(){},removeEventListener(){}}
let dateOffset=0
const startDay=new Date(2026,0,20,12).getTime()
class Clock extends Date{
 constructor(...args){super(...(args.length?args:[startDay+dateOffset]))}
 static now(){return startDay+dateOffset}
}
ctx.Date=Clock
const events={},store={},queued=[]
let writeError=null,writes=0
Object.assign(ctx,{
 localStorage:{setItem(k,v){writes++;if(writeError)throw writeError;store[k]=v},getItem(k){return store[k]||null}},
 ResizeObserver:class {observe(){} disconnect(){}},
 MutationObserver:class {observe(){} disconnect(){}},
 requestAnimationFrame(f){queued.push(f);return 1},cancelAnimationFrame(){},matchMedia(){return {matches:false}},
 addEventListener(k,fn){events[k]=fn},removeEventListener(k,fn){if(events[k]===fn)delete events[k]}
})
ctx.window=ctx.self=ctx;doc.defaultView=ctx
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
for(let m of scripts.slice(0,-1))vm.runInNewContext(m[1],ctx)
ctx.THREE.WebGLRenderer=class{setClearColor(){}setSize(){}clear(){}clearDepth(){}render(){}}
ctx.THREE.TextureLoader.prototype.load=()=>new ctx.THREE.Texture()
vm.runInNewContext(scripts.at(-1)[1],ctx)
const settle=()=>new Promise(resolve=>setTimeout(resolve,32))
async function fire(target,type,attrs={}){
 const e={target,type,stopPropagation(){},preventDefault(){},...attrs}
 for(const fn of root.events[type]||[])fn(e)
 await settle()
}
const all=cls=>root.all.filter(n=>n.attributes.class===cls)
const by=label=>root.all.find(n=>n.attributes['aria-label']===label)
const click=async e=>{assert.ok(e,'missing button');await fire(e,'click',{button:0,detail:1})}
const waitFrame=()=>{for(let i=0;i<75&&queued.length;i++)queued.shift()(i*16.7)}
const snapshot=()=>{
 const s=JSON.parse(store['runout.collection.6'])
 assert.equal(s.version,6)
 const records=new Map(s.records.map(record=>[record.id,record]))
 return {...s,rows:s.rows.map(row=>row.map(item=>{
   assert.ok(records.has(item.id))
   return {...item,...records.get(item.id)}
 }))}
}
async function test(){
 const {dailyLimit}=await import('../src/collection.js')
 await settle(); waitFrame()
 assert.equal(all('ghost').length,0)
 assert.equal(all('emptyCabinet').length,0)
 assert.ok(by('Добавить первый альбом'));assert.equal(by('Открыть поиск'),undefined)
 const title=()=>all('cabinetTitle')[0]
 assert.equal(all('cabinetPill').length,1)
 assert.equal(all('cabinetName').length,1)
 assert.ok(all('cabinetPill')[0].contains(title()))
 assert.equal(all('cabinetDots').length+all('cabinetEditButton').length,0)
 assert.equal(all('wordmark')[0].textContent,'Runout')
 assert.equal(title().textContent,'Шкаф 1')
 assert.ok(all('cabinetArrow').every(b=>'disabled' in b.attributes))
 async function navigate(number){
   const from=snapshot().page,step=Math.sign(number-1-from)
   for(let i=from;i!==number-1;i+=step){
     const arrow=by(step>0?'Следующий шкаф':'Предыдущий шкаф')
     assert.ok(!('disabled' in arrow.attributes))
     await click(arrow);waitFrame()
     assert.equal(snapshot().page,i+step)
     assert.equal(title().textContent,'Шкаф '+(i+step+1))
   }
   assert.equal('disabled' in by('Предыдущий шкаф').attributes,number===1)
   assert.equal('disabled' in by('Следующий шкаф').attributes,number===3)
 }
 events.keydown({key:'k',metaKey:true,target:by('Добавить первый альбом'),preventDefault(){}})
 await settle()
 assert.equal(doc.activeElement,by('Поиск'))
 assert.equal(all('matches glass').length,0)
 await fire(by('Поиск'),'keydown',{key:'ArrowDown'})
 assert.equal(all('matches glass').length,1)
 events.keydown({key:'Escape',preventDefault(){}})
 await settle()
 assert.ok(by('Добавить первый альбом'))
 const trigger=by('Добавить первый альбом'),pill=all('cabinetPill')[0]
 for(const node of [trigger,pill]){
   assert.equal(node.attributes['data-clear'],'follow')
   assert.equal(node.events.pointermove.length,1)
 }
 assert.ok(!trigger.children.some(n=>n.tagName==='I'))
 await click(trigger);await click(by('Показать каталог'))
 for(const node of [trigger,pill])assert.equal(node.events.pointermove.length,0)
 for(const node of [all('search glass')[0],all('matches glass')[0]]){
   assert.equal(node.attributes['data-clear'],'static')
   assert.equal(node.events.pointermove,undefined)
 }
 assert.equal(all('brand').length,0)
 assert.equal(root.all.filter(n=>n.tagName==='SELECT').length,0)
 const format=by('Формат при добавлении')
 assert.equal(format.attributes.role,'combobox')
 await fire(format,'keydown',{key:'Enter'})
 assert.equal(format.attributes['aria-expanded'],'true')
 await fire(format,'keydown',{key:'End'})
 assert.equal(format.attributes['aria-activedescendant'],all('runout-filter-option').at(-1).attributes.id)
 await fire(format,'keydown',{key:'Home'})
 await fire(format,'keydown',{key:'ArrowDown'})
 await fire(format,'keydown',{key:' '})
 assert.equal(format.attributes.title,'Винил')
 await click(format)
 await fire(format,'keydown',{key:'Escape'})
 assert.equal(format.attributes['aria-expanded'],'false')
 assert.ok(by('Поиск'))
 await fire(format,'keydown',{key:'C'})
 assert.equal(format.attributes['aria-activedescendant'],all('runout-filter-option')[2].attributes.id)
 await fire(format,'keydown',{key:'Enter'})
 assert.equal(format.attributes.title,'CD')
 await click(format)
 await fire(format,'keydown',{key:'Tab'})
 assert.equal(format.attributes['aria-expanded'],'false')
 await click(format)
 for(const fn of doc.events.pointerdown)fn({target:by('Поиск'),pointerType:'touch'})
 await settle()
 assert.equal(format.attributes['aria-expanded'],'false')
 assert.equal(doc.events.pointerdown.length,0)
 await click(format)
 await click(all('runout-filter-option')[0])
 assert.equal(format.attributes.title,'Авто')
 assert.equal(all('result').length,20)
 const openCard=async button=>{
   const before=store['runout.collection.6'],n=writes
   await click(button)
   assert.equal(all('detail').length,1)
   assert.equal(all('matches glass').length,0)
   assert.equal(store['runout.collection.6'],before)
   assert.equal(writes,n)
 }
 const confirmPlacement=async button=>{
   await openCard(button)
   await click(all('primary')[0])
 }
 const closeCard=async()=>click(by('Закрыть'))
 const selectedFormat=()=>all('versions')[0].children.find(b=>b.attributes['aria-pressed']==='true').textContent
 await confirmPlacement(by('Добавить Illmatic'))
 assert.equal(snapshot().rows[0][0].id,'24a2')
 assert.equal(snapshot().rows[0][0].face,false)
 assert.ok(by('Открыть поиск'));assert.equal(by('Добавить первый альбом'),undefined)
 const hover={pointerType:'mouse',relatedTarget:null}
 await fire(all('hit')[0],'pointerover',hover)
 assert.equal(all('tip').length,1)
 await fire(all('hit')[0],'pointerout',hover)
 assert.equal(all('tip').length,0)
 await click(by('Открыть поиск'));await click(by('Показать каталог'))
 assert.equal(by('Добавить Illmatic'),undefined)
 await openCard(by('Уже в коллекции · показать Illmatic'))
 assert.equal(all('primary')[0].textContent,'Вернуть на место')
 await closeCard()
 assert.equal(snapshot().rows.flat().length,1)
 for(let name of ['Kid A','My Beautiful Dark Twisted Fantasy','The Low End Theory']){
   await click(by('Открыть поиск'));await click(by('Показать каталог'));await confirmPlacement(by('Добавить '+name))
 }
 waitFrame()
 assert.equal(all('hit').length,4)
 assert.deepEqual(snapshot().rows.map(r=>r.length),[2,0,2])
 for(let n of all('hit')){
   await fire(n,'click',{button:0,detail:0})
   waitFrame()
   console.log('inspect',root.all.find(n=>n.tagName==='H1').textContent)
   await click(by('Закрыть'))
 }
 const data={button:0,pointerType:'mouse',pointerId:1,isPrimary:true,clientX:99,clientY:220}
 async function move(n,x,y){
   await fire(n,'pointerdown',data)
   events.pointermove({...data,clientX:x,clientY:y});await settle()
   assert.equal(all('insert').length,1)
   events.pointerup({...data,clientX:x,clientY:y});await settle();waitFrame()
 }
 // Simulate moving becoming active without a document-level outside press.
 await click(title())
 const abandoned=by('Название шкафа')
 Object.getOwnPropertyDescriptor(Element.prototype,'value').set.call(abandoned,'Черновик')
 await fire(abandoned,'input')
 await move(all('hit')[1],554,720)
 await fire(abandoned,'focusout')
 assert.ok(!by('Название шкафа'))
 assert.equal(doc.events.pointerdown.length,0)
 assert.equal(title().textContent,'Шкаф 1')
 assert.ok(!snapshot().cabinetNames?.[0])
 assert.equal(snapshot().rows[1].length,1)
 await move(all('hit')[3],1600,1010)
 assert.equal(snapshot().rows[2][1].format,'Кассета')
 await fire(all('hit')[1],'click',{detail:0,button:0})
 await click(all('orientation')[0].children[1])
 await click(all('primary')[0])
 assert.equal(snapshot().rows[1][0].face,true)
 await fire(all('hit')[1],'pointerover',hover)
 assert.equal(all('tip').length,1)
 await fire(all('hit')[1],'pointerout',hover)
 await fire(all('hit')[1],'click',{detail:0,button:0})
 // A displayed cover must become a spine on manual move without consuming the quota.
 const beforeMove=snapshot()
 await click(all('actions')[0].children[0])
 await fire(all('zone manual')[1],'pointermove',{...data,clientX:554,clientY:720})
 assert.equal(all('ghost-slot').length,1)
 await fire(all('zone over manual')[0],'click',{...data,detail:1,clientX:554,clientY:720})
 assert.equal(snapshot().rows[1][0].face,false)
 assert.equal(snapshot().rows[1][0].uid,beforeMove.rows[1][0].uid)
 assert.equal(snapshot().dailyCount,beforeMove.dailyCount)
 assert.equal(all('ghost-slot').length,0)
 await fire(all('hit')[1],'click',{detail:0,button:0})
 const remove=by('Удалить из коллекции')
 assert.equal(remove,all('actions')[0].children[1])
 assert.ok(remove.all.some(n=>n.nodeValue==='Удалить'))
 await click(remove)
 assert.equal(snapshot().rows[1].length,1)
 assert.ok(by('Удалить альбом полностью?'))
 await new Promise(resolve=>setTimeout(resolve,3100))
 assert.ok(by('Удалить из коллекции'))
 await click(by('Удалить из коллекции'))
 await click(by('Удалить альбом полностью?'))
 assert.equal(snapshot().rows[1].length,0)
 await click(all('notice')[0].children.find(c=>c.tagName==='BUTTON'))
 assert.equal(snapshot().rows[1].length,1)
 await click(by('Открыть поиск'));await click(by('Показать каталог'));await click(all('tabs')[0].children[1]);
 await click(by('Добавить шкаф'));events.keydown?.({key:'Escape',preventDefault(){}});await settle();assert.equal(snapshot().page,0)
 assert.equal(snapshot().unlockedShelves,1);assert.equal(all('hit').length,4)
 await click(by('Открыть поиск'));await click(by('Показать каталог'))
 async function blockedDrag(node){
   const before=store['runout.collection.6']
   await fire(node,'pointerdown',data)
   const target={...data,clientX:650,clientY:700}
   events.pointermove(target);await settle()
   assert.equal(all('insert').length,0)
   events.pointerup(target);await settle()
   assert.equal(all('matches glass').length,1)
   assert.equal(store['runout.collection.6'],before)
 }
 const manual=()=>click(all('actions')[0].children[0])
 await blockedDrag(all('preview')[4])
 await openCard(all('preview')[4])
 await manual()
 await move(by('Перетащить носитель'),650,700)
 assert.equal(snapshot().rows[1][1].id,'f9ac')
 await click(by('Открыть поиск'));await click(by('Показать каталог'))
 await click(all('text')[6])
 await click(all('orientation')[0].children[1])
 await click(all('actions')[0].children[0])
 await fire(all('zone manual')[0],'click',{button:0,detail:1,clientX:555,clientY:210})
 assert.equal(all('hit').length,6)
 assert.equal(snapshot().rows[0].at(-1).face,false)
 await fire(all('hit')[0],'click',{detail:0,button:0})
 await click(all('versions')[0].children[2]);await click(all('primary')[0])
 assert.equal(snapshot().rows[2].length,3)
 assert.equal(snapshot().rows.flat().length,6)
 assert.equal(snapshot().dailyCount,6)
 const catalog=async()=>{await click(by('Открыть поиск'));await click(by('Показать каталог'))}
 await catalog()
 await openCard(all('preview')[8])
 await manual()
 await fire(by('Перетащить носитель'),'pointerdown',data)
 events.pointermove({...data,clientX:450,clientY:680});await settle()
 events.pointercancel(data);await settle()
 assert.equal(snapshot().dailyCount,6)
 for(let n=8;n<dailyLimit+2;n++){
   await catalog()
   await confirmPlacement(all('result')[n].children[2])
   assert.equal(snapshot().dailyCount,n-1)
 }
 await catalog()
 await confirmPlacement(all('result')[dailyLimit+2].children[2])
 assert.equal(snapshot().rows.flat().length,dailyLimit)
 await closeCard()
 await catalog()
 await blockedDrag(all('preview')[dailyLimit+2])
 await openCard(all('preview')[dailyLimit+2])
 await manual()
 await move(by('Перетащить носитель'),650,700)
 assert.equal(snapshot().rows.flat().length,dailyLimit)
 await catalog()
 await click(all('text')[dailyLimit+2])
 await click(all('primary')[0])
 assert.equal(snapshot().rows.flat().length,dailyLimit)
 await click(all('actions')[0].children[0])
 await fire(all('zone manual')[0],'click',{detail:0,button:0})
 assert.equal(snapshot().rows.flat().length,dailyLimit)
 await fire(all('hit')[0],'click',{detail:0,button:0})
 await fire(all('stars')[0],'keydown',{key:'Home'})
 await fire(all('stars')[0],'keydown',{key:'ArrowRight'})
 assert.equal(snapshot().rows[0][0].rating,1.5)
 await click(by('Закрыть'))
 const before=snapshot()
 root=doc.body.appendChild(doc.createElement('div'))
 vm.runInNewContext(scripts.at(-1)[1],ctx)
 await settle();waitFrame()
 assert.equal(all('hit').length,dailyLimit)
 assert.deepEqual(snapshot(),before)
 dateOffset=86400000
 events.focus();await settle()
 assert.equal(snapshot().dailyCount,0)
 await catalog()
 await confirmPlacement(all('result')[dailyLimit+2].children[2])
 assert.equal(snapshot().dailyCount,1)
 assert.equal(snapshot().rows.flat().length,dailyLimit+1)
 assert.equal(snapshot().rows[0][0].rating,1.5)
 // A lower limit must not invalidate a previously valid daily count.
 const saved=JSON.parse(store['runout.collection.6'])
 saved.dailyCount=17
 store['runout.collection.6']=JSON.stringify(saved)
 async function remount(){
   root=doc.body.appendChild(doc.createElement('div'))
   vm.runInNewContext(scripts.at(-1)[1],ctx)
   await settle();waitFrame()
 }
 await remount()
 assert.equal(snapshot().dailyCount,17)
 assert.equal(all('hit').length,dailyLimit+1)
 await catalog()
 assert.equal(all('searchQuota low')[0].textContent,'Лимит новых альбомов исчерпан')
 await confirmPlacement(all('result')[dailyLimit+3].children[2])
 assert.equal(snapshot().dailyCount,17)
 events.keydown?.({key:'Escape',preventDefault(){}});await settle()
 // Failed writes roll back the action. Do not claim it remains until reload.
 const stable=store['runout.collection.6']
 await fire(all('hit')[0],'click',{detail:0,button:0})
 for(const name of ['QuotaExceededError','SecurityError']){
   writeError=Object.assign(Error('denied'),{name})
   if(!by('Удалить альбом полностью?'))await click(by('Удалить из коллекции'))
   await click(by('Удалить альбом полностью?'))
   assert.equal(store['runout.collection.6'],stable)
   assert.ok(all('warning')[0].textContent.includes(name==='QuotaExceededError'?'нет свободного места':'Не удалось записать'))
   assert.match(all('warning')[0].textContent,/не применены/)
   assert.doesNotMatch(all('warning')[0].textContent,/только до перезагрузки/)
 }
 writeError=null
 if(!by('Удалить альбом полностью?'))await click(by('Удалить из коллекции'))
 await click(by('Удалить альбом полностью?'))
 assert.equal(snapshot().rows.flat().length,dailyLimit)
 assert.equal(snapshot().dailyCount,17)
 assert.ok(!all('warning').some(n=>n.textContent.includes('не применены')))
 await click(all('notice')[0].children.find(c=>c.tagName==='BUTTON'))
 assert.equal(snapshot().rows.flat().length,dailyLimit+1)
 // An unreadable snapshot is a different case: session-only changes are permitted.
 store['runout.collection.6']='invalid json'
 await remount()
 assert.match(all('warning')[0].textContent,/Изменения только до перезагрузки/)
 assert.equal(store['runout.collection.6'],'invalid json')
 console.log('Safety: lowered limit, failed writes, retry and blocked storage OK')

 // B1: start from a valid Beta 1.6 save, with no allowance left.
 const {albums}=await import('../src/albums.js')
 const {localDay}=await import('../src/collection.js')
 const kid=albums[5],unplaced=albums[4],source={id:kid.id,uid:'qa-source',format:'LP',face:false}
 const b1={version:6,rows:[[source],[],[],[],[],[],[{id:unplaced.id,uid:'qa-flower',format:'LP',face:false}],[],[]],page:0,
   records:[{id:kid.id,editionId:'original',addedAt:null,rating:4.5,note:'shared note'},
     {id:unplaced.id,editionId:null,addedAt:null}],
   dailyCount:10,limitDate:localDay(new ctx.Date()),unlockedShelves:3}
 store['runout.collection.6']=JSON.stringify(b1)
 await remount()
 const search=async()=>{await click(by('Открыть поиск')||by('Добавить первый альбом'));await click(by('Показать каталог'))}
 const esc=async()=>{events.keydown?.({key:'Escape',preventDefault(){}});await settle()}
 await search()
 assert.ok(by('Уже в коллекции · показать Kid A'))
 assert.ok(!by('Добавить Kid A'))
 await esc()
 await navigate(2)
 await search()
 assert.ok(by('Добавить Kid A'))
 assert.ok(all('result')[5].children[1].children[1].textContent.includes('В библиотеке'))
 await confirmPlacement(by('Добавить Illmatic')) // new album blocked
 assert.equal(snapshot().records.length,2)
 await closeCard()
 await search()
 const noCopy=snapshot()
 await openCard(by('Добавить Kid A'))
 await closeCard()
 assert.deepEqual(snapshot(),noCopy)
 await search()
 await openCard(by('Добавить Kid A'))
 assert.equal(Number(all('stars')[0].attributes['aria-valuenow']),4.5)
 await click(all('versions')[0].children[1])
 const stableCopy=store['runout.collection.6']
 writeError=Object.assign(Error('denied'),{name:'QuotaExceededError'})
 await click(all('primary')[0])
 assert.equal(store['runout.collection.6'],stableCopy)
 assert.match(all('warning')[0].textContent,/не применены/)
 writeError=null
 await click(all('primary')[0]);waitFrame()
 let placed=snapshot()
 assert.equal(placed.rows[5][0].format,'CD')
 assert.notEqual(placed.rows[5][0].uid,source.uid)
 assert.equal(placed.rows[0][0].uid,source.uid)
 assert.equal(placed.dailyCount,10)
 assert.equal(placed.records.length,2)
 await search()
 assert.ok(by('Уже в коллекции · показать Kid A'))
 assert.ok(!by('Добавить Kid A'))
 await esc()
 await fire(all('hit')[0],'click',{detail:0,button:0})
 await fire(all('stars')[0],'keydown',{key:'End'})
 await click(all('versions')[0].children[2])
 await click(all('primary')[0])
 placed=snapshot()
 assert.equal(placed.rows[5][0].format,'Кассета')
 assert.equal(placed.rows[0][0].format,'LP')
 assert.equal(placed.rows[0][0].rating,5)
 assert.equal(placed.rows[5][0].note,'shared note')
 await fire(all('hit')[0],'click',{detail:0,button:0})
 await click(by('Удалить экземпляр'))
 assert.equal(snapshot().rows[5].length,0)
 assert.equal(snapshot().rows[0][0].uid,source.uid)
 await click(all('notice')[0].children.find(c=>c.tagName==='BUTTON'))
 assert.equal(snapshot().rows[5][0].uid,placed.rows[5][0].uid)
 await navigate(3)
 await search()
 await click(all('text')[5]);await click(all('actions')[0].children[0])
 assert.equal(all('zone manual').length,2)
 await esc()
 assert.ok(!snapshot().rows[6].some(i=>i.id===kid.id))
 await search();await click(all('text')[5]);await click(all('actions')[0].children[0])
 assert.ok('disabled' in title().attributes)
 assert.ok(!by('Название шкафа'))
 await navigate(2)
 assert.equal(all('placementFormats glass').length,0)
 assert.ok(!snapshot().rows[6].some(i=>i.id===kid.id))
 await navigate(3)
 await search();await click(all('text')[5]);await click(all('actions')[0].children[0])
 await fire(all('zone manual')[1],'click',{button:0,detail:0})
 assert.equal(snapshot().rows[7][0].id,kid.id)
 assert.equal(snapshot().dailyCount,10)
 await search()
 await click(all('tabs')[0].children[1])
 assert.ok(!by('Добавить '+unplaced.title))
 assert.ok(by('Показать '+unplaced.title))
 assert.ok(by('Расположения · Kid A'))
 assert.equal(all('mineResult').length,2)
 await click(by('Расположения · Kid A'))
 assert.equal(all('mineLocation').length,3)
 const beforeSwitch=snapshot()
 writeError=Object.assign(Error('denied'),{name:'QuotaExceededError'})
 await click(by('Шкаф 2 · Кассета · Стол'))
 assert.deepEqual(snapshot(),beforeSwitch)
 assert.equal(all('detail').length,0)
 assert.equal(all('mineLocation').length,3)
 writeError=null
 await click(by('Шкаф 2 · Кассета · Стол'));waitFrame()
 assert.equal(snapshot().page,1)
 assert.equal(all('detail')[0].attributes['aria-label'],kid.title)
 assert.equal(selectedFormat(),'Кассета')
 assert.equal(all('stars')[0].attributes['aria-valuenow'],'5')
 assert.equal(all('noteToggle')[0].children[0].textContent,'shared note')
 assert.ok(by('Удалить экземпляр'))
 await closeCard()
 assert.deepEqual(snapshot().rows,beforeSwitch.rows)
 await search();await click(all('tabs')[0].children[1])
 await click(by('Показать '+unplaced.title));waitFrame()
 assert.equal(snapshot().page,2)
 assert.equal(all('detail')[0].attributes['aria-label'],unplaced.title)
 assert.equal(selectedFormat(),'Винил')
 await closeCard()
 assert.equal(snapshot().records.length,2)
 assert.equal(snapshot().rows.flat().length,4)
 assert.equal(snapshot().dailyCount,10)
 const savedB1=snapshot()
 await remount()
 assert.deepEqual(snapshot(),savedB1)

 // Copy requires confirmation. A subsequent physical move preserves the UID.
 await navigate(1)
 await search()
 const repeated=by('Добавить '+unplaced.title)
 await blockedDrag(all('preview')[4])
 await openCard(all('preview')[4])
 await manual()
 await move(by('Перетащить носитель'),650,700)
 const flower=snapshot().rows[1].find(i=>i.id===unplaced.id)
 assert.ok(flower)
 assert.notEqual(flower.uid,savedB1.rows[6].find(i=>i.id===unplaced.id).uid)
 await fire(repeated,'click',{button:0,detail:1});waitFrame()
 assert.equal(snapshot().rows.flat().filter(i=>i.id===unplaced.id).length,2)
 await fire(by(unplaced.artist+' — '+unplaced.title+' · Винил'),'click',{button:0,detail:0})
 await click(all('actions')[0].children[0])
 await navigate(2)
 await fire(by('Поставить на полку 1'),'click',{detail:0,button:0})
 assert.equal(snapshot().rows[1].length,0)
 assert.equal(snapshot().rows[3][0].uid,flower.uid)
 assert.equal(snapshot().rows.flat().filter(i=>i.id===unplaced.id).length,2)
 assert.equal(snapshot().dailyCount,10)
 console.log('B1: contextual search, zero quota, copy, shared metadata, independent format, failed write, undo, cancel, navigation, blocked draft drag, repeat and cross-cabinet move OK')

 // Cabinet organization: editorial controls are independent of physical data.
 const beforeName=snapshot(),currentPage=beforeName.page
 const edit=async()=>{
   await click(title())
   assert.equal(doc.activeElement,field())
   assert.equal(field().value,'')
   assert.equal(field().attributes.placeholder,undefined)
 }
 const field=()=>by('Название шкафа')
 const inputName=async value=>{
   Object.getOwnPropertyDescriptor(Element.prototype,'value').set.call(field(),value)
   await fire(field(),'input')
 }
 const outside=async target=>{
   for(const fn of doc.events.pointerdown||[])fn({target})
   await settle()
 }
 const finish=async key=>{
   const input=field(),n=writes
   await fire(input,'keydown',{key})
   await fire(input,'focusout')
   assert.equal(writes-n,key==='Enter'&&input.value.trim()?1:0)
   assert.equal(doc.activeElement,title())
   assert.equal(doc.events.pointerdown.length,0)
 }
 await edit()
 await inputName(' Любимое ')
 await finish('Enter')
 assert.equal(snapshot().cabinetNames[currentPage],'Любимое')
 assert.deepEqual(snapshot().rows,beforeName.rows)
 assert.equal(snapshot().dailyCount,beforeName.dailyCount)
 await edit();await inputName('Отменить');await finish('Escape')
 assert.equal(snapshot().cabinetNames[currentPage],'Любимое')
 assert.ok(!field())
 for(const value of ['','   ']){
   await edit();await inputName(value);await finish('Enter')
   assert.equal(snapshot().cabinetNames[currentPage],'Любимое')
 }
 await edit();await inputName('Черновик');await inputName('После blur')
 await fire(field(),'focusout')
 assert.equal(snapshot().cabinetNames[currentPage],'После blur')
 await edit();await inputName('Имя\n')
 assert.equal(field().attributes['aria-invalid'],'true')
 assert.equal(all('cabinetNameError')[0].attributes.role,'alert')
 await fire(field(),'keydown',{key:'Enter'})
 assert.equal(snapshot().cabinetNames[currentPage],'После blur')
 await inputName('Музыка')
 await fire(field(),'keydown',{key:'Enter',isComposing:true})
 assert.ok(field())
 await inputName('Любимое')
 const previous=by('Предыдущий шкаф'),oldField=field(),count=writes
 await outside(previous);await fire(oldField,'focusout')
 assert.equal(writes,count+1)
 assert.notEqual(doc.activeElement,title())
 await click(previous);waitFrame()
 assert.equal(snapshot().page,0)
 assert.ok(!field())
 assert.equal(snapshot().cabinetNames[currentPage],'Любимое')
 assert.ok(!snapshot().cabinetNames[0])
 await edit();await inputName('Любимое')
 writeError=Object.assign(Error('denied'),{name:'QuotaExceededError'})
 await fire(field(),'keydown',{key:'Enter'})
 assert.ok(field())
 assert.equal(field().attributes['aria-invalid'],'true')
 assert.ok(!snapshot().cabinetNames[0])
 assert.match(all('warning')[0].textContent,/не применены/)
 writeError=null
 await finish('Enter')
 assert.equal(snapshot().cabinetNames[0],'Любимое')
 await remount()
 assert.equal(snapshot().cabinetNames[0],'Любимое')
 assert.equal(title().textContent,'Любимое')
 await edit();await inputName('Не сохранять при размонтировании')
 await click(by('Открыть поиск'))
 assert.equal(doc.events.pointerdown.length,0)
 assert.equal(snapshot().cabinetNames[0],'Любимое')
 await esc()
 await search();await click(all('tabs')[0].children[1])
 assert.equal(all('mineResult').length,2)
 assert.ok(by('Фильтр по шкафу'));assert.ok(by('Сортировка альбомов'))
 const filter=by('Фильтр по шкафу')
 const choose=async (button,index)=>{
   await click(button)
   const options=all('runout-filter-option')
   assert.equal(all('runout-filter-menu').length,1)
   const name=options[index].children[0].textContent
   await click(options[index])
   assert.equal(button.attributes.title,name)
   assert.equal(button.attributes['aria-expanded'],'false')
   assert.equal(doc.activeElement,button)
 }
 const menu=all('matches glass')[0],query=by('Поиск'),sort=by('Сортировка альбомов')
 const beforeNav=snapshot()
 const step=async (label,page)=>{
   await click(by(label))
   assert.equal(snapshot().page,page)
   assert.equal(all('matches glass')[0],menu)
   assert.equal(by('Фильтр по шкафу'),filter)
   assert.equal(snapshot().dailyCount,beforeNav.dailyCount)
   assert.deepEqual(snapshot().rows,beforeNav.rows)
 }
 assert.equal(by('Предыдущий шкаф'),undefined)
 await step('Следующий шкаф',1)
 assert.equal(filter.attributes.title,'Все шкафы')
 await step('Предыдущий шкаф',0)
 await choose(filter,1)
 await choose(sort,2)
 Object.getOwnPropertyDescriptor(Element.prototype,'value').set.call(query,'Kid')
 await fire(query,'input')
 writeError=Object.assign(Error('denied'),{name:'QuotaExceededError'})
 await step('Следующий шкаф',0)
 assert.equal(filter.attributes.title,'Любимое · Шкаф 1')
 writeError=null
 await step('Следующий шкаф',1)
 assert.equal(filter.attributes.title,'Любимое · Шкаф 2')
 assert.equal(all('mineResult').length,1)
 await step('Следующий шкаф',2)
 assert.equal(by('Следующий шкаф'),undefined)
 assert.ok(by('Добавить шкаф'))
 assert.equal(filter.attributes.title,'Шкаф 3')
 assert.equal(sort.attributes.title,'По исполнителю')
 assert.equal(query.value,'Kid')
 await step('Предыдущий шкаф',1)
 await step('Предыдущий шкаф',0)
 Object.getOwnPropertyDescriptor(Element.prototype,'value').set.call(query,'')
 await fire(query,'input')
 await choose(filter,2)
 assert.equal(snapshot().page,0)
 assert.equal(all('mineResult').length,2)
 assert.ok(!by('Расположения · Kid A'))
 for(const value of ['date','artist','title','year','rating','position']){
   const sorts=(await import('../src/cabinetOrganization.js')).mineSorts
   await choose(sort,sorts.findIndex(([id])=>id===value))
   assert.equal(sort.attributes.title,sorts.find(([id])=>id===value)[1])
   assert.equal(snapshot().dailyCount,10)
   assert.equal(snapshot().page,0)
 }
 await click(by('Показать Kid A'));waitFrame()
 assert.equal(snapshot().page,1)
 assert.equal(all('detail')[0].attributes['aria-label'],kid.title)
 assert.equal(selectedFormat(),snapshot().rows[5][0].format)
 await closeCard()
 assert.equal(all('detail').length,0)
 console.log('Cabinet organization: rename, cancel, failure, reload, same names, filter, six sorts and UID navigation OK')
 // Start from an empty collection on the same day. Only the inspector or
 // a successful manual placement may change persisted data.
 delete store['runout.collection.6']
 await remount()
 const emptyState=snapshot()
 const solange=albums.find(a=>a.artist==='Solange')
 const startAlbum=async a=>{
   await search()
   await openCard(by('Добавить '+a.title))
   assert.equal(all('detail')[0].attributes['aria-label'],a.title)
 }
 const setInput=async (input,value)=>{
   Object.getOwnPropertyDescriptor(Element.prototype,'value').set.call(input,value)
   await fire(input,'input')
 }
 const setPersonal=async()=>{
   await fire(all('stars')[0],'keydown',{key:'End'})
   await click(all('noteToggle')[0])
   await setInput(by('Заметка'),'Проверка черновика')
 }
 const medium=async i=>click(all('versions')[0].children[i])
 await startAlbum(solange)
 assert.equal(selectedFormat(),'Винил')
 await medium(1)
 assert.equal(selectedFormat(),'CD')
 await medium(2)
 assert.equal(selectedFormat(),'Кассета')
 await setPersonal()
 assert.deepEqual(snapshot(),emptyState)
 await closeCard()
 assert.deepEqual(snapshot(),emptyState)
 await search()
 await setInput(by('Поиск'),'Solange')
 await fire(by('Поиск'),'keydown',{key:'Enter'})
 assert.equal(all('detail')[0].attributes['aria-label'],solange.title)
 assert.equal(all('stars')[0].attributes['aria-valuetext'],'Без оценки')
 assert.equal(all('noteToggle')[0].children[0].textContent,'Добавить заметку')
 await click(all('detail')[0])
 assert.deepEqual(snapshot(),emptyState)
 await search()
 await choose(by('Формат при добавлении'),2)
 const thumbnail=by('Открыть '+solange.title)
 const touch={...data,pointerType:'touch'}
 await fire(thumbnail,'pointerdown',touch)
 events.pointerup(touch);await settle()
 assert.equal(all('detail').length,0)
 await openCard(thumbnail)
 assert.equal(selectedFormat(),'CD')
 await manual()
 const onDesk={...data,clientX:1600,clientY:1010}
 await fire(by('Положить на стол'),'pointermove',onDesk)
 assert.equal(all('insert').length,1)
 assert.deepEqual(snapshot(),emptyState)
 await esc()
 assert.deepEqual(snapshot(),emptyState)
 await startAlbum(solange)
 await setPersonal()
 writeError=Object.assign(Error('denied'),{name:'QuotaExceededError'})
 await click(all('primary')[0])
 assert.deepEqual(snapshot(),emptyState)
 assert.match(all('warning')[0].textContent,/не применены/)
 writeError=null
 const confirm=all('primary')[0]
 await Promise.all([click(confirm),click(confirm)])
 waitFrame()
 const cd=snapshot()
 assert.equal(cd.records.length,1)
 assert.equal(cd.rows.flat().length,1)
 assert.equal(cd.rows[2][0].id,solange.id)
 assert.equal(cd.rows[2][0].format,'CD')
 assert.equal(cd.records[0].note,'Проверка черновика')
 assert.equal(cd.records[0].rating,5)
 assert.equal(cd.dailyCount,1)
 await search()
 await openCard(by('Уже в коллекции · показать '+solange.title))
 assert.equal(selectedFormat(),'CD')
 assert.equal(all('noteToggle')[0].children[0].textContent,cd.records[0].note)
 assert.equal(all('stars')[0].attributes['aria-valuenow'],'5')
 await closeCard()
 assert.deepEqual(snapshot(),cd)
 await startAlbum(kid)
 await setPersonal()
 await manual()
 await medium(2)
 const handle=by('Перетащить носитель')
 await fire(handle,'pointerdown',data)
 events.pointermove(data);await settle()
 events.pointerup({...data,clientX:10,clientY:20});await settle()
 assert.ok(by('Перетащить носитель'))
 assert.deepEqual(snapshot(),cd)
 await move(by('Перетащить носитель'),onDesk.clientX,onDesk.clientY)
 const tape=snapshot()
 assert.equal(tape.records.length,2)
 assert.equal(tape.rows.flat().length,2)
 const cassette=tape.rows[2].find(i=>i.id===kid.id)
 assert.equal(cassette.format,'Кассета')
 assert.equal(cassette.slot,25)
 assert.equal(cassette.rating,5)
 assert.equal(cassette.note,'Проверка черновика')
 assert.equal(tape.dailyCount,2)
 await startAlbum(unplaced)
 await manual()
 await fire(by('Перетащить носитель'),'pointerdown',touch)
 events.pointermove({...onDesk,pointerType:'touch'});await settle()
 events.pointercancel(touch);await settle()
 events.pointerup(onDesk);await settle()
 assert.deepEqual(snapshot(),tape)
 await startAlbum(unplaced)
 await manual()
 writeError=Object.assign(Error('denied'),{name:'QuotaExceededError'})
 await fire(by('Положить на стол'),'click',{...onDesk,detail:1})
 writeError=null
 assert.deepEqual(snapshot(),tape)
 // A placement started before midnight belongs to the day of confirmation.
 await startAlbum(unplaced)
 await manual()
 dateOffset+=86400000
 await fire(by('Положить на стол'),'click',{...onDesk,pointerType:'touch',detail:1})
 const nextDay=snapshot()
 assert.notEqual(nextDay.limitDate,tape.limitDate)
 assert.equal(nextDay.dailyCount,1)
 assert.equal(nextDay.records.length,3)
 assert.equal(nextDay.rows.flat().length,3)
 const cdCopy=nextDay.rows[2].find(i=>i.id===unplaced.id)
 assert.equal(cdCopy.format,'CD')
 assert.equal(cdCopy.slot,25)
 // Unlike a draft, an owned thumbnail can still move the real item.
 await search()
 await move(by('Открыть '+unplaced.title),1200,1010)
 const moved=snapshot()
 assert.equal(moved.dailyCount,1)
 assert.equal(moved.rows.flat().length,3)
 assert.deepEqual(moved.records,nextDay.records)
 assert.notEqual(moved.rows[2].find(i=>i.uid===cdCopy.uid).slot,cdCopy.slot)
 console.log('Placement: Solange, draft metadata, Enter, touch, cancellation, double confirmation, CD and cassette slot OK')
 console.log('React actions and remount OK')
 process.exit(0)
}
test().catch(e=>{console.error(e);process.exit(1)})
