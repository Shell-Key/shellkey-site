# Shell Key motion graphics, made in-house (no Veo): an animated schedule background
# with a sweeping data-date line, plus a big counting number. Used as the ad opener
# ("opener": "kinetic" in ads.json) and as the first slide of each carousel.
import math, random
import cairocffi as cairo
import cv2, numpy as np

LIME = (163 / 255, 1.0, 18 / 255); CYAN = (0.0, 0.75, 1.0); RED = (1.0, 0.29, 0.29); NAVY = (9 / 255, 17 / 255, 31 / 255)
FONT = "Inter"

def _lanes(W, H, seed, top=0.30):
    rnd = random.Random(seed); lanes = []
    y0, y1 = int(H * top), int(H * 0.88)
    for i, y in enumerate(range(y0, y1, 54)):
        bars, x = [], rnd.uniform(-300, 40)
        while x < W + 600:
            ln = rnd.uniform(110, 380); kind = rnd.choices(["plan", "ok", "late"], [4, 5, 1.2])[0]
            bars.append([x, ln, kind, "%s%04d" % (rnd.choice("ABCEJLMPW"), rnd.randint(1000, 9990))])
            x += ln + rnd.uniform(40, 260)
        lanes.append((y, rnd.uniform(0.6, 2.4), bars))
    return lanes

def _rrect(c, x, y, w, h, r):
    c.new_sub_path(); c.arc(x + w - r, y + r, r, -math.pi / 2, 0); c.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    c.arc(x + r, y + h - r, r, math.pi / 2, math.pi); c.arc(x + r, y + r, r, math.pi, 1.5 * math.pi); c.close_path()

def _ease(t): t = min(1, max(0, t)); return t * t * (3 - 2 * t)

class Kinetic:
    def __init__(self, W, H, stat=None, seed=7, top=0.30, stat_y=0.52):
        self.W, self.H, self.stat, self.top, self.stat_y = W, H, stat or {}, top, stat_y
        self.lanes = _lanes(W, H, seed, top)
        # static grid, drawn once
        s = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H); c = cairo.Context(s)
        g = cairo.LinearGradient(0, 0, 0, H); g.add_color_stop_rgb(0, 0.02, 0.05, 0.10); g.add_color_stop_rgb(1, *NAVY)
        c.set_source(g); c.paint()
        c.set_source_rgba(1, 1, 1, 0.045); c.set_line_width(1)
        for x in range(0, W, 90): c.move_to(x + .5, 0); c.line_to(x + .5, H)
        for y in range(int(H * top) - 14, int(H * 0.88), 54): c.move_to(0, y + .5); c.line_to(W, y + .5)
        c.stroke()
        self.grid = np.ndarray((H, W, 4), np.uint8, s.get_data()).copy()

    def frame(self, i, n):
        W, H = self.W, self.H
        s = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H); c = cairo.Context(s)
        dd = W * (0.12 + 0.62 * _ease(i / max(1, n - 1)))          # data date line
        c.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD); c.set_font_size(15)
        for y, sp, bars in self.lanes:
            for x, ln, kind, aid in bars:
                bx = x - sp * i
                if bx > W or bx + ln < 0: continue
                col = {"plan": CYAN, "ok": LIME, "late": RED}[kind]
                a = 0.30 if kind == "plan" else 0.75
                if kind == "late" and bx + ln > dd: a = 0.55 + 0.4 * (0.5 + 0.5 * math.sin(i / 3))
                _rrect(c, bx, y, ln, 28, 8); c.set_source_rgba(*col, a); c.fill()
                if ln > 160:
                    c.set_source_rgba(0.02, 0.05, 0.1, 0.85); c.move_to(bx + 12, y + 20); c.show_text(aid)
        bars = np.ndarray((H, W, 4), np.uint8, s.get_data()).copy()
        # glow at quarter size
        q = cv2.resize(bars[..., :3], (W // 4, H // 4), interpolation=cv2.INTER_AREA)
        q = cv2.GaussianBlur(q, (0, 0), 6); glow = cv2.resize(q, (W, H), interpolation=cv2.INTER_LINEAR)
        out = cv2.add(self.grid[..., :3], glow)
        al = bars[..., 3:4].astype(np.uint16)
        out = ((bars[..., :3].astype(np.uint16) * 255 + out.astype(np.uint16) * (255 - al)) // 255).astype(np.uint8)
        # data date line + label + stat panel, drawn on top
        s2 = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H); c = cairo.Context(s2)
        c.set_source_rgba(*LIME, 0.95); c.set_line_width(4); c.move_to(dd, H * (self.top - 0.03)); c.line_to(dd, H * 0.9); c.stroke()
        c.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD); c.set_font_size(24)
        _rrect(c, dd - 82, H * (self.top - 0.03) - 46, 164, 40, 20); c.set_source_rgba(*LIME, 1); c.fill()
        c.set_source_rgb(*NAVY); c.move_to(dd - 64, H * (self.top - 0.03) - 18); c.show_text("DATA DATE")
        st = self.stat
        if st.get("value") is not None:
            a = _ease((i - 6) / 10)
            pw, ph = W - 160, 360; px, py = 80, H * self.stat_y - ph / 2 + 30 * (1 - a)
            _rrect(c, px, py, pw, ph, 34); c.set_source_rgba(0.03, 0.06, 0.12, 0.88 * a); c.fill_preserve()
            col = RED if st.get("color", "red") == "red" else LIME
            c.set_source_rgba(*col, a); c.set_line_width(4); c.stroke()
            v = st["value"]; shown = v * _ease((i - 8) / 34)
            txt = (st.get("prefix", "") + (f"{shown:.1f}" if isinstance(v, float) else f"{int(round(shown))}") + st.get("suffix", "")) if i < 42 else (st.get("prefix", "") + str(v) + st.get("suffix", ""))
            c.set_font_size(200); e = c.text_extents(txt); c.set_source_rgba(*col, a); c.move_to(W / 2 - e[4] / 2, py + 210); c.show_text(txt)
            c.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL); c.set_font_size(42)
            e = c.text_extents(st.get("label", "")); c.set_source_rgba(1, 1, 1, a); c.move_to(W / 2 - e[4] / 2, py + 300); c.show_text(st.get("label", ""))
        top = np.ndarray((H, W, 4), np.uint8, s2.get_data())
        al = top[..., 3:4].astype(np.uint16)
        return ((top[..., :3].astype(np.uint16) * 255 + out.astype(np.uint16) * (255 - al)) // 255).astype(np.uint8)
