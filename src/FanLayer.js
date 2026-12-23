import * as THREE from 'three'
import {CopyShader} from 'three/examples/jsm/shaders/CopyShader.js'
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js'

// Once the sleeves clear the rack, nothing behind them can occlude them.
// Cache one GPU colour buffer (no readback or second WebGL context). The
// original camera, antialiasing and colour output have already been applied.
export class FanLayer{
  constructor(scene,width,height){
    this.scene=scene
    this.texture=new THREE.FramebufferTexture(width,height)
    this.copy=new FullScreenQuad(new THREE.ShaderMaterial({...CopyShader,
      uniforms:{tDiffuse:{value:this.texture},opacity:{value:1}},
      depthWrite:false,depthTest:false}))
  }
  prepare(renderer){
    renderer.initTexture(this.texture)
    this.copy.render(renderer)
  }
  freeze(renderer,room,camera,fan,strip,items){
    for(const {body} of fan.members.values())this.scene.add(body)
    this.room=room
    this.strip=strip
    // While scrolling, any sleeve in this lane may enter the foreground.
    // Exclude this row and its contacts from the single static capture.
    const hidden=[]
    if(strip)for(const {item} of fan.ribbon.cells){
      const n=items.get(item.uid)
      for(const part of [n.body,n.shadow,n.shade]){
        if(part?.parent===room&&part.visible){part.visible=false;hidden.push(part)}
      }
    }
    try{
      renderer.render(room,camera)
      renderer.copyFramebufferToTexture(new THREE.Vector2(),this.texture)
      renderer.clearDepth()
    }finally{
      for(const part of hidden)part.visible=true
    }
  }
  render(renderer,camera){
    this.copy.render(renderer)
    renderer.render(this.scene,camera)
  }
  restore(){
    if(!this.room)return
    for(const body of [...this.scene.children])if(!body.isLight)this.room.add(body)
    this.room=null
  }
  dispose(){
    this.restore()
    this.texture.dispose()
    this.copy.material.dispose()
    this.copy.dispose()
  }
}
