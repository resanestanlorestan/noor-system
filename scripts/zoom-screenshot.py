"""زوم روی نواحی مختلف اسکرین‌شات فرم‌ساز برای خواندن دقیق متن‌ها."""
from PIL import Image

src = "/home/z/my-project/upload/55501110.PNG"
im = Image.open(src)
w, h = im.size
print("size:", im.size)

# پنل چپ (ویرایشگر فهرست گزینه‌ها): نیمهٔ بالا و پایین
left_top = im.crop((0, 0, int(w * 0.60), int(h * 0.55))).resize((int(w * 0.60 * 1.6), int(h * 0.55 * 1.6)), Image.LANCZOS)
left_top.save("/tmp/render/left_top.png")
left_bot = im.crop((0, int(h * 0.50), int(w * 0.60), h)).resize((int(w * 0.60 * 1.6), int(h * 0.50 * 1.6)), Image.LANCZOS)
left_bot.save("/tmp/render/left_bot.png")
# پنل راست (فهرست تخصص‌ها/بخش‌ها)
right = im.crop((int(w * 0.58), 0, w, h)).resize((int(w * 0.42 * 1.6), int(h * 1.6)), Image.LANCZOS)
right.save("/tmp/render/right.png")
print("done")
