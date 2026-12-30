"""Make the pictures people see when a Shell Key link is shared.

    pip install pillow      (ffmpeg and node are needed too)
    python make_post_cards.py

Writes assets/img/social/share-plant.jpg    the general picture for the site's own pages
       assets/post/cards/<id>-a.jpg, -b.jpg one card per caption for every post in functions/_library.js

Run it again after adding posts to the library. functions/_card.js picks the card for each post link.
"""
import json, os, subprocess, tempfile
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
P = lambda *a: os.path.join(HERE, *a)
W, H, PANEL = 1200, 630, 504
BOLD, MED = P("video/ads/fonts/Inter-Bold.otf"), P("video/ads/fonts/Inter-Medium.otf")
GREEN = (124, 255, 0)


def cover(im, w, h, top=0.5):
    s = max(w / im.width, h / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    x, y = (im.width - w) // 2, round((im.height - h) * top)
    return im.crop((x, y, x + w, y + h))


def library():
    js = "import('file://%s').then(m=>console.log(JSON.stringify(m.LIBRARY)))" % P("functions/_library.js")
    return json.loads(subprocess.check_output(["node", "--no-warnings", "--experimental-default-type=module", "-e", js]))


def frame(path, part):
    n = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]))
    with tempfile.TemporaryDirectory() as d:
        out = os.path.join(d, "f.png")
        subprocess.check_call(["ffmpeg", "-v", "error", "-ss", str(n * part), "-i", path, "-frames:v", "1", out])
        return Image.open(out).convert("RGB")


def media(e, cap):
    if e["kind"] == "video":
        ad = e["id"].startswith("ad-")
        im = frame(P(e["file"]), (0.06 if ad else 0.5) if cap == "a" else (0.45 if ad else 0.8))
        return cover(im, PANEL, H, 0.0 if ad else 0.3)
    f = e["files"][0 if cap == "a" else min(2, len(e["files"]) - 1)] if e["kind"] == "carousel" else e["file"]
    return cover(Image.open(P(f)).convert("RGB"), PANEL, H)


def wrap(d, text, f, width):
    lines, cur = [], ""
    for w in text.split():
        t = (cur + " " + w).strip()
        if cur and d.textlength(t, font=f) > width:
            lines.append(cur); cur = w
        else:
            cur = t
    return lines + [cur]


def card(e, cap):
    pic = media(e, cap)
    bg = ImageEnhance.Brightness(cover(pic, W, H).filter(ImageFilter.GaussianBlur(45))).enhance(0.45)
    bg = Image.blend(bg, Image.new("RGB", (W, H), (7, 20, 42)), 0.6)
    bg.paste(pic, (W - PANEL, 0))
    d = ImageDraw.Draw(bg)
    d.rectangle((W - PANEL - 5, 0, W - PANEL - 1, H), fill=GREEN)
    logo = Image.open(P("assets/img/logo/ShellKeyWhiteTrace.png")).convert("RGBA")
    logo = logo.crop(logo.getbbox()); logo.thumbnail((230, 110), Image.LANCZOS)
    bg.paste(logo, (56, 48), logo)
    text = e[cap].split("\n")[0]
    for size in range(60, 30, -2):
        f = ImageFont.truetype(BOLD, size); lines = wrap(d, text, f, W - PANEL - 120)
        if len(lines) * size * 1.18 <= 290: break
    y = 205
    for ln in lines:
        d.text((56, y), ln, font=f, fill="white"); y += round(size * 1.18)
    d.text((56, 525), e["label"], font=ImageFont.truetype(BOLD, 27), fill=GREEN)
    d.text((56, 563), "shellkey.company", font=ImageFont.truetype(MED, 22), fill=(200, 214, 236))
    return bg


if __name__ == "__main__":
    os.makedirs(P("assets/post/cards"), exist_ok=True)
    cover(Image.open(P("assets/img/hero/refinery-4d.jpg")).convert("RGB"), W, H).save(P("assets/img/social/share-plant.jpg"), quality=90, optimize=True)
    n = 0
    for e in library():
        for cap in "ab":
            if e.get(cap):
                card(e, cap).save(P("assets/post/cards", f"{e['id']}-{cap}.jpg"), quality=86, optimize=True); n += 1
    print(n, "cards")
