import bpy,math
def adjust(s,zone='all'):
 for o in s.objects:
  if o.type!='LIGHT':continue
  p=o.data
  if zone!='floor' and o.name.startswith('A | Hidden shelf'):
   p.size=1.84;p.size_y=.263;p.spread=math.radians(132)
  if zone=='side':continue
  if o.name.startswith('A | Apron'):
   p.energy=7.2;p.size_y=.245;p.spread=math.radians(145)
  if o.name.startswith('Console | broad fill'):
   o.location.y=-1.23;p.energy=13.5;p.size_y=1.20;p.spread=math.radians(162);o.rotation_euler.x=1.03
  if o.name.startswith('Floor grazing'):
   p.size=.60;p.size_y=.53;p.energy=1.48
