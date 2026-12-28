# Makes Shell Key demo ads: a 3-second real-looking opener (Google Veo) that cuts
# into the REAL product demo, filmed with camera moves, a mouse pointer and callouts.
#
#   python3 video/ads/make_ad.py            -> renders every ad in ads.json that has no video yet
#   python3 video/ads/make_ad.py dcma-fix   -> renders just that ad (again)
#
# Output: assets/post/ad-<id>.mp4 (1080x1920, about 17 seconds), then functions/_ads.js
# is rewritten so the marketing agent can post it. Openers live in video/openers/<name>.mp4.
# Needs: python3, opencv-python-headless, pillow, playwright (chromium), ffmpeg.
import json, os, sys, subprocess, http.server, threading
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
W, H, FPS = 1080, 1920, 30
WY0, WY1 = 500, 1700                    # where the product screen sits
WW, WH = W, WY1 - WY0
PW, PH = 1280, 1000                     # browser size the demo is filmed at
CAMW = PH * WW / WH                     # widest camera view that still fills the window
LIME = (163, 255, 18); BG = (9, 17, 31)
OPEN_F, SCENES_F, TAIL_F = 84, 390, 66  # opener, product scenes, ending card held at the end

def font(w, s): return ImageFont.truetype(os.path.join(HERE, "fonts", f"Inter-{w}.otf"), s)
def ease(t): t = min(1, max(0, t)); return t * t * (3 - 2 * t)
def lerp(a, b, t): return [x + (y - x) * t for x, y in zip(a, b)]

# ------------------------------------------------------------------ filming the demo
FIND = r'''t=>{const n=s=>(s||'').replace(/\s+/g,' ').trim().toLowerCase(),w=n(t),st=s=>n(s).replace(/^[^a-z0-9]+/,'').replace(/\d+$/,'').trim();const e=[...document.querySelectorAll('button,a,[role=tab],[role=button],nav li,[data-view],[data-tab],[data-page]')].filter(e=>{const r=e.getBoundingClientRect();return e.offsetParent&&r.width>0&&r.top>=0&&r.top<innerHeight});const h=e.find(x=>st(x.textContent)===w)||e.find(x=>n(x.textContent).includes(w));if(!h)return 0;const r=h.getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]}'''
FILL = r'''()=>{document.querySelectorAll('select').forEach(s=>{if(s.offsetParent&&!s.value){const o=[...s.options].find(o=>o.value);if(o){s.value=o.value;s.dispatchEvent(new Event('change',{bubbles:true}))}}})}'''
ELEM = r'''([t,card])=>{const n=s=>(s||'').replace(/\s+/g,' ').trim();let best=null;for(const e of document.querySelectorAll('body *')){if(!e.offsetParent)continue;const r=e.getBoundingClientRect();if(r.width<2||r.bottom<-40||r.top>4000)continue;if(n(e.textContent).includes(t)&&(!best||best.contains(e)))best=e}if(!best)return null;let e=best;if(card){while(e.parentElement&&e.parentElement!==document.body){const cs=getComputedStyle(e);if(parseFloat(cs.borderRadius)>3&&e.getBoundingClientRect().height>50&&(cs.backgroundColor!=='rgba(0, 0, 0, 0)'||cs.borderStyle!=='none'))break;e=e.parentElement}}return e}'''

def film(spec, outdir):
    """Opens the demo, clicks through each scene, saves a sharp screenshot plus where things are."""
    class Q(http.server.SimpleHTTPRequestHandler):
        def __init__(s, *a, **k): super().__init__(*a, directory=ROOT, **k)
        def log_message(s, *a): pass
    sv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Q); port = sv.server_address[1]
    threading.Thread(target=sv.serve_forever, daemon=True).start()
    shots = []
    with sync_playwright() as p:
        b = p.chromium.launch(); g = b.new_page(viewport={"width": PW, "height": PH}, device_scale_factor=2)
        g.on("dialog", lambda d: d.dismiss())
        g.goto(f"http://127.0.0.1:{port}/demos/{spec['demo']}.html", wait_until="domcontentloaded"); g.wait_for_timeout(2500)
        for s in spec.get("start", []):
            g.evaluate(FILL); q = g.evaluate(FIND, s)
            if q: g.mouse.click(*q); g.wait_for_timeout(1500)
        box = lambda t, c: g.evaluate("([t,c])=>{const e=(" + ELEM + ")([t,c]);if(!e)return null;const r=e.getBoundingClientRect();return[r.left,r.top,r.right,r.bottom]}", [t, c])
        for i, sc in enumerate(spec["scenes"]):
            navxy = None
            if sc.get("nav"):
                navxy = g.evaluate(FIND, sc["nav"])
                if not navxy: raise SystemExit(f"{spec['id']}: can't find '{sc['nav']}' to click")
                g.mouse.click(*navxy); g.wait_for_timeout(3500)
            g.mouse.move(PW - 1, PH - 1)
            f = sc["focus"]
            g.evaluate("([t,c])=>{const e=(" + ELEM + ")([t,c]);if(e){const r=e.getBoundingClientRect();if(r.top>innerHeight-320||r.top<0){e.scrollIntoView({block:'start'});window.scrollBy(0,-110)}}}", [f["text"], f.get("card", 1)])
            g.wait_for_timeout(1200)
            fb = box(f["text"], f.get("card", 1))
            if not fb: raise SystemExit(f"{spec['id']}: can't find '{f['text']}' on screen {i+1}")
            cos = []
            for c in sc.get("callouts", []):
                cb = box(c["text"], c.get("card", 1))
                if not cb: raise SystemExit(f"{spec['id']}: can't find callout '{c['text']}' on screen {i+1}")
                cos.append(dict(c, box=cb))
            path = os.path.join(outdir, f"{spec['id']}-{i}.png"); g.screenshot(path=path)
            shots.append(dict(sc, png=path, fbox=fb, calls=cos, navxy=navxy))
        b.close()
    sv.shutdown(); return shots

# ------------------------------------------------------------------ drawing
def paste(fr, rgba, x, y, a=1.0):
    x, y = int(x), int(y); h, w = rgba.shape[:2]
    x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x + w, W), min(y + h, H)
    if x1 <= x0 or y1 <= y0 or a <= 0: return
    s = rgba[y0 - y:y1 - y, x0 - x:x1 - x]; al = (s[..., 3:4].astype(np.uint16) * int(a * 255)) // 255
    roi = fr[y0:y1, x0:x1]
    fr[y0:y1, x0:x1] = ((s[..., 2::-1].astype(np.uint16) * al + roi.astype(np.uint16) * (255 - al)) // 255).astype(np.uint8)

def wrap(d, text, f, maxw):
    out = []
    for para in text.split("\n"):
        line = ""
        for w in para.split():
            t = (line + " " + w).strip()
            if d.textlength(t, font=f) <= maxw: line = t
            else: out.append(line); line = w
        out.append(line)
    return out

def header(tag, head, sub):
    im = Image.new("RGBA", (W, WY0), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    tf = font("Bold", 32); tw = d.textlength(tag, font=tf)
    d.rounded_rectangle([60, 96, 60 + tw + 60, 96 + 58], 29, fill=LIME + (255,))
    d.ellipse([82, 119, 96, 133], fill=BG); d.text((106, 106), tag, font=tf, fill=BG)
    hf = font("Bold", 78); y = 188
    for l in wrap(d, head, hf, W - 120): d.text((58, y), l, font=hf, fill=(255, 255, 255), stroke_width=3, stroke_fill=(6, 12, 24)); y += 90
    for l in wrap(d, sub, font("Medium", 38), W - 120): d.text((60, y + 14), l, font=font("Medium", 38), fill=LIME, stroke_width=3, stroke_fill=(6, 12, 24)); y += 48
    return np.array(im)

def label(t1, t2):
    a, b = font("Bold", 38), font("Medium", 29); d0 = ImageDraw.Draw(Image.new("L", (1, 1)))
    w = int(max(d0.textlength(t1, font=a), d0.textlength(t2, font=b) if t2 else 0)) + 52
    h = 116 if t2 else 70
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, w - 1, h - 1], 18, fill=(10, 18, 32, 242), outline=LIME + (255,), width=3)
    d.text((26, 14), t1, font=a, fill=(255, 255, 255))
    if t2: d.text((26, 66), t2, font=b, fill=(190, 205, 222))
    return np.array(im)

def endcard(title, button):
    logo = Image.open(os.path.join(HERE, "logo.png")).convert("RGBA"); logo = logo.resize((340, int(logo.height * 340 / logo.width)))
    im = Image.new("RGBA", (W, 520), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rounded_rectangle([40, 0, W - 40, 519], 34, fill=(10, 18, 32, 248), outline=LIME + (255,), width=3)
    d.rounded_rectangle([W // 2 - 200, 40, W // 2 + 200, 40 + logo.height + 28], 24, fill=(255, 255, 255, 255))
    im.alpha_composite(logo, (W // 2 - 170, 54))
    tf = font("Bold", 50); y = 250
    for l in wrap(d, title, tf, W - 160): d.text(((W - d.textlength(l, font=tf)) / 2, y), l, font=tf, fill=(255, 255, 255)); y += 62
    bf = font("Bold", 48); bw = d.textlength(button, font=bf); y += 22
    d.rounded_rectangle([(W - bw) / 2 - 56, y, (W + bw) / 2 + 56, y + 100], 50, fill=LIME + (255,))
    d.text(((W - bw) / 2, y + 22), button, font=bf, fill=BG)
    return np.array(im)

CUR = np.array([[0, 0], [0, 34], [9, 26], [15, 40], [21, 37], [15, 24], [26, 24]], np.float32) * 1.6

def render(spec, shots, out):
    imgs = [cv2.imread(s["png"]) for s in shots]
    tag = spec["tag"].upper()
    heads = [header(tag, spec["hook"], spec["hook_sub"])] + [header(tag, s["head"], s.get("sub", "")) for s in shots]
    labels = [[label(c["t1"], c.get("t2", "")) for c in s["calls"]] for s in shots]
    endl = endcard(spec["end_title"], spec["end_button"])
    foot = Image.new("RGBA", (W, H - WY1), (0, 0, 0, 0))
    ImageDraw.Draw(foot).text((60, 34), spec.get("footer", "Real screens from the Shell Key demo · sample data"), font=font("Medium", 27), fill=(120, 138, 160))
    foot = np.array(foot)
    n = len(shots); L = SCENES_F // n

    def cam_for(box, zw):
        w = min(zw or CAMW, CAMW); h = w * WH / WW
        cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
        return [min(max(cx - w / 2, 0), PW - w), min(max(cy - h / 2, 0), PH - h), w]
    def view(i, cam):
        x, y, w = cam; s = WW / w
        M = np.float32([[s * 0.5, 0, -x * s], [0, s * 0.5, -y * s]])
        return cv2.warpAffine(imgs[i], M, (WW, WH), flags=cv2.INTER_AREA if s < 2 else cv2.INTER_LINEAR)
    def tow(cam, px, py): x, y, w = cam; s = WW / w; return (px - x) * s, (py - y) * s + WY0
    focus = [cam_for(s["fbox"], s.get("zoom")) for s in shots]
    start = [0, 0, CAMW]

    # opener: an animated schedule made here ("kinetic"), or a Veo clip from video/openers
    kinetic = spec["opener"] == "kinetic"
    op = os.path.join(ROOT, "video", "openers", spec["opener"] + ".mp4")
    tmp = out[:-4] + ".tmp.mp4"
    enc = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", "30", "-i", "-",
                            "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", tmp], stdin=subprocess.PIPE)
    last = None
    if kinetic:
        from motion import Kinetic
        K = Kinetic(W, H, spec.get("hook_stat"), top=0.34, stat_y=0.58)
        for i in range(OPEN_F):
            fr = K.frame(i, OPEN_F); a = ease(i / 8); paste(fr, heads[0], 0, -14 * (1 - a), a); last = fr; enc.stdin.write(fr.tobytes())
    else:
        pr = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-ss", str(spec.get("opener_start", 0.3)), "-i", op, "-vf", "fps=30,scale=1080:1920",
                               "-frames:v", str(OPEN_F), "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE)
        shade = np.concatenate([np.full(420, 0.22), np.linspace(0.22, 1, 340)])[:, None, None]
        for i in range(OPEN_F):
            b = pr.stdout.read(W * H * 3)
            fr = np.frombuffer(b, np.uint8).reshape(H, W, 3).copy() if len(b) == W * H * 3 else last.copy()
            fr[:760] = (fr[:760] * shade).astype(np.uint8)
            a = ease(i / 8); paste(fr, heads[0], 0, -14 * (1 - a), a); last = fr; enc.stdin.write(fr.tobytes())
        pr.wait()
    opener_last = last
    total = SCENES_F + TAIL_F; END_AT = SCENES_F - 12
    for f in range(total):
        k = min(f // L, n - 1); t = f - k * L
        fr = np.empty((H, W, 3), np.uint8); fr[:] = BG[::-1]
        sc = shots[k]; prev_cam = focus[k - 1] if k else start
        if k and sc.get("navxy"):
            nx, ny = sc["navxy"]; navcam = [0, min(max(ny - CAMW * WH / WW / 2, 0), PH - CAMW * WH / WW), CAMW]
            if t < 30: cam = lerp(prev_cam, navcam, ease(t / 22)); v = view(k - 1, cam)
            else: cam = lerp(navcam, focus[k], ease((t - 34) / 30)); v = view(k, cam)
            if 30 <= t < 38: v = cv2.addWeighted(view(k - 1, navcam), 1 - (t - 30) / 8, v, (t - 30) / 8, 0)
            fr[WY0:WY1] = v
            if 2 <= t < 40:   # pointer moves to the menu item and clicks
                p0 = (prev_cam[0] + prev_cam[2] * 0.6, prev_cam[1] + prev_cam[2] * WH / WW * 0.55)
                px, py = lerp(p0, (nx + 6, ny + 4), ease((t - 2) / 22)); cx, cy = tow(cam if t < 30 else navcam, px, py)
                if t >= 25:
                    r = int(10 + (t - 25) * 3.5); al = max(0, 1 - (t - 25) / 14); ov = fr.copy()
                    cv2.circle(ov, (int(cx), int(cy)), r, (18, 255, 163), 5, cv2.LINE_AA); fr[:] = cv2.addWeighted(ov, al, fr, 1 - al, 0)
                pts = (CUR + [cx, cy]).astype(np.int32)
                cv2.fillPoly(fr, [pts], (255, 255, 255), cv2.LINE_AA); cv2.polylines(fr, [pts], True, (0, 0, 0), 2, cv2.LINE_AA)
            c0 = 66
        else:
            cam = lerp(prev_cam, focus[k], ease((t - 6) / 34)); v = view(k, cam)
            if k and t < 8: v = cv2.addWeighted(view(k - 1, prev_cam), 1 - t / 8, v, t / 8, 0)
            fr[WY0:WY1] = v; c0 = 44
        if f < 10: fr = cv2.addWeighted(opener_last, 1 - f / 10, fr, f / 10, 0)
        # callouts
        for j, c in enumerate(sc["calls"]):
            a = ease((t - c0 - j * 16) / 10) * (1 - ease((t - L + 6) / 6) if k < n - 1 else 1)
            if f >= END_AT: a *= 1 - ease((f - END_AT) / 8)
            if a <= 0: continue
            bx = c["box"]; x0, y0 = tow(cam, bx[0] - 6, bx[1] - 6); x1, y1 = tow(cam, bx[2] + 6, bx[3] + 6)
            ov = fr.copy(); cv2.rectangle(ov, (int(x0), int(y0)), (int(x1), int(y1)), (18, 255, 163), 6, cv2.LINE_AA)
            fr[:] = cv2.addWeighted(ov, a, fr, 1 - a, 0)
            lb = labels[k][j]; lx = min(max(x0, 30), W - 30 - lb.shape[1])
            ly = y1 + 20 if c.get("side", "below") == "below" else y0 - 20 - lb.shape[0]
            ly = min(max(ly, WY0 + 10), WY1 - lb.shape[0] - 10)
            paste(fr, lb, lx, ly + 14 * (1 - a), a)
        # header text for this scene
        a = ease(t / 10)
        if t < 10: paste(fr, heads[k] if k else heads[0], 0, 0, 1 - a)
        paste(fr, heads[k + 1], 0, -14 * (1 - a), a)
        paste(fr, foot, 0, WY1)
        if f >= END_AT:
            a = ease((f - END_AT) / 12); paste(fr, endl, 0, WY1 - 560 + 40 * (1 - a), a)
        enc.stdin.write(fr.tobytes())
    enc.stdin.close(); enc.wait()
    # sound: the opener's real sound, fading out under the screens
    dur = (OPEN_F + SCENES_F + TAIL_F) / FPS
    if kinetic:
        r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp, "-f", "lavfi", "-i", f"anullsrc=r=48000:cl=stereo", "-map", "0:v", "-map", "1:a",
                            "-c:v", "copy", "-c:a", "aac", "-b:a", "96k", "-shortest", "-movflags", "+faststart", out[:-4] + ".snd.mp4"])
    else:
        r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp, "-ss", str(spec.get("opener_start", 0.3)), "-i", op, "-filter_complex",
                            f"[1:a]atrim=0:4.2,asetpts=N/SR/TB,afade=t=out:st=3.0:d=1.2,apad=whole_dur={dur}[a]", "-map", "0:v", "-map", "[a]",
                            "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", out[:-4] + ".snd.mp4"])
    if r.returncode != 0: raise SystemExit("sound step failed for " + spec["id"])
    os.replace(out[:-4] + ".snd.mp4", out); os.remove(tmp)

# ------------------------------------------------------------------ carousel (swipe post, 1080x1350 slides)
CW, CH, CY0, CY1 = 1080, 1350, 430, 1250
def carousel(spec, shots):
    from motion import Kinetic
    tag = spec["tag"].upper(); n = len(shots) + 2; files = []
    def foot(fr, k):
        im = Image.new("RGBA", (CW, CH - CY1), (0, 0, 0, 0)); d = ImageDraw.Draw(im); f = font("Medium", 28)
        d.text((60, 32), "shellkey.company", font=f, fill=(150, 165, 185))
        t = f"{k} / {n}"; d.text((CW - 60 - d.textlength(t, font=f), 32), t, font=f, fill=(150, 165, 185))
        paste(fr, np.array(im), 0, CY1)
    def save(fr, k):
        p = os.path.join(ROOT, "assets", "post", f"car-{spec['id']}-{k}.jpg"); cv2.imwrite(p, fr, [cv2.IMWRITE_JPEG_QUALITY, 90]); files.append(p)
    K = Kinetic(CW, CH, spec.get("hook_stat"), seed=11, top=0.42, stat_y=0.64)
    fr = K.frame(70, 84)
    paste(fr, header(tag, spec["hook"], spec["hook_sub"])[:470], 0, 0)
    im = Image.new("RGBA", (CW, 120), (0, 0, 0, 0)); d = ImageDraw.Draw(im); f = font("Bold", 36); t = "Swipe to see how  \u2192"
    w = d.textlength(t, font=f); d.rounded_rectangle([(CW - w) / 2 - 40, 20, (CW + w) / 2 + 40, 100], 40, fill=LIME + (255,)); d.text(((CW - w) / 2, 38), t, font=f, fill=BG)
    paste(fr, np.array(im), 0, CH - 190); save(fr, 1)
    WWc, WHc = CW, CY1 - CY0; camw = 760
    for k, sc in enumerate(shots):
        img = cv2.imread(sc["png"]); w = min(sc.get("zoom") or camw, camw); h = w * WHc / WWc
        b = sc["fbox"]; cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
        cam = [min(max(cx - w / 2, 0), PW - w), min(max(cy - h / 2, 0), PH - h), w]; sx = WWc / w
        M = np.float32([[sx * 0.5, 0, -cam[0] * sx], [0, sx * 0.5, -cam[1] * sx]])
        fr = np.empty((CH, CW, 3), np.uint8); fr[:] = BG[::-1]
        fr[CY0:CY1] = cv2.warpAffine(img, M, (WWc, WHc), flags=cv2.INTER_AREA if sx < 2 else cv2.INTER_LINEAR)
        tw = lambda px, py: ((px - cam[0]) * sx, (py - cam[1]) * sx + CY0)
        for c in sc["calls"]:
            bx = c["box"]; x0, y0 = tw(bx[0] - 6, bx[1] - 6); x1, y1 = tw(bx[2] + 6, bx[3] + 6)
            cv2.rectangle(fr, (int(x0), int(y0)), (int(x1), int(y1)), (18, 255, 163), 6, cv2.LINE_AA)
            lb = label(c["t1"], c.get("t2", "")); lx = min(max(x0, 30), CW - 30 - lb.shape[1])
            ly = y1 + 20 if c.get("side", "below") == "below" else y0 - 20 - lb.shape[0]
            paste(fr, lb, lx, min(max(ly, CY0 + 10), CY1 - lb.shape[0] - 10))
        hd = header(tag, sc["head"], sc.get("sub", "")); paste(fr, hd[60:60 + CY0], 0, 0)
        foot(fr, k + 2); save(fr, k + 2)
    fr = Kinetic(CW, CH, None, seed=5, top=0.2).frame(60, 84); fr = (fr * 0.45).astype(np.uint8)
    e = endcard(spec["end_title"], spec["end_button"]); paste(fr, e, 0, (CH - e.shape[0]) // 2 - 40)
    if spec["end_button"] != "shellkey.company":
        im = Image.new("RGBA", (CW, 80), (0, 0, 0, 0)); d = ImageDraw.Draw(im); f = font("Bold", 40); t = "shellkey.company"
        d.text(((CW - d.textlength(t, font=f)) / 2, 10), t, font=f, fill=(255, 255, 255)); paste(fr, np.array(im), 0, (CH + e.shape[0]) // 2 - 10)
    foot(fr, n); save(fr, n)
    # the same slides as one PDF, for LinkedIn document (swipe) posts
    pages = [Image.open(f).convert("RGB") for f in files]
    pages[0].save(os.path.join(ROOT, "assets", "post", f"car-{spec['id']}.pdf"), save_all=True, append_images=pages[1:], resolution=150)
    return files

# ------------------------------------------------------------------ library file for the website
def write_library(ads):
    vids, cars = [], []
    for a in ads:
        base = {"item": a["item"], "label": a["label"], "url": a["url"], "tags": a["tags"], "top": True}
        if os.path.exists(os.path.join(ROOT, "assets", "post", f"ad-{a['id']}.mp4")):
            vids.append(dict(base, id="ad-" + a["id"], kind="video", file=f"assets/post/ad-{a['id']}.mp4", a=a["caption_a"], b=a["caption_b"]))
        slides = sorted([f for f in os.listdir(os.path.join(ROOT, "assets", "post")) if f.startswith(f"car-{a['id']}-") and f.endswith(".jpg")],
                        key=lambda f: int(f.rsplit("-", 1)[1][:-4]))
        if slides:
            cars.append(dict(base, id="car-" + a["id"], kind="carousel", file="assets/post/" + slides[0], files=["assets/post/" + f for f in slides],
                             a=a.get("carousel_a") or a["caption_b"], b=a.get("carousel_b") or a["caption_a"]))
    # carousels go out on picture days (Mon, Fri), videos on Wednesday; start carousels two products later so the same product isn't back to back
    cars = cars[2:] + cars[:2]
    lines = ["// MADE BY video/ads/make_ad.py. Do not edit by hand: change video/ads/ads.json and run it again.",
             "// Demo ads (videos) and carousels (swipe posts) from the real product demos. They go out before the older library.",
             "export const ADS = ["]
    lines += ["  " + json.dumps(e, ensure_ascii=False) + "," for e in vids + cars]
    lines.append("];")
    open(os.path.join(ROOT, "functions", "_ads.js"), "w").write("\n".join(lines) + "\n")

if __name__ == "__main__":
    ads = json.load(open(os.path.join(HERE, "ads.json")))["ads"]
    want = sys.argv[1:]
    work = os.path.join("/tmp", "ad-shots"); os.makedirs(work, exist_ok=True)
    for a in ads:
        out = os.path.join(ROOT, "assets", "post", f"ad-{a['id']}.mp4")
        car = os.path.join(ROOT, "assets", "post", f"car-{a['id']}-1.jpg")
        if want and a["id"] not in want: continue
        if not want and os.path.exists(out) and os.path.exists(car): continue
        if a["opener"] != "kinetic" and not os.path.exists(os.path.join(ROOT, "video", "openers", a["opener"] + ".mp4")):
            print("skip", a["id"], "- opener not made yet:", a["opener"]); continue
        print("making", a["id"]); shots = film(a, work)
        if want or not os.path.exists(out): render(a, shots, out)
        if want or not os.path.exists(car): carousel(a, shots)
    write_library(ads)
