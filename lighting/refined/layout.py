"""Recover named R10.2 charts on the original pre-tower Runout-Wall.blend."""
from pathlib import Path
src = Path(__file__).resolve().parents[2]/'scripts/r102/bake.py'
code = src.read_text().split('for o in parts:o.select_set(True)')[0]
code = code.replace('for i,rot,x,y,w,h in atlas:', """ownership['charts']=[]
for i,rot,x,y,w,h in atlas:""")
code = code.replace("    ownership['rack' if", """    ownership['charts'].append([name,axis,sign,rot,x,N-y-h,w,h])
    ownership['rack' if""")
__file__ = str(src)
exec(compile(code, str(src), 'exec'))
