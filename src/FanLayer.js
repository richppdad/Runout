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
  freeze(renderer,room,camera,fan){
    for(const {body} of fan.members.values())this.scene.add(body)
    this.room=room
    renderer.render(room,camera)
    renderer.copyFramebufferToTexture(new THREE.Vector2(),this.texture)
    renderer.clearDepth()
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
