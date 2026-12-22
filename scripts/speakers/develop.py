"""Cycles combined pass, selective OIDN and the same Filmic transform as the scene."""
import bpy, os, numpy as np
from pathlib import Path
root=Path(os.environ['SPEAKER_DIR'])
s=bpy.context.scene
s.use_nodes=True
tree=s.node_tree
tree.nodes.clear()
src=tree.nodes.new('CompositorNodeImage')
src.image=bpy.data.images.load(str(root/'Towers.exr'))
src.image.colorspace_settings.name='Linear'
denoise=tree.nodes.new('CompositorNodeDenoise')
denoise.prefilter='ACCURATE'
denoise.use_hdr=True
tree.links.new(src.outputs[0],denoise.inputs[0])
mask=tree.nodes.new('CompositorNodeImage')
mask.image=bpy.data.images.new('Material filter weights',*src.image.size,float_buffer=True)
mask.image.colorspace_settings.name='Non-Color'
mask.image.pixels.foreach_set(np.load(root/'weights.npy').ravel())
mask.image.update()
mix=tree.nodes.new('CompositorNodeMixRGB')
tree.links.new(mask.outputs[0],mix.inputs[0])
tree.links.new(src.outputs[0],mix.inputs[1])
tree.links.new(denoise.outputs[0],mix.inputs[2])
sink=tree.nodes.new('CompositorNodeOutputFile')
sink.base_path=str(root)
sink.format.file_format='JPEG'
sink.format.color_mode='RGB'
sink.format.quality=96
sink.file_slots[0].path='Towers-'
tree.links.new(mix.outputs[0],sink.inputs[0])
s.render.resolution_x=s.render.resolution_y=4
s.cycles.samples=1
s.cycles.use_denoising=False
s.render.use_compositing=True
bpy.ops.render.render()
(root/f'Towers-{s.frame_current:04d}.jpg').replace(root/'Towers.jpg')
