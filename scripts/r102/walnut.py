"""Build the review scene from an unmodified R10.2 .blend in Blender 3.6."""
import bpy, sys
from pathlib import Path
target=Path(sys.argv[sys.argv.index('--')+1]).resolve()
assert target!=Path(bpy.data.filepath).resolve()
scene=bpy.context.scene
rack=[o for o in scene.objects if o.type=='MESH' and o.users_collection[0].name=='01 | Walnut casework']
assert len(rack)==10 and all(o.name.startswith(('Housed shelf | ','Lipping | ','Stile | ')) and len(o.data.materials)==1 and o.data.users==1 for o in rack)
original=bpy.data.materials['American black walnut | hardwax oil']
mat=original.copy()
mat.name='Matte American Walnut'
tree=mat.node_tree
nodes=tree.nodes
def get(kind):
    return next(n for n in nodes if n.type==kind)
# Grain UV already follows the board length on the uprights as well as shelves.
uv=get('UVMAP')
assert uv.uv_map=='Grain'
scale=nodes.new('ShaderNodeVectorMath')
scale.operation='MULTIPLY'
scale.label='Veneer grain scale'
scale.inputs[1].default_value=(.54,.69,1)
scale.location=uv.location.copy()
uv.location.x-=245
tree.links.new(uv.outputs[0],scale.inputs[0])
for node in nodes:
    if node.type=='TEX_IMAGE':
        tree.links.new(scale.outputs[0],node.inputs['Vector'])
get('GAMMA').inputs[1].default_value=1.98
get('MIX_RGB').inputs[2].default_value=(.156,.110,.085,1)
for stop,value in zip(get('VALTORGB').color_ramp.elements,(.41,.54)):
    stop.color=(value,value,value,1)
shader=get('BSDF_PRINCIPLED')
shader.inputs['Specular'].default_value=.165
normal=get('NORMAL_MAP')
normal.inputs['Strength'].default_value=.48
nodes.remove(get('BUMP'))
tree.links.new(normal.outputs['Normal'],shader.inputs['Normal'])
# A lighter cut on the uprights keeps the end bands legible in the side shadows.
side=mat.copy()
side.name='Matte American Walnut | Uprights'
side.node_tree.nodes[get('MIX_RGB').name].inputs[2].default_value=(.232,.191,.128,1)
for obj in rack:
    obj.data.materials[0]=side if obj.name.startswith('Stile | ') else mat
assert mat.users==6 and side.users==4
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(target),compress=True,relative_remap=False)
