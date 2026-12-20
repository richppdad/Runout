import {catalog,automatic,empty} from '../src/collection.js'
import {albums} from '../src/albums.js'
export function sample(n,format){
  let rows=empty()
  for(let i=0;i<n;i++){
    const a=albums[i%albums.length],id='fixture-'+i,f=format||a.format
    catalog.set(id,a)
    rows=automatic(rows,{id,uid:'test-'+i,format:f,face:f!=='LP'}).rows
  }
  return rows
}

// Expected legacy records, independent of the production migration.
export function legacyRecords(rows){
  return new Map(rows.flat().map(({id})=>[id,{id,addedAt:null,editionId:null}]))
}
