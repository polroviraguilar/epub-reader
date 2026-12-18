"""Generate original, tileable material artwork for Folio (no external assets)."""
from PIL import Image,ImageDraw,ImageFilter
import random,math
from pathlib import Path
r=random.Random(27851)
out=Path('src/assets')
out.mkdir(exist_ok=True)
# Transparent paper grain: fine cotton fibres and tiny natural density changes.
size=256
grain=Image.new('RGBA',(size,size))
grain.putdata([(48,37,25,max(0,min(26,round(r.gauss(7,4)))) ) if r.random()<.54 else (255,255,255,max(0,min(32,round(r.gauss(12,5))))) for _ in range(size*size)])
d=ImageDraw.Draw(grain)
for _ in range(220):
 x,y=r.randrange(size),r.randrange(size); length=r.randrange(1,5)
 d.line((x,y,x+length,y+r.choice([-1,0,1])),fill=(70,55,34,r.randrange(9,24)),width=1)
grain.save(out/'paper-grain.png',optimize=True)
# Horizontal walnut veneer; periodic length waves and varying fibre widths.
w,h=800,128
wood=Image.new('RGB',(w,h))
phases=[r.uniform(0,math.tau) for _ in range(4)]
p=wood.load()
for y in range(h):
 for x in range(w):
  xw=x/w*math.tau
  wave=y+2.7*math.sin(2*xw+phases[0])+1.3*math.sin(5*xw+phases[1])
  v=5*math.sin(wave*.84)+4.2*math.sin(wave*2.7)+2.5*math.cos(wave*.2)+r.gauss(0,1.8)
  p[x,y]=tuple(max(0,min(255,round(a+v))) for a in (149,110,76))
wood.save(out/'walnut.jpg',quality=84,optimize=True)
# Burgundy woven ribbon, stitched metallic edges, with v-cut tail.
w,h=128,416
ribbon=Image.new('RGBA',(w,h)); px=ribbon.load()
for y in range(h):
 for x in range(w):
  edge=6<=x<=121 and y<398- max(0,29*(1-abs(x-64)/57))
  if not edge:continue
  grad=14*math.cos((x-55)/w*math.pi)+5*math.sin(y*.025)
  weave=(3 if x%3==0 else -2)+(4 if y%4==0 else 0)+r.gauss(0,2.4)
  base=(125,38,53)
  c=tuple(max(0,min(255,round(v+grad+weave))) for v in base)
  if x in range(10,14) or x in range(114,118):
   c=(185+int(weave),133+int(weave),85+int(weave))
  if x in [6,7,120,121]:c=(73,29,33)
  px[x,y]=(*c,255)
d=ImageDraw.Draw(ribbon)
# Foil-stamped original small emblem, not a brand replica.
for x0,y0,x1,y1 in [(42,98,86,142),(51,107,77,133)]:
 d.ellipse((x0,y0,x1,y1),outline=(212,170,112,220),width=2)
d.line((64,87,64,154),fill=(212,170,112,225),width=2)
d.line((31,120,97,120),fill=(212,170,112,225),width=2)
ribbon.save(out/'bookmark-ribbon.png',optimize=True)
