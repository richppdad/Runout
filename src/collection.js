import {rack,desk} from './Dimensions.js'
import {albums} from './albums.js'

export const catalog = new Map(albums.map(a=>[a.id,a]))
export const resource=path=>typeof __RUNOUT_ASSETS__==='undefined'?'./'+path:__RUNOUT_ASSETS__[path]
export const cover = a => resource('covers/'+a.id+'.jpg')
export const material = file => resource('materials/'+file+'.webp')
export const sizes = {LP:[315,315,3],CD:[142,125,10.4],'Кассета':[100.4,63.1,12]}
export const formats = Object.keys(sizes)
export const width=rack.width, span=width-2*rack.sideInset, pitch=rack.pitch, headroom=rack.clearance, smallY=desk.height
export const empty=()=>[[],[],[]]
export const key='runout.collection.6'
export const unplacedBackupKey=key+'.backup.unplaced'
export const cabinetNamesBackupKey=key+'.backup.names'
export const smallRow=r=>r%3===2
export const pageOf=r=>Math.floor(r/3)
export const footprint = i => i.face?sizes[i.format][0]+rack.faceGap:sizes[i.format][2]+rack.spineGap
export const used=row=>row.reduce((n,i)=>n+footprint(i),0)
export const pageCount=rows=>Math.ceil(rows.length/3)
export const clamp=(v,min,max)=>Math.min(max,Math.max(min,v))
export const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zа-я0-9]+/gi,' ').trim()
export function matches(a,query){
  const target=normalize([a.title,a.artist,a.year,a.genre].join(' '))
  return normalize(query).split(' ').every(part=>target.includes(part))
}
// Deterministic differences. Moving a sleeve does not regenerate its surface or thickness.
function seed(id){
  let n=5381
  for(const c of id)n=((n*33)^c.charCodeAt(0))>>>0
  n=Math.imul(n^(n>>>16),0x7feb352d)
  return ((n^(n>>>15))>>>0)/4294967296
}
export const deskSize=desk.columns*desk.rows, columns=desk.columns, deskDepth=desk.depth, deskAngle=desk.angle
export const columnX=slot=>(slot%columns-(columns-1)/2)*desk.cell
export const alongDesk=slot=>desk.centre+((desk.rows-1)/2-Math.floor(slot/columns))*desk.step
const goals=[15,35,60,100,150]
export const goal=n=>goals[n-1]??150+50*(n-goals.length)
export function progress(rows){
  const placed=new Set()
  for(const row of rows)for(const item of row)placed.add(item.id)
  return placed.size
}

// Slot numbers stay fixed across reordering, even with gaps on the tabletop.
// The tail is a queue under the desk. Removing a case promotes the first waiter.
function seat(row){
  const occupied=new Set(),waiting=[]
  const seated=row.map(i=>{
    if(Number.isInteger(i.slot)&&i.slot>=0&&i.slot<deskSize&&!occupied.has(i.slot)){
      occupied.add(i.slot)
      return i
    }
    waiting.push(i)
    return null
  }).filter(Boolean)
  let free=0
  for(const item of waiting){
    while(occupied.has(free))free++
    seated.push({...item,slot:free<deskSize?free++:undefined})
  }
  return seated.sort((a,b)=>(a.slot??deskSize)-(b.slot??deskSize))
}
export function layout(row){
  if(row[0]&&row[0].format!=='LP')return row.slice(0,deskSize).map((item,index)=>{
    const [w,h,d]=sizes[item.format],slot=item.slot??index
    return {item,index,w,h,d,x:columnX(slot),along:alongDesk(slot),shift:0,small:true,step:desk.cell}
  })
  // Set the bottom edge against the board. The next spine leans until the
  // upper edge reaches its neighbour, accounting for the projected thickness.
  let x=-span/2,remaining=used(row),shift=0
  return row.map((item,index)=>{
    const [w,h,t]=sizes[item.format],step=footprint(item)
    if(item.face)x=clamp((item.anchor??-span/2)-step/2,x,span/2-remaining)
    const noise=seed(item.uid),depth=seed(item.uid+'z')
    if(item.face)shift=0
    else if(index===0)shift=x+width/2+.055
    else if(row[index-1].face)shift=10.92
    else shift+=Math.max(0,step-t/Math.sqrt(1-(shift/h)**2)-.014-.034*noise)
    shift=Math.min(shift,h*.15)
    const height=item.face?h:h-2.3*seed(item.uid+'h')
    const slot={item,x:x+step/2,w:item.face?w:t,h:height,d:item.face?t:w,step,index,
      small:false,shift:shift*height/h,inset:rack.inset+depth*rack.depthVariation+noise*rack.jitter}
    x+=step;remaining-=step
    return slot
  })
}
export function locate(rows,uid){
  for(let r=0;r<rows.length;r++){
    const at=rows[r].findIndex(i=>i.uid===uid)
    if(at!==-1)return {r,at,item:rows[r][at]}
  }
  return null
}
export function without(rows,uid){
  return rows.map((row,r)=>{
    if(!row.some(i=>i.uid===uid))return row
    const rest=row.filter(i=>i.uid!==uid)
    return smallRow(r)?seat(rest):rest
  })
}
function occupied(rows,id,page,except){
  for(let r=page*3;r<page*3+3;r++)
    if(rows[r]?.some(i=>i.id===id&&i.uid!==except))return true
  return false
}
export function place(rows,item,r,at=Infinity,allowTurn=false){
  if(!Number.isInteger(r)||r<0||r>rows.length+2||smallRow(r)!==(item.format!=='LP'))return null
  if(occupied(rows,item.id,pageOf(r),item.uid))return null
  return placePrepared(without(rows,item.uid),item,r,at,allowTurn)
}
// The planner has already removed the source placement.
function placePrepared(rows,item,r,at=Infinity,allowTurn=false){
  const next=rows.slice()
  if(next.length<=r)next.push(...empty())
  const row=next[r]
  if(smallRow(r)){
    const slot=Number.isInteger(at)&&at>=0&&at<deskSize?at:undefined
    const incoming={...item,face:true,slot}
    delete incoming.anchor
    // Give the chosen slot priority over its former occupant.
    next[r]=seat(slot===undefined?[...row,incoming]:[incoming,...row])
    const pos=next[r].findIndex(i=>i.uid===item.uid)
    return {rows:next,r,at:pos,item:next[r][pos]}
  }
  const free=span-used(row)
  if(allowTurn&&footprint(item)>free)item={...item,face:false}
  if(footprint(item)>free+1e-6)return null
  const pos=clamp(at,0,row.length)
  next[r]=row.slice()
  next[r].splice(pos,0,item)
  return {rows:next,r,at:pos,item}
}
export function automatic(rows,item,preferred=0){
  // New copies require an explicit cabinet. Automatic conversion may move
  // an existing object, but cannot displace another copy of this work.
  const moving=locate(rows,item.uid)
  if(!moving&&rows.some(row=>row.some(i=>i.id===item.id)))return null
  const prepared=without(rows,item.uid)
  for(let n=0;n<rows.length;n++){
    const r=(n+preferred*3)%rows.length
    if(!Number.isInteger(r)||r<0||smallRow(r)!==(item.format!=='LP'))continue
    if(moving&&occupied(prepared,item.id,pageOf(r)))continue
    const result=placePrepared(prepared,item,r)
    if(result)return result
  }
  if(moving)return null
  const r=rows.length+(item.format==='LP'?0:2)
  return smallRow(r)===(item.format!=='LP')?placePrepared(prepared,item,r):null
}
export function insertion(rows,item,r,x){
  if(smallRow(r))return place(rows,item,r,x)
  const row=(rows[r]||[]).filter(i=>i.uid!==item.uid)
  const cells=layout(row), index=cells.findIndex(s=>x<s.x)
  const i=index<0?row.length:index
  const prev=cells[i-1], next=cells[i]
  const near=prev&&x-prev.x<(prev.step+footprint(item))/2+22
  const anchor=near||!item.face?undefined:Math.min(x,(next?.x??Infinity)-(next?.step??0)/2-footprint(item)/2)
  return place(rows,{...item,anchor},r,i)
}
export function fresh(a,format=a.format,existing){
  if(existing){
    const {uid,id,rating,note}=existing
    return {uid,id,rating,note,format,face:format!=='LP'}
  }
  return {uid:globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),id:a.id,format,face:format!=='LP'}
}

export const cabinetNameLimit=30
const invalidName=/[\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null
const nameSegments=value=>segmenter?Array.from(segmenter.segment(value),part=>part.segment):
  value.match(/(?:[^\p{M}]\p{M}*|\p{M}+)/gu)||[]
export function cabinetInput(value){
  if(typeof value!=='string'||invalidName.test(value))return null
  return nameSegments(value).slice(0,cabinetNameLimit).join('')
}
function validCabinetName(value){
  return typeof value==='string'&&cabinetInput(value)===value
}
export const cabinetDefault=page=>'Шкаф '+(page+1)
export const cabinetTitle=(names,page)=>names?.[page]||cabinetDefault(page)
export const cabinetLabel=(names,page)=>names?.[page]&&names[page]!==cabinetDefault(page)?names[page]+' · '+cabinetDefault(page):cabinetDefault(page)

function decodeNames(value,pages){
  if(value===undefined)return {names:undefined,damaged:false}
  if(!value||typeof value!=='object'||Array.isArray(value))return {damaged:true}
  const names={}
  let damaged=false
  for(const [id,name] of Object.entries(value)){
    const page=Number(id)
    if(!Number.isInteger(page)||page<0||page>=pages||String(page)!==id||
      !validCabinetName(name)||!name||name.trim()!==name){damaged=true;continue}
    names[id]=name
  }
  return {names:Object.keys(names).length?names:undefined,damaged}
}

export const dailyLimit=10
export const noteLimit=10
export const words=s=>s.match(/\S+/gu)?.length||0
const validRating=v=>v==null||Number.isFinite(v)&&v>=1&&v<=5&&Number.isInteger(v*2)
const validNote=v=>v===undefined||typeof v==='string'&&words(v)<=noteLimit
export const localDay=(date=new Date())=>[date.getFullYear(),date.getMonth()+1,date.getDate()].map(n=>String(n).padStart(2,'0')).join('-')
export const initial=(day=localDay())=>({records:new Map(),rows:empty(),page:0,unlockedShelves:1,limitExhausted:false,dailyCount:0,limitDate:day})
const roll=(s,day)=>s.limitDate===day?s:{...s,limitDate:day,dailyCount:0,limitExhausted:false}
const reason=(day,blocked)=>({...initial(day),blocked})
const identifier=v=>typeof v==='string'&&v.trim().length>0
const nullableId=v=>v===null||identifier(v)
const validDay=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&
  Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v
// A stored count may exceed a newer, lower daily limit.
const validCount=n=>Number.isSafeInteger(n)&&n>=0
const validSlot=n=>Number.isInteger(n)&&n>=0&&n<deskSize
const validRecord=i=>catalog.has(i?.id)&&nullableId(i.editionId)&&
  (i.addedAt===null||Number.isSafeInteger(i.addedAt)&&i.addedAt>=0&&i.addedAt<=8640000000000000)&&
  validRating(i.rating)&&validNote(i.note)

export function lookup({records,rows},id){
  const record=records.get(id)
  if(!record)return null
  const placements=[]
  rows.forEach((row,r)=>row.forEach((item,at)=>{
    if(item.id===id)placements.push({r,at,item})
  }))
  return {record,placements}
}

// V6 never repairs ambiguous input. An invalid primary key blocks writes,
// even when an older, apparently healthy snapshot is still present.
function decode(data,day){
  const {records:list,rows,page,unlockedShelves,limitDate,dailyCount}=data
  if(data.version!==6||!Array.isArray(list)||!Array.isArray(rows)||!rows.length||
    rows.length%3||unlockedShelves!==pageCount(rows)||!Number.isInteger(page)||page<0||
    page>=unlockedShelves||!validDay(limitDate)||!validCount(dailyCount))return reason(day,'invalid')
  const records=new Map(),uids=new Set(),works=new Set(),placed=new Set()
  for(const entry of list){
    if(!validRecord(entry)||records.has(entry.id)||'format' in entry||'uid' in entry)return reason(day,'invalid')
    records.set(entry.id,entry)
  }
  for(const [r,row] of rows.entries()){
    if(!Array.isArray(row))return reason(day,'invalid')
    if(r%3===0)works.clear()
    let slot=-1
    for(const [index,i] of row.entries()){
      if(!identifier(i?.uid)||uids.has(i.uid)||!records.has(i.id)||works.has(i.id)||
        !formats.includes(i.format)||typeof i.face!=='boolean'||smallRow(r)!==(i.format!=='LP')||
        'rating' in i||'note' in i||'addedAt' in i||'editionId' in i)return reason(day,'invalid')
      if(smallRow(r)){
        if(!i.face||'anchor' in i||(index<deskSize?(!validSlot(i.slot)||i.slot<=slot):'slot' in i))return reason(day,'invalid')
        if(index>=deskSize)i.slot=undefined
        slot=i.slot
      }else if('slot' in i||'anchor' in i&&!Number.isFinite(i.anchor))return reason(day,'invalid')
      uids.add(i.uid);works.add(i.id);placed.add(i.id)
    }
    if(!smallRow(r)&&used(row)>span+.0001)return reason(day,'invalid')
  }
  const unplaced=records.size!==placed.size
  if(unplaced)for(const id of records.keys())if(!placed.has(id))records.delete(id)
  const {names,damaged:namesDamaged}=decodeNames(data.cabinetNames,unlockedShelves)
  return {state:roll({records,rows,page,unlockedShelves,limitDate,dailyCount,limitExhausted:dailyCount>=dailyLimit,
    ...(names?{cabinetNames:names}:{})},day),unplaced,namesDamaged}
}

export function load(store,day=localDay()){
  let raw,version
  try{
    for(version of [6,5,4,3,2]){
      raw=store.getItem('runout.collection.'+version)
      if(raw!=null)break
    }
  }catch{return reason(day,'unavailable')}
  if(raw==null)return initial(day)
  let data
  try{data=JSON.parse(raw)}catch{return reason(day,'json')}
  if(!Array.isArray(data?.rows)||'version' in data&&data.version!==version)return reason(day,'invalid')
  if('schemaVersion' in data&&data.schemaVersion!==version||version<6&&'records' in data)return reason(day,'invalid')
  if(version===6){
    const decoded=decode(data,day)
    if(!decoded.state)return decoded
    const {state,unplaced,namesDamaged}=decoded
    if(unplaced||namesDamaged){
      // Preserve the exact original bytes, never overwrite a previous backup.
      // If backup cannot be written AND read back, the cleaned view is session-only.
      try{
        for(let n=0;;n++){
          const base=unplaced?unplacedBackupKey:cabinetNamesBackupKey
          const backup=n?base+'.'+n:base
          const existing=store.getItem(backup)
          if(existing===raw)break
          if(existing!==null&&existing!==undefined)continue
          store.setItem(backup,raw)
          if(store.getItem(backup)!==raw)throw Error('Backup verification failed')
          break
        }
      }catch{state.blocked='backup'}
      if(namesDamaged&&!state.blocked)state.namesRecovered=true
    }
    return state
  }
  return migrate(data,version,day)
}

function migrate(data,version,day){
  const {rows,page,dailyCount=0,limitDate=day}=data
  const records=new Map(),uids=new Set(),stride=version===2?2:3
  const next=Array.from({length:Math.max(1,Math.ceil(rows.length/stride))},empty).flat()
  const overflow=[],widths=next.map(()=>0)
  let damaged=!rows.length||rows.length%stride!==0||!Number.isInteger(page)||page<0||page>=next.length/3
  if(!validDay(limitDate)||!validCount(dailyCount)||('limitDate' in data)!==('dailyCount' in data)||
    'unlockedShelves' in data&&data.unlockedShelves!==pageCount(next))damaged=true
  rows.forEach((row,r)=>{
    if(!Array.isArray(row)){damaged=true;return}
    const slots=new Set()
    for(const i of row){
      if(!i||!identifier(i.uid)||!catalog.has(i.id)||!formats.includes(i.format)){
        damaged=true;continue
      }
      if(records.has(i.id)||uids.has(i.uid)){damaged=true;continue}
      const entry={id:i.id,editionId:null,addedAt:null}
      records.set(i.id,entry);uids.add(i.uid)
      const lp=i.format==='LP'
      const target=Math.floor(r/stride)*3+(lp?Math.min(1,r%stride):2)
      if(typeof i.face!=='boolean'||version>=4&&(target!==r||!lp&&!i.face))damaged=true
      const item={uid:i.uid,id:i.id,format:i.format,face:!lp||version!==2&&i.face===true}
      if(i.anchor!=null){
        if(!Number.isFinite(i.anchor))damaged=true
        else if(lp&&(version>=4||version===3&&item.face))item.anchor=i.anchor
      }
      if(!validRating(i.rating))damaged=true
      else if(i.rating!==undefined)entry.rating=i.rating
      if(!validNote(i.note))damaged=true
      else if(i.note!==undefined)entry.note=i.note
      if(!lp&&i.slot!==undefined){
        if(!validSlot(i.slot)||slots.has(i.slot))damaged=true
        else {item.slot=i.slot;slots.add(i.slot)}
      }
      if(lp&&widths[target]+footprint(item)>span+.0001)overflow.push(item)
      else {
        if(lp)widths[target]+=footprint(item)
        next[target].push(item)
      }
    }
  })
  if(version>=4&&overflow.length)damaged=true
  let restored=next.map((row,r)=>smallRow(r)?seat(row):row)
  for(const item of overflow)restored=automatic(restored,item).rows
  const result={records,rows:restored,page:clamp(Number.isInteger(page)?page:0,0,pageCount(restored)-1),
    dailyCount:validCount(dailyCount)&&(!validDay(limitDate)||limitDate===day)?dailyCount:0,limitDate:day}
  result.unlockedShelves=pageCount(restored)
  result.limitExhausted=result.dailyCount>=dailyLimit
  if(damaged)result.blocked='invalid'
  return result
}
export function save(store,state){
  if(state.blocked)return false
  const {records,rows,page,limitDate,dailyCount,unlockedShelves,cabinetNames}=state
  store.setItem(key,JSON.stringify({version:6,records:[...records.values()],rows,page,limitDate,dailyCount,unlockedShelves,
    ...(cabinetNames?{cabinetNames}:{})}))
  return true
}

// Rows contain physical fields only. A work ID is also its stable record key.
function physical({uid,id,format,face,anchor}){
  const item={uid,id,format,face}
  if(format==='LP'&&face&&anchor!==undefined)item.anchor=anchor
  return item
}
function target(rows,item,r,x){
  if(!Number.isInteger(r)||!rows[r])return null
  if(x===undefined)return place(rows,item,r)
  if(smallRow(r)?!validSlot(x):!Number.isFinite(x))return null
  return insertion(rows,item,r,x)
}
export function copyPlan(rows,item,action){
  const {page,r,x}=action
  if(!identifier(item.uid)||locate(rows,item.uid)||!formats.includes(item.format)||
    typeof item.face!=='boolean'||item.format!=='LP'&&!item.face)return null
  if(!Number.isInteger(page)||page<0||page>=pageCount(rows)||occupied(rows,item.id,page))return null
  item=physical(item)
  if(r!==undefined){
    if(pageOf(r)!==page)return null
    if(smallRow(r)&&x!==undefined&&rows[r]?.some(i=>i.slot===x))return null
    return target(rows,item,r,x)
  }
  if(x!==undefined)return null
  const base=page*3
  return item.format==='LP'?place(rows,item,base)||place(rows,item,base+1):place(rows,item,base+2)
}
function receipt(s,next){
  return {state:next,undo:{before:s.rows,after:next.rows,records:s.records,afterRecords:next.records}}
}

// Each command plans against the latest immutable snapshot, never a drag preview.
export function change(state,action,day=localDay()){
  const s=roll(state,day),{rows,page}=s
  const {type,item,r,x}=action
  const fail=error=>({state:s,error})
  const pages=pageCount(rows),threshold=goal(pages)
  if(type==='day'||action.cancelled)return {state:s}
  if(type==='page')return Number.isInteger(action.page)?{state:{...s,page:clamp(action.page,0,pages-1)}}:fail('stale')
  if(type==='rename'){
    const target=action.page,value=action.name
    if(!Number.isInteger(target)||target<0||target>=pages)return fail('stale')
    if(typeof value!=='string'||invalidName.test(value)||!validCabinetName(value.trim()))return fail('metadata')
    const name=value.trim()
    if(name===(s.cabinetNames?.[target]||''))return {state:s}
    const names={...s.cabinetNames}
    if(name)names[target]=name
    else delete names[target]
    const next={...s}
    if(Object.keys(names).length)next.cabinetNames=names
    else delete next.cabinetNames
    return {state:next}
  }
  if(type==='expand'){
    if(progress(rows)<threshold)return fail('locked')
    return {unlocked:true,state:{...s,rows:[...rows,...empty()],page:pages,unlockedShelves:pages+1}}
  }
  if(type==='undo'){
    const u=action.token
    if(!u||u.after!==rows||u.afterRecords!==s.records)return fail('stale')
    const restored=u.before.concat(rows.slice(u.before.length).map(()=>[]))
    return {state:{...s,records:u.records,rows:restored,page:Math.min(page,pageCount(u.before)-1)}}
  }

  const id=item?.id??action.id,entry=s.records.get(id)
  const adding=type==='add'||type==='store'
  if(type==='store'&&!item)return fail('space')
  let records=s.records
  if(adding){
    if(entry)return {...fail('duplicate'),existing:lookup(s,id)}
    if(s.dailyCount>=dailyLimit)return fail('limit')
    const {rating,note,editionId=null}=item??action
    const record={id,editionId,addedAt:Date.now()}
    if(rating!==undefined)record.rating=rating
    if(note!==undefined)record.note=note
    if(!validRecord(record))return fail('metadata')
    records=new Map(records).set(id,record)
  }else if(!entry)return fail('stale')
  const dailyCount=s.dailyCount+Number(adding)
  const next={...s,records,dailyCount,limitExhausted:dailyCount>=dailyLimit}
  const found=item&&locate(rows,item.uid)
  if(item&&!adding&&found?.item.id!==id)return fail('stale')
  if(type==='delete'){
    // A work may be deleted only through its final physical placement.
    const {placements}=lookup(s,id)
    if(placements.length!==1)return fail('stale')
    return change(s,{type:'remove',item:placements[0].item,expectedLast:true},day)
  }
  if(type==='edit'||type==='edition'){
    const updated={...entry}
    if(type==='edition'){
      if(!nullableId(action.editionId))return fail('metadata')
      if(action.reset===true&&entry.editionId!==null&&action.editionId!==entry.editionId){
        delete updated.rating
        delete updated.note
      }
      updated.editionId=action.editionId
    }else{
      if('rating' in action)updated.rating=action.rating
      if('note' in action)updated.note=action.note
    }
    if(!validRecord(updated))return fail('metadata')
    return {state:{...s,records:new Map(records).set(id,updated)}}
  }
  let plan
  if(type==='copy'){
    // UI drafts are tied to their starting cabinet; direct domain callers
    // may still explicitly copy to any unlocked cabinet.
    if(action.expectedPage!==undefined&&(action.expectedPage!==page||action.page!==page))return fail('stale')
    if(!formats.includes(action.format))return fail('space')
    if(Number.isInteger(action.page)&&action.page>=0&&action.page<pages&&occupied(rows,id,action.page))return fail('duplicate')
    const copy=action.uid===undefined?fresh({id},action.format):
      {id,uid:action.uid,format:action.format,face:action.format!=='LP'}
    if(action.face!==undefined)copy.face=action.face
    plan=copyPlan(rows,copy,action)
  }else{
    if(adding&&found)return fail('duplicate')
    if(!item||!identifier(item.uid)||!formats.includes(item.format)||typeof item.face!=='boolean'||
      item.format!=='LP'&&!item.face||item.anchor!==undefined&&!Number.isFinite(item.anchor))return fail('space')
    const candidate=physical(item)
    if(type==='remove'||type==='detach'){
      plan={rows:without(rows,item.uid),r:found.r}
      const last=!plan.rows.some(row=>row.some(i=>i.id===id))
      if(action.expectedLast!==undefined&&action.expectedLast!==last)return fail('stale')
      if(last){
        next.records=new Map(records)
        next.records.delete(id)
      }
    }else if(type==='turn'){
      if(found.item.format!=='LP'||candidate.format!=='LP')return fail('space')
      plan=place(rows,{...found.item,face:item.face},found.r,found.at)
    }else if(type==='move'||adding||type==='format'){
      if(type==='move'&&found.item.format!==item.format)return fail('space')
      if(r!==undefined)plan=target(rows,candidate,r,x)
      else if(x===undefined&&type!=='move')plan=automatic(rows,candidate,adding?page:pageOf(found.r))
    }else return fail('stale')
  }
  if(!plan)return fail('space')
  const first=adding
  const count=first?progress(plan.rows):0
  const unlocked=first&&count===threshold
  if(pageCount(plan.rows)>pages&&!unlocked)return fail('space')
  next.rows=unlocked&&pageCount(plan.rows)===pages?plan.rows.concat(empty()):plan.rows
  next.unlockedShelves=pageCount(next.rows)
  next.page=unlocked?pages:pageOf(plan.r)
  return {...receipt(s,next),unlocked,remaining:first?threshold-count:null,r:plan.r,arrival:plan.item?.uid}
}

// Publish only after the single-key write succeeds. A blocked legacy snapshot
// stays session-only, as in 1.5.3, and never overwrites unreadable storage.
export function createCollection(snapshot,store,onWarning){
  const listeners=new Set()
  function persist(next){
    if(!store||next.blocked)return true
    try{save(store,next)}
    catch(e){
      onWarning?.(e.name==='QuotaExceededError'?'quota':'write')
      return false
    }
    onWarning?.(null)
    return true
  }
  return {
    get:()=>snapshot,
    persist:()=>persist(snapshot),
    subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
    apply(action,day){
      const result=change(snapshot,action,day)
      if(result.state!==snapshot){
        if(!persist(result.state))return {state:snapshot,error:'write'}
        if(result.state.rows!==snapshot.rows)result.state.geometry=(snapshot.geometry||0)+1
        snapshot=result.state
        for(const listener of listeners)listener()
      }
      return result
    }
  }
}
