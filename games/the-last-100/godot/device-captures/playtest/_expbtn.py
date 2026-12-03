from PIL import Image
im = Image.open(r"C:\Users\proki\Documents\godotengine\games\the-last-100\godot\device-captures\playtest\redmi_r3_04_exp.png").convert("RGB")
w,h=im.size
print(w,h)
for y in range(700, 1050):
  segs=[]; start=None
  for x in range(400, 2000):
    r,g,b=im.getpixel((x,y))
    yellow=r>160 and g>130 and b<100 and abs(r-g)<60
    if yellow and start is None: start=x
    if (not yellow or x==1999) and start is not None:
      end=x-1 if not yellow else x
      if end-start>80: segs.append((start,end))
      start=None
  if segs:
    print(f"y={y} {segs}")
