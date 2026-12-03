from PIL import Image
import collections
im = Image.open(r"C:\Users\proki\Documents\godotengine\games\the-last-100\godot\device-captures\playtest\redmi_r2_05_expand.png").convert("RGB")
w,h = im.size
print("size", w,h)
# Find yellowish border pixels in bottom third
ys = []
xs = []
for y in range(int(h*0.55), h):
  for x in range(int(w*0.2), int(w*0.9)):
    r,g,b = im.getpixel((x,y))
    if r>160 and g>130 and b<100 and abs(r-g)<60:
      xs.append(x); ys.append(y)
if not xs:
  print("no yellow")
else:
  print("yellow bbox", min(xs), min(ys), max(xs), max(ys), "count", len(xs))
# Cluster bottom-right yellow region - look for button-sized blobs via row dens
from collections import defaultdict
rowc = defaultdict(int)
for x,y in zip(xs,ys):
  rowc[y]//10*10
  rowc[y] += 1
# Find dense horizontal bands
bands = sorted(rowc.items())
# print densest rows
dens = sorted(rowc.items(), key=lambda kv: -kv[1])[:15]
print("dense rows", dens)
# For y around button rows, find x ranges
for y0 in [d[0] for d in dens[:8]]:
  cols = [x for x,y in zip(xs,ys) if abs(y-y0)<=2]
  if cols:
    print(f"y~{y0} x {min(cols)}-{max(cols)} n={len(cols)}")
# Also check successful bunker frame for Inventory button yellow
im2 = Image.open(r"C:\Users\proki\Documents\godotengine\games\the-last-100\godot\device-captures\playtest\redmi_smoke_04_crew_now.png").convert("RGB")
xs=[]; ys=[]
for y in range(250, 750):
  for x in range(150, 650):
    r,g,b = im2.getpixel((x,y))
    if r>150 and g>120 and b<110 and abs(r-g)<70:
      xs.append(x); ys.append(y)
print("bunker rail yellow", min(xs),min(ys),max(xs),max(ys), len(xs))
# save annotated
ann = im2.copy()
from PIL import ImageDraw
dr = ImageDraw.Draw(ann)
for x,y in list(zip(xs,ys))[::20]:
  dr.point((x,y), fill=(0,255,0))
ann.resize((1200,540)).save(r"C:\Users\proki\Documents\godotengine\games\the-last-100\godot\device-captures\playtest\redmi_rail_annot.jpg", quality=80)
print("annot saved")
