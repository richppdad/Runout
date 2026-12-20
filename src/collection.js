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
export const key='runout.collection.5'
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
const total=rows=>rows.reduce((n,row)=>n+row.length,0)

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
export function place(rows,item,r,at=Infinity,allowTurn=false){
  if(!Number.isInteger(r)||r<0||r>rows.length+2||smallRow(r)!==(item.format!=='LP'))return null
  if(rows.some(row=>row.some(i=>i.id===item.id&&i.uid!==item.uid)))return null
  return placePrepared(without(rows,item.uid),item,r,at,allowTurn)
}
// The duplicate check and removal are shared by every candidate shelf.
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
  if(rows.some(row=>row.some(i=>i.id===item.id&&i.uid!==item.uid)))return null
  const prepared=without(rows,item.uid)
  for(let n=0;n<rows.length;n++){
    const r=(n+preferred*3)%rows.length
    if(!Number.isInteger(r)||r<0||smallRow(r)!==(item.format!=='LP'))continue
    const result=placePrepared(prepared,item,r)
    if(result)return result
  }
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

export const dailyLimit=10
export const noteLimit=10
export const words=s=>s.match(/\S+/gu)?.length||0
const validRating=v=>v==null||Number.isFinite(v)&&v>=1&&v<=5&&Number.isInteger(v*2)
const validNote=v=>v===undefined||typeof v==='string'&&words(v)<=noteLimit
export const localDay=(date=new Date())=>[date.getFullYear(),date.getMonth()+1,date.getDate()].map(n=>String(n).padStart(2,'0')).join('-')
export const initial=(day=localDay())=>({rows:empty(),page:0,unlockedShelves:1,limitExhausted:false,dailyCount:0,limitDate:day})
const roll=(s,day)=>s.limitDate===day?s:{...s,limitDate:day,dailyCount:0,limitExhausted:false}
const reason=(day,blocked)=>({...initial(day),blocked})

export function load(store,day=localDay()){
  let raw,version
  try{
    for(version of [5,4,3,2]){
      raw=store.getItem('runout.collection.'+version)
      if(raw!=null)break
    }
  }catch{return reason(day,'unavailable')}
  if(raw==null)return initial(day)
  let data
  try{data=JSON.parse(raw)}catch{return reason(day,'json')}
  if(!Array.isArray(data?.rows))return reason(day,'invalid')
  const {rows,page,dailyCount=0,limitDate=day}=data
  const ids=new Set(),uids=new Set(),stride=version===2?2:3
  const next=Array.from({length:Math.max(1,Math.ceil(rows.length/stride))},empty).flat()
  const overflow=[]
  let damaged=!rows.length||rows.length%stride!==0||!Number.isInteger(page)||page<0||page>=next.length/3
  const validDay=typeof limitDate==='string'&&/^\d{4}-\d\d-\d\d$/.test(limitDate)&&
    Number.isFinite(Date.parse(limitDate))&&new Date(limitDate).toISOString().slice(0,10)===limitDate
  const validCount=Number.isInteger(dailyCount)&&dailyCount>=0&&dailyCount<=dailyLimit
  if(!validDay||!validCount||('limitDate' in data)!==('dailyCount' in data))damaged=true
  rows.forEach((row,r)=>{
    if(!Array.isArray(row)){damaged=true;return}
    for(const i of row){
      if(!i||typeof i.uid!=='string'||!i.uid||!catalog.has(i.id)||!formats.includes(i.format)){
        damaged=true;continue
      }
      if(ids.has(i.id)||uids.has(i.uid)){if(version>=4)damaged=true;continue}
      ids.add(i.id);uids.add(i.uid)
      const lp=i.format==='LP'
      const target=Math.floor(r/stride)*3+(lp?Math.min(1,r%stride):2)
      if(typeof i.face!=='boolean'||version>=4&&(target!==r||!lp&&!i.face))damaged=true
      const item={uid:i.uid,id:i.id,format:i.format,face:!lp||version!==2&&i.face===true}
      if(i.anchor!=null){
        if(!Number.isFinite(i.anchor))damaged=true
        else if(version>=4||version===3&&lp&&item.face)item.anchor=i.anchor
      }
      if(!validRating(i.rating))damaged=true
      else if(i.rating!==undefined)item.rating=i.rating
      if(!validNote(i.note))damaged=true
      else if(i.note!==undefined)item.note=i.note
      if(!lp&&Number.isInteger(i.slot))item.slot=i.slot
      if(lp&&used(next[target])+footprint(item)>span+.0001)overflow.push(item)
      else next[target].push(item)
    }
  })
  let restored=next.map((row,r)=>smallRow(r)?seat(row):row)
  for(const item of overflow)restored=automatic(restored,item).rows
  const result={rows:restored,page:clamp(Number.isInteger(page)?page:0,0,pageCount(restored)-1),
    dailyCount:validCount&&(!validDay||limitDate===day)?dailyCount:0,limitDate:day}
  result.unlockedShelves=pageCount(restored)
  result.limitExhausted=result.dailyCount>=dailyLimit
  if(damaged)result.blocked='invalid'
  return result
}
export function save(store,state){
  if(state.blocked)return false
  const {rows,page,limitDate,dailyCount}=state
  store.setItem(key,JSON.stringify({rows,page,limitDate,dailyCount,limitExhausted:dailyCount>=dailyLimit,unlockedShelves:pageCount(rows)}))
  return true
}

// A gesture carries intent, never a previously computed collection snapshot.
export function change(state,action,day=localDay()){
  const s=roll(state,day),{rows,page}=s
  const {type,item,r,x}=action
  const fail=error=>({state:s,error})
  if(type==='day')return {state:s}
  if(type==='page')return {state:{...s,page:clamp(action.page,0,pageCount(rows)-1)}}
  const pages=pageCount(rows),threshold=goal(pages)
  if(type==='expand'){
    if(total(rows)<threshold)return fail('locked')
    return {unlocked:true,state:{...s,rows:[...rows,...empty()],page:pages,unlockedShelves:pages+1}}
  }
  if(type==='undo'){
    const u=action.token
    if(!u||u.after!==rows)return fail('stale')
    const restored=u.before.concat(rows.slice(u.before.length).map(()=>[]))
    return {state:{...s,rows:restored,page:Math.min(page,pageCount(u.before)-1)}}
  }
  const found=locate(rows,item.uid)
  const adding=type==='add'
  if(adding){
    if(found||rows.some(row=>row.some(i=>i.id===item.id)))return fail('duplicate')
    if(s.dailyCount>=dailyLimit)return fail('limit')
  }else if(!found||found.item.id!==item.id)return fail('stale')
  if(type==='edit'){
    const updated={...found.item}
    if('rating' in action)updated.rating=action.rating
    if('note' in action)updated.note=action.note
    if(!validRating(updated.rating)||!validNote(updated.note))return fail('metadata')
    const next=rows.slice()
    next[found.r]=rows[found.r].slice()
    next[found.r][found.at]=updated
    return {state:{...s,rows:next}}
  }
  const candidate=adding?item:item.format===found.item.format?{...found.item,face:item.face}:
    {...fresh(catalog.get(item.id),item.format,found.item),face:item.face}
  if(!validRating(candidate.rating)||!validNote(candidate.note))return fail('metadata')
  let plan
  if(type==='remove')plan={rows:without(rows,item.uid),r:found.r}
  else if(type==='turn')plan=place(rows,candidate,found.r,found.at)
  else if(adding&&r===undefined)plan=automatic(rows,candidate,page)
  else if(type==='move'||adding){
    if(!Number.isInteger(r)||!rows[r])return fail('space')
    plan=x===undefined?place(rows,candidate,r):Number.isFinite(x)&&insertion(rows,candidate,r,x)
  }else if(type==='format')plan=automatic(rows,candidate,pageOf(found.r))
  else return fail('stale')
  if(!plan)return fail('space')
  const count=total(plan.rows),dailyCount=s.dailyCount+Number(adding)
  const unlocked=adding&&count===threshold
  if(pageCount(plan.rows)>pages&&!unlocked)return fail('space')
  const next=unlocked&&pageCount(plan.rows)===pages?plan.rows.concat(empty()):plan.rows
  return {state:{...s,rows:next,page:unlocked?pages:pageOf(plan.r),dailyCount,
      limitExhausted:dailyCount>=dailyLimit,unlockedShelves:pageCount(next)},
    unlocked,remaining:adding?threshold-count:null,
    undo:{before:rows,after:next},r:plan.r,arrival:plan.item?.uid}
}

// Synchronous receipt for pointer and keyboard handlers, including batched React events.
// React observes this one immutable snapshot via useSyncExternalStore.
export function createCollection(snapshot){
  const listeners=new Set()
  return {
    get:()=>snapshot,
    subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
    apply(action,day){
      const result=change(snapshot,action,day)
      if(result.state!==snapshot){
        if(result.state.rows!==snapshot.rows&&action.type!=='edit')
          result.state.geometry=(snapshot.geometry||0)+1
        snapshot=result.state
        for(const listener of listeners)listener()
      }
      return result
    }
  }
}
