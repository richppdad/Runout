"""Make an optional environment-only Blender copy with no commercial cover images."""
import bpy,sys
from pathlib import Path
path=Path(sys.argv[sys.argv.index('--')+1]).resolve()
assert path.suffix=='.blend' and not path.exists()
s=bpy.context.scene
assert bpy.app.background and s.get('Runout.R10')
d=bpy.data
media=next(c for c in s.collection.children if c.name.startswith('04'))
for obj in list(media.objects):
    d.objects.remove(obj,do_unlink=True)
for text in list(d.texts):
    d.texts.remove(text)
bpy.ops.outliner.orphans_purge(do_recursive=True)
for image in list(d.images):
    if image.source=='FILE':
        assert 'black_walnut_veneer_01_' in image.name
        assert image.packed_file
s['Runout.review']='R10.2 / room only. Speakers in 08 and 09.'
bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True,relative_remap=False)
