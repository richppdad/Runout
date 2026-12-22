import bpy, math, os
from pathlib import Path
s=bpy.context.scene
m=bpy.data.materials['Studio | Ivory pulp']
assert all(bpy.data.objects[f'Speaker-{side} | Paper cone'].active_material==m for side in 'LR')
nt=m.node_tree
ramps=[n for n in nt.nodes if n.type=='VALTORGB']
assert len(ramps)==1
srgb=[157/255,163/255,151/255]
linear=[v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in srgb]
# The ramp midpoint gives precisely #9DA397 in sRGB. Keep its tonal variation ratio.
# This material uses 0.224 variation, retained from the original scene.
for i,e in enumerate(ramps[0].color_ramp.elements):
    e.color=(*(c*(1+(2*i-1)*.224) for c in linear),1)
print('TARGET',linear,flush=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(Path(os.environ['OLIVE_OUT'])/'Runout-Olive-Speakers.blend'),compress=True)
