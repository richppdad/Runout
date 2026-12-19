import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { resource } from './collection.js'

import {modules as parts,units,revision,glbPath} from './Dimensions.js'

export const modules=Object.values(parts).flat()

export function release(root){
  const resources=new Set()
  root.traverse(o=>{
    if(o.isMesh)for(const asset of [o.geometry,o.material,o.material.map])resources.add(asset)
  })
  root.removeFromParent()
  for(const asset of resources)asset?.dispose()
}

export async function environment(renderer,signal){
  const res=await fetch(resource(glbPath),{signal})
  if(!res.ok)throw Error('GLB '+res.status)
  const {scene:root}=await new GLTFLoader().parseAsync(await res.arrayBuffer(),'')
  root.scale.setScalar(units.scale)
  try{
    for(const name of modules){
      const part=root.getObjectByName(name)
      // Combined illumination includes static occlusion. A second AO pass or
      // a live key light here would change the colour of the approved wall.
      if(!part?.isMesh||!part.material.isMeshBasicMaterial||part.material.map?.channel!==1
         ||!part.geometry.attributes.uv||!part.geometry.attributes.uv1)throw Error(revision+' / '+name)
      part.material.map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy())
    }
    return root
  }catch(e){release(root);throw e}
}
