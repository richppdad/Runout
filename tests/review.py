from pathlib import Path
p=Path('Runout-04.html').read_text()

# Local, disposable QA harness. Never seeds the standalone app's real storage.
fixture="""
function reviewFixture(kind){
 const rows=empty()
 const lp=(i,face=false,anchor)=>({id:albums[i%albums.length].id,uid:'v-'+i,format:'LP',face,anchor})
 if(kind==='full'||kind==='1000'){
  const n=kind==='full'?Math.floor(span/footprint(lp(0)))*2:1000
  for(let i=0;i<n;i++){
    const id='qa-'+i
    const album=albums[Math.floor(seed(String(i)+'fixture')*20)]
    catalog.set(id,album)
    rows[i%2].push({...lp(i),id})
  }
 }else if(kind==='20'){
   for(let i=0;i<18;i++){
     const face=[7,8,9,16,17].includes(i)
     rows[i<10?0:1].push(lp(i,face,({7:-462,8:-95,9:367,16:35,17:388})[i]))
   }
   rows[2]=[18,19].map(i=>fresh(albums[i]))
 }else{
   for(let i=0;i<Number(kind);i++)rows[0].push(lp(i))
 }
 return {rows,page:0}
}
"""
q=p.replace("export function Room(){","function Room(){").replace('function Room(){',fixture+'\nfunction Room(){').replace('useState(read)','useState(()=>reviewFixture(location.search.slice(1)))').replace('if(!state.blocked)try{save(localStorage,state)}','if(false)try{save(localStorage,state)}')
assert 'reviewFixture(location.search' in q and 'if(false)try{save(localStorage,state)}' in q and 'reviewFixture' not in p
Path('review.html').write_text(q)
