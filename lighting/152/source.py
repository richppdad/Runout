import bpy,os,sys,math
D=os.environ['D'];sys.path.insert(0,D)
from adjust import adjust
s=bpy.context.scene
orig=s.view_layers[0]
orig.name='Approved'
def group(name):
 c=bpy.data.collections.new(name);s.collection.children.link(c);return c
old=group('05a | Approved lights');new=group('05b | Floor and inner stiles')
for o in list(s.objects):
 if o.type!='LIGHT':continue
 if not o.name.startswith(('A | Hidden shelf','A | Apron','Console | broad fill','Floor grazing')):continue
 o.users_collection[0].objects.unlink(o);old.objects.link(o)
 a=o.copy();a.data=o.data.copy();new.objects.link(a)
class Layer:
 objects=new.objects
adjust(Layer)
for a in new.objects:
 print('LOCAL',a.name,a.data.energy,tuple(a.location),tuple(a.rotation_euler),a.data.size,a.data.size_y,math.degrees(a.data.spread))
local=s.view_layers.new('Local lighting')
orig.layer_collection.children[new.name].exclude=True
local.layer_collection.children[old.name].exclude=True
for l in s.view_layers:l.update();print(l.name,len([o for o in l.objects if o.type=="LIGHT"]))
for layer in (orig,local):assert len([o for o in layer.objects if o.type=='LIGHT'])==23
for o in s.objects:
 if o.name.startswith(("Floor | board","Plinth | shadow gap")):o.pass_index=11
 if o.name.startswith("Stile | solid walnut"):o.pass_index=12
orig.use_pass_object_index=True;orig.use_pass_position=True
s.use_nodes=True;t=s.node_tree;t.nodes.clear()
def node(kind,x,y,*inputs,**kwargs):
 n=t.nodes.new('CompositorNode'+kind);n.location=(x,y)
 for k,v in kwargs.items():setattr(n,k,v)
 for i,v in enumerate(inputs):
  if isinstance(v,(int,float)):n.inputs[i].default_value=v
  else:t.links.new(v,n.inputs[i])
 return n
base=node('RLayers',-1000,180,layer=orig.name)
alt=node('RLayers',-1000,-350,layer=local.name)
idx=base.outputs['IndexOB']
floor=node('IDMask',-710,230,idx,index=11,label='Floorboards and plinth')
side=node('IDMask',-710,60,idx,index=12,label='Stiles')
p=node('SeparateXYZ',-710,-100,base.outputs['Position'])
def mathop(x,y,op,*values):return node('Math',x,y,*values,operation=op).outputs[0]
ab=mathop(-500,-145,'ABSOLUTE',p.outputs[0])
inner=mathop(-300,-130,'LESS_THAN',ab,.98015)
sel=mathop(-90,30,'MULTIPLY',inner,side.outputs[0])
areas=mathop(110,180,'MAXIMUM',floor.outputs[0],sel)
mix=node('MixRGB',310,190,areas,base.outputs['Image'],alt.outputs['Image'],label='Local Cycles pass')
node('Composite',550,190,mix.outputs[0])
s.render.use_compositing=True
s['Runout.local_pass']='Approved + Local lighting (23 lights each). Bake only floor tops, plinth face and inward faces of both stiles from Local lighting, keep all other UV islands from Beta 1.5.1.'
bpy.ops.wm.save_as_mainfile(filepath=os.environ['OUT']+'/Runout-Room-Lighting.blend',compress=True)
s.render.resolution_x=1024;s.render.resolution_y=576;s.cycles.samples=16;s.render.filepath=D+'/proof.png';s.render.image_settings.file_format='PNG'
bpy.ops.render.render(write_still=True)
