from PIL import Image
im = Image.open(r"C:\Users\proki\Documents\godotengine\games\the-last-100\godot\device-captures\playtest\redmi_smoke_01_menu.png")
print(im.size, im.mode)
im.resize((im.width//3, im.height//3)).convert("RGB").save(r"C:\Users\proki\Documents\godotengine\games\the-last-100\godot\device-captures\playtest\redmi_smoke_01_menu_sm.jpg", quality=70)
print("saved")
