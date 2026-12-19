import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { resource } from './collection.js'

export const modules = ['Architecture','Wall','Stiles','Crown','Shelf-1','Shelf-2','Desk','Case',
  'Drawer-1','Drawer-2','Drawer-3','Drawer-4','Speaker-L','Speaker-R']

export function release(root){
  const resources=new Set()
  root.traverse(o=>{
    if(o.isMesh)for(const asset of [o.geometry,o.material,o.material.map])resources.add(asset)
  })
  root.removeFromParent()
  for(const asset of resources)asset?.dispose()
}

export async function environment(renderer,signal){
  const res=await fetch(resource('environment/Runout-R10.2.glb'),{signal})
  if(!res.ok)throw Error('GLB '+res.status)
  const {scene:root}=await new GLTFLoader().parseAsync(await res.arrayBuffer(),'')
  root.scale.setScalar(1000)
  try{
    for(const name of modules){
      const part=root.getObjectByName(name)
      // Combined illumination includes static occlusion. A second AO pass or
      // a live key light here would change the colour of the approved wall.
      if(!part?.isMesh||!part.material.isMeshBasicMaterial||part.material.map?.channel!==1
         ||!part.geometry.attributes.uv||!part.geometry.attributes.uv1)throw Error('R10.2 / '+name)
      part.material.map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy())
    }
    return root
  }catch(e){release(root);throw e}
}
