from PIL import Image, ImageDraw
im = Image.open(r"C:\Users\proki\Documents\godotengine\games\the-last-100\godot\device-captures\playtest\redmi_r2_05_expand.png").convert("RGB")
# at y=1000-1012 find continuous yellow segments
for y in range(990, 1015):
  segs=[]; start=None
  for x in range(600, 1800):
    r,g,b = im.getpixel((x,y))
    yellow = r>160 and g>130 and b<100 and abs(r-g)<60
    if yellow and start is None: start=x
    if (not yellow or x==1799) and start is not None:
      end = x-1 if not yellow else x
      if end-start>20: segs.append((start,end))
      start=None
  if segs:
    print(f"y={y} segs={segs}")
# crop bottom nav and save
nav = im.crop((600, 920, 1800, 1050))
nav.save(r"C:\Users\proki\Documents\godotengine\games\the-last-100\godot\device-captures\playtest\redmi_crew_nav.jpg", quality=90)
# bunker rail button rows - find horizontal segments
im2 = Image.open(r"C:\Users\proki\Documents\godotengine\games\the-last-100\godot\device-captures\playtest\redmi_smoke_04_crew_now.png").convert("RGB")
for y in range(260, 700, 5):
  segs=[]; start=None
  for x in range(150, 650):
    r,g,b = im2.getpixel((x,y))
    yellow = r>150 and g>120 and b<110 and abs(r-g)<70
    if yellow and start is None: start=x
    if (not yellow or x==649) and start is not None:
      end = x-1 if not yellow else x
      if end-start>40: segs.append((start,end,end-start))
      start=None
  if len(segs)>=2:
    print(f"rail y={y} segs={segs}")
