from PIL import Image
im = Image.open(r"C:\Users\proki\Documents\godotengine\games\the-last-100\godot\device-captures\playtest\redmi_now.png")
print("size", im.size)
rail = im.crop((80, 180, 720, 920))
rail.convert("RGB").save(r"C:\Users\proki\Documents\godotengine\games\the-last-100\godot\device-captures\playtest\redmi_rail_zoom.jpg", quality=85)
# also from known bunker frame
im2 = Image.open(r"C:\Users\proki\Documents\godotengine\games\the-last-100\godot\device-captures\playtest\redmi_smoke_04_crew_now.png")
rail2 = im2.crop((80, 180, 720, 920))
rail2.convert("RGB").save(r"C:\Users\proki\Documents\godotengine\games\the-last-100\godot\device-captures\playtest\redmi_rail_bunker.jpg", quality=85)
print("zooms saved")
