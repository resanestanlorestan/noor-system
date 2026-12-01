"""زوم بالا روی یک ردیف گزینه و نوار ابزار آن."""
from PIL import Image

im = Image.open("/home/z/my-project/upload/55501110.PNG")
# ردیف اول (institute_manager) در تصویر اصلی حدوداً y=255..320
row = im.crop((60, 250, 950, 325)).resize((890 * 3, 75 * 3), Image.LANCZOS)
row.save("/tmp/render/row1_zoom.png")
# ناحیهٔ بالای پنل چپ: نوع فیلد/عنوان/راهنما
top = im.crop((40, 0, 960, 160)).resize((920 * 2, 160 * 2), Image.LANCZOS)
top.save("/tmp/render/top_zoom.png")
print("ok")
