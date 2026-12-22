import os,bpy
from pathlib import Path
from mathutils import Vector
s=bpy.context.scene
out=Path(os.environ['RESULT_DIR'])
main=s.camera
res=float(os.environ.get('SCALE','1'))
s.cycles.samples=int(os.environ.get('SAMPLES','48'))
s.cycles.use_denoising=True
s.cycles.adaptive_threshold=.014
s.render.resolution_percentage=100
s.render.image_settings.file_format='PNG'
s.render.image_settings.color_depth='8'
s.render.image_settings.color_mode='RGB'
s.render.use_border=False
s.render.use_persistent_data=True
shots={
    'Tower':(800,1560,(-.781,-2.725,-.123),(-1.216,-.142,-.458),112),
    'Drivers':(1200,1400,(-1.021,-1.098,-.125),(-1.216,-.243,-.246),88),
    'Weave':(1400,930,(-1.039,-.561,-.266),(-1.175,-.244,-.370),122),
    'Feet':(1280,830,(-1.030,-.993,-.621),(-1.212,-.192,-.765),90),
    'Room':(2240,1120,None,None,0)}
for name in os.environ.get('SHOTS','Tower Drivers Weave Feet Room').split():
    w,h,loc,target,lens=shots[name]
    s.render.resolution_x=int(w*res)
    s.render.resolution_y=int(h*res)
    if loc:
        cam=bpy.data.objects.new('Review',bpy.data.cameras.new('Close detail'))
        s.collection.objects.link(cam)
        cam.location=loc
        cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
        cam.data.lens=lens
        cam.data.clip_start=.01
        s.camera=cam
    else: s.camera=main
    s.render.use_compositing=name in ('Room','Feet','Tower') and res>.6
    for layer in s.view_layers:
        layer.use=layer==s.view_layers[0] or s.render.use_compositing
    s.render.filepath=str(out/('Runout-'+name+'.png'))
    bpy.ops.render.render(write_still=True)
