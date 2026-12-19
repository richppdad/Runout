"""Denoise a linear Cycles UV pass and develop it with the R10 camera transform."""
import bpy, sys, argparse
from pathlib import Path

cli=argparse.ArgumentParser()
cli.add_argument('--dir',type=Path,required=True)
args=cli.parse_args(sys.argv[sys.argv.index('--')+1:])
folder=args.dir.resolve()
s=bpy.context.scene
assert bpy.app.background and s.get('Runout.R10')
s.use_nodes=True
tree=s.node_tree
tree.nodes.clear()
src=tree.nodes.new('CompositorNodeImage')
src.image=bpy.data.images.load(str(folder/'combined.exr'))
src.image.colorspace_settings.name='Linear'
denoise=tree.nodes.new('CompositorNodeDenoise')
denoise.prefilter='ACCURATE'
denoise.use_hdr=True
tree.links.new(src.outputs['Image'],denoise.inputs['Image'])
sink=tree.nodes.new('CompositorNodeOutputFile')
sink.base_path=str(folder)
sink.format.file_format='PNG'
sink.format.color_mode='RGB'
sink.format.color_depth='16'
sink.file_slots[0].path='Dusk-'
tree.links.new(denoise.outputs[0],sink.inputs[0])
# The compositor receives the full-size UV EXR. No Render Layers node is used.
s.render.resolution_x=s.render.resolution_y=4
s.cycles.samples=1
s.cycles.use_denoising=False
s.render.use_compositing=True
bpy.ops.render.render()
print('Denoised UV atlas',tuple(src.image.size))
