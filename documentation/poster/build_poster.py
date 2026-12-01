"""
Builds documentation/poster/NahalWatch_poster.pptx (A1 portrait, 59.4 x 84.1 cm).

Starts from a copy of the ICSA example poster (template-ICSA.pptx) to keep its
Braude title band and logo, removes the rest, and lays out NahalWatch content.
Every number on the poster is computed here from nahalwatch-app/public/data — nothing typed by hand.
Screenshots come from documentation/poster/assets (captured from the running app).

    python documentation/poster/build_poster.py
"""
from __future__ import annotations

import json
import math
import statistics
from collections import Counter
from datetime import date
from pathlib import Path

from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Cm, Pt

ROOT = Path(__file__).resolve().parents[2]  # repo root
APP = ROOT / "nahalwatch-app"
HERE = Path(__file__).resolve().parent
ASSETS = HERE / "assets"
OUT = HERE / "NahalWatch_poster.pptx"
TODAY = date(2026, 11, 28)  # poster snapshot date; matches the app's "age" calculations

# ── Palette (app tokens + Braude navy from the template band) ────────────────
NAVY = RGBColor(0x2B, 0x27, 0x65)
GREEN = RGBColor(0x0B, 0x7A, 0x4B)
GREEN_SOFT = RGBColor(0xE3, 0xF3, 0xEA)
WATER = RGBColor(0x0B, 0x6F, 0xA4)
WATER_SOFT = RGBColor(0xE3, 0xF1, 0xF9)
BG = RGBColor(0xF3, 0xF6, 0xF4)
CARD = RGBColor(0xFF, 0xFF, 0xFF)
BORDER = RGBColor(0xD5, 0xE0, 0xD9)
FG = RGBColor(0x10, 0x21, 0x1A)
MUTED = RGBColor(0x4A, 0x5B, 0x53)
SAFE, SAFE_SOFT = RGBColor(0x15, 0x80, 0x3D), RGBColor(0xE5, 0xF5, 0xEA)
CAUTION, CAUTION_SOFT = RGBColor(0xB4, 0x53, 0x09), RGBColor(0xFD, 0xF1, 0xE1)
DANGER, DANGER_SOFT = RGBColor(0xC2, 0x26, 0x1D), RGBColor(0xFD, 0xE8, 0xE6)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
HEAD_FONT, BODY_FONT = "Georgia", "Calibri"  # same pairing as the template

# ── Data & stats (mirrors RULES in src/lib/quality.ts) ───────────────────────
stations = json.loads((APP / "public/data/stations.json").read_text(encoding="utf-8"))
meta = json.loads((APP / "public/data/meta.json").read_text(encoding="utf-8"))
series_dir = APP / "public/data/series"

# (key, amber_above, red_above) — MoH for fecal coliforms; Inbar stream-discharge avg / max for the rest.
LIMITS = [
    ("Fcoli", 200, 400), ("BODt", 10, 15), ("CODt", 70, 100), ("TSS105", 10, 15), ("NH4", 1.5, 2.5),
    ("Ntot", 10, 15), ("Ptot", 1, 2), ("Cl", 400, 480), ("Na", 200, 240), ("Minoil", 1.0, 1.5), ("ABS", 0.5, 1.0),
    ("Hg", 0.0005, 0.0025), ("Cr", 0.05, 0.25), ("Ni", 0.05, 0.25), ("Pb", 0.008, 0.04), ("Cd", 0.005, 0.025),
    ("Zn", 0.2, 1.0), ("As", 0.01, 0.05), ("Cu", 0.02, 0.1),
]


def status(sample: dict) -> str:
    v, q = sample["v"], sample.get("q", {})
    worst = 0
    for k, amber, red in LIMITS:
        if k in v and q.get(k) != "<":
            worst = max(worst, 2 if v[k] > red else 1 if v[k] > amber else 0)
    if "Do" in v and v["Do"] < 3:
        worst = 2
    if "pH" in v and not 7.0 <= v["pH"] <= 8.5:
        worst = 2
    if worst == 2:
        return "danger"
    if worst == 1:
        return "caution"
    return "unknown" if "Fcoli" not in v else "safe"


def age_days(d: str) -> int:
    return (TODAY - date.fromisoformat(d)).days


recent = [s for s in stations if age_days(s["latest"]["d"]) <= 3 * 365]
north = [s for s in recent if s["region"] == "north"]
north_counts = Counter(status(s["latest"]) for s in north)
north_measured = sum(north_counts[k] for k in ("safe", "caution", "danger"))


def pct(n: int, d: int) -> int:
    return round(100 * n / d) if d else 0


# All-time share of fecal-coliform samples above the 1,000 limit.
all_f = []
for s in stations:
    for smp in json.loads((series_dir / f"{s['id']}.json").read_text(encoding="utf-8")):
        if "Fcoli" in smp["v"]:
            all_f.append(smp["v"]["Fcoli"])
share_over_400 = pct(sum(1 for x in all_f if x > 400), len(all_f))


def backtest(samples: list[dict]):
    """Leave-one-year-out seasonal model (same as backtestSeasonal in src/lib/models.ts)."""
    wf = [s for s in samples if "Fcoli" in s["v"]]
    cls = lambda x: 2 if x > 400 else 1 if x > 200 else 0  # noqa: E731
    pairs = []
    for s in wf:
        pool = sorted(o["v"]["Fcoli"] for o in wf if o["d"][5:7] == s["d"][5:7] and o["d"][:4] != s["d"][:4])
        if pool:
            pairs.append((s["v"]["Fcoli"], pool[len(pool) // 2]))
    hits = sum(1 for m, p in pairs if cls(m) == cls(p))
    return pairs, hits


def red_caught(pairs):
    """(measured-red samples, of which the model also said red)."""
    red = [(m, p) for m, p in pairs if m > 400]
    return len(red), sum(1 for _, p in red if p > 400)


HERMON = next(s for s in stations if s["id"] == "s734")
hermon_pairs, hermon_hits = backtest(json.loads((series_dir / "s734.json").read_text(encoding="utf-8")))
hermon_acc = pct(hermon_hits, len(hermon_pairs))

tot_pairs = tot_hits = tot_red = tot_red_hit = 0
for s in stations:
    pr, h = backtest(json.loads((series_dir / f"{s['id']}.json").read_text(encoding="utf-8")))
    tot_pairs += len(pr)
    tot_hits += h
    r_n, r_h = red_caught(pr)
    tot_red += r_n
    tot_red_hit += r_h
overall_acc = pct(tot_hits, tot_pairs)

papers = json.loads((APP / "public/data/papers.json").read_text(encoding="utf-8"))

monthly = HERMON["fcoliMonthly"]
known = [(i, x) for i, x in enumerate(monthly) if x is not None]
peak_i, peak = max(known, key=lambda t: t[1])
low_i, low = min(known, key=lambda t: t[1])
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

STATS = {
    "rows": meta["rowCount"], "stations": meta["stationCount"], "streams": meta["streamCount"],
    "years": f"{meta['firstSample'][:4]}–{meta['lastSample'][:4]}",
    "north_safe": pct(north_counts["safe"], north_measured),
    "north_caution": pct(north_counts["caution"], north_measured),
    "north_danger": pct(north_counts["danger"], north_measured),
    "north_n": north_measured, "share_over_400": share_over_400, "fcoli_n": len(all_f),
    "hermon_acc": hermon_acc, "hermon_n": len(hermon_pairs), "overall_acc": overall_acc, "overall_n": tot_pairs,
    "official_coords": sum(1 for s in stations if not s["approxLocation"]),
    "red_n": tot_red, "red_caught": pct(tot_red_hit, tot_red),
    "papers": len(papers["papers"]), "passages": len(papers["chunks"]),
    "last_sample": date.fromisoformat(meta["lastSample"]).strftime("%B %Y"),
    "peak_month": MONTHS[peak_i], "peak": peak, "low_month": MONTHS[low_i], "low": low,
}
print(json.dumps(STATS, indent=2, ensure_ascii=False))

# ── Presentation helpers ─────────────────────────────────────────────────────
prs = Presentation(HERE / "template-ICSA.pptx")
slide = prs.slides[0]
KEEP = {"Google Shape;86;p1", "Google Shape;180;p1"}  # navy title band, Braude logo
for shp in list(slide.shapes):
    if shp.name not in KEEP:
        shp._element.getparent().remove(shp._element)
# Drop timing/animation that referenced removed shapes.
for t in slide._element.findall("{http://schemas.openxmlformats.org/presentationml/2006/main}timing"):
    slide._element.remove(t)

band = next(s for s in slide.shapes if s.name == "Google Shape;86;p1")
logo = next(s for s in slide.shapes if s.name == "Google Shape;180;p1")
SW, SH = prs.slide_width, prs.slide_height
BAND_H = Cm(8.4)
band.left, band.top, band.width, band.height = 0, 0, SW, BAND_H
band.name = "Title band"

# Poster background (sent behind everything).
bg = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, SW, SH)
bg.fill.solid(); bg.fill.fore_color.rgb = BG; bg.line.fill.background(); bg.name = "Background"
slide.shapes._spTree.remove(bg._element); slide.shapes._spTree.insert(2, bg._element)


def text(x, y, w, h, runs, size=22, color=FG, bold=False, font=BODY_FONT, align=PP_ALIGN.LEFT,
         anchor=MSO_ANCHOR.TOP, name=None, spacing=1.08, after=0):
    """runs: str | list[paragraph]; paragraph: str | list[(text, {opts})]."""
    tb = slide.shapes.add_textbox(x, y, w, h)
    if name:
        tb.name = name
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = anchor
    paras = [runs] if isinstance(runs, str) else runs
    for i, para in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.line_spacing = spacing
        p.space_after = Pt(after)
        for t, o in ([(para, {})] if isinstance(para, str) else para):
            r = p.add_run()
            r.text = t
            f = r.font
            f.name = o.get("font", font)
            f.size = Pt(o.get("size", size))
            f.bold = o.get("bold", bold)
            f.italic = o.get("italic", False)
            f.color.rgb = o.get("color", color)
    return tb


def box(x, y, w, h, fill=CARD, line=BORDER, radius=0.035, name=None, shadow=False):
    s = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, x, y, w, h)
    s.adjustments[0] = radius
    s.fill.solid(); s.fill.fore_color.rgb = fill
    if line is None:
        s.line.fill.background()
    else:
        s.line.color.rgb = line; s.line.width = Pt(1.25)
    if not shadow:
        s.shadow.inherit = False
    if name:
        s.name = name
    s.text_frame.text = ""
    return s


def section(x, y, w, h, num, title, color=GREEN):
    """White card with a numbered circle and a serif heading; returns content origin."""
    box(x, y, w, h, name=f"Section {num} card")
    d = Cm(1.5)
    c = slide.shapes.add_shape(MSO_SHAPE.OVAL, x + Cm(0.9), y + Cm(0.8), d, d)
    c.fill.solid(); c.fill.fore_color.rgb = color; c.line.fill.background(); c.shadow.inherit = False
    c.name = f"Section {num} badge"
    tf = c.text_frame; tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]; p.alignment = PP_ALIGN.CENTER
    r = p.add_run(); r.text = str(num); r.font.size = Pt(26); r.font.bold = True; r.font.color.rgb = WHITE; r.font.name = BODY_FONT
    text(x + Cm(2.8), y + Cm(0.75), w - Cm(3.6), Cm(1.6), title, size=34, bold=True, color=color,
         font=HEAD_FONT, anchor=MSO_ANCHOR.MIDDLE, name=f"Section {num} title")
    return x + Cm(0.9), y + Cm(2.9), w - Cm(1.8)


def pill(x, y, w, h, label, fill, color, size=18):
    s = box(x, y, w, h, fill=fill, line=None, radius=0.5)
    tf = s.text_frame; tf.margin_left = tf.margin_right = Cm(0.2); tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]; p.alignment = PP_ALIGN.CENTER
    r = p.add_run(); r.text = label; r.font.size = Pt(size); r.font.bold = True; r.font.color.rgb = color; r.font.name = BODY_FONT
    return s


def picture(path, x, y, w=None, h=None, name=None, border=True):
    pic = slide.shapes.add_picture(str(path), x, y, w, h)
    if name:
        pic.name = name
    if border:
        pic.line.color.rgb = BORDER; pic.line.width = Pt(1.5)
    return pic


# ── Title band ───────────────────────────────────────────────────────────────
logo.left, logo.top = Cm(1.2), Cm(2.2)
logo.width, logo.height = Cm(13.0), int(Cm(13.0) * 237 / 1004)
icon = picture(APP / "public/icons/icon-512.png", SW - Cm(1.2) - Cm(5.6), Cm(1.4), Cm(5.6), Cm(5.6), name="App icon", border=False)
text(Cm(15.2), Cm(0.6), Cm(36.0), Cm(2.6), [[("NahalWatch", {"size": 84, "bold": True, "font": HEAD_FONT})]],
     color=WHITE, align=PP_ALIGN.CENTER, name="Title")
text(Cm(15.2), Cm(4.1), Cm(36.0), Cm(1.4),
     "Is the stream safe to swim in today? 30 years of Israeli monitoring data on one traffic-light map",
     size=26, color=RGBColor(0xDD, 0xE6, 0xF5), align=PP_ALIGN.CENTER, name="Subtitle")
text(Cm(15.2), Cm(5.9), Cm(36.0), Cm(1.2), [[("Adi Peled  ·  Shaked Malul  ·  Or Orbach", {"bold": True}),
     ("     |     Advisor: Dr. Naomi Unkelos-Shpigel", {})]],
     size=26, color=WHITE, align=PP_ALIGN.CENTER, name="Authors")

# ── Grid ─────────────────────────────────────────────────────────────────────
M, G = Cm(1.2), Cm(0.9)
COL = int((SW - 2 * M - 2 * G) / 3)
X1, X2, X3 = M, M + COL + G, M + 2 * (COL + G)
WIDE = 2 * COL + G
TOP = BAND_H + Cm(1.0)
FOOT_Y = SH - Cm(4.6)

# ── Column 1 ─────────────────────────────────────────────────────────────────
# 1. Project description
y = TOP; h = Cm(12.8)
cx, cy, cw = section(X1, y, COL, h, 1, "Project Description")
text(cx, cy, cw, h - Cm(3.4), [
    [("NahalWatch", {"bold": True}),
     (" is a public, no-login web app (PWA) that answers one question for hikers and families: "
      "can I go into the water at this stream today?", {})],
    [("Israel's monitoring data is published as raw spreadsheets that are hard to read. NahalWatch turns them into a "
      "green / amber / red map, where every color follows an official limit and every warning explains itself.", {})],
    [("Why it matters: in summer 2018 a leptospirosis outbreak in northern Israel was linked to contaminated "
      "streams (Dadon et al., 2018).", {"color": MUTED})],
], size=19, after=8)

# 2. The data (KPI tiles)
y = TOP + h + G; h = Cm(14.4)
cx, cy, cw = section(X1, y, COL, h, 2, "The Data", color=WATER)
tw = int((cw - Cm(0.6)) / 2); th = Cm(3.9)
for i, (num, lab) in enumerate([
    (f"{STATS['rows']:,}", "field & lab samples"), (str(STATS["stations"]), "monitoring stations"),
    (str(STATS["streams"]), "streams & groups"), (STATS["years"], "years of monitoring"),
]):
    tx = cx + (i % 2) * (tw + Cm(0.6)); ty = cy + (i // 2) * (th + Cm(0.5))
    box(tx, ty, tw, th, fill=WATER_SOFT, line=None, radius=0.1)
    text(tx, ty + Cm(0.35), tw, Cm(2.1), num, size=48 if len(num) < 8 else 40, bold=True, color=WATER, align=PP_ALIGN.CENTER, font=HEAD_FONT)
    text(tx, ty + Cm(2.55), tw, Cm(1.0), lab, size=19, color=MUTED, align=PP_ALIGN.CENTER)
text(cx, cy + 2 * th + Cm(0.8), cw, Cm(1.6),
     f"Ministry of Environmental Protection (data.gov.il), about {len(meta['parameters'])} parameters: "
     "bacteria, organic load, nutrients, oxygen, pH, minerals and metals.", size=17, color=MUTED)

# 3. Research questions (as defined in HW1)
y = y + h + G; h = Cm(16.6)
cx, cy, cw = section(X1, y, COL, h, 3, "Research Questions")
rqs = [
    ("RQ1", "Do fecal-coliform levels differ between spring and autumn samples?"),
    ("RQ2", "How does stream flow relate to fecal-coliform levels?"),
    ("RQ3", "Do physico-chemical measures (suspended solids, temperature, conductivity, dissolved O₂) predict fecal coliforms?"),
    ("RQ4", "Is the traffic-light status related to the region of the country?"),
    ("RQ5", "How well does the model forecast match field measurements?"),
]
ry = cy
for tag, q in rqs:
    rh = Cm(3.0) if len(q) > 75 else Cm(2.35)
    answered = tag == "RQ5"
    pill(cx, ry + Cm(0.1), Cm(2.4), Cm(1.1), tag, GREEN if answered else GREEN_SOFT, WHITE if answered else GREEN, size=18)
    text(cx + Cm(2.9), ry, cw - Cm(2.9), rh, q, size=19)
    ry += rh
text(cx, ry + Cm(0.2), cw, Cm(1.0), [[("■ ", {"color": GREEN}), ("answered in the app — see section 9", {})]],
     size=17, color=MUTED)

# 4. Requirements (the 5 FR + 5 NFR from HW1)
y = y + h + G; h = FOOT_Y - G - y
cx, cy, cw = section(X1, y, COL, h, 4, "Requirements")
fr = [
    "Traffic-light map of all monitoring stations, with region / status filters and search",
    "Station page: one-line status + “why?” — each parameter over its limit, the value, the limit and its source",
    "History chart with the official limit lines, and a table of the latest sample",
    "3-day fecal-coliform forecast (logistic growth) and model simulations compared with the field",
    "Updates feed, nearby safe alternative, navigation and share link",
]
nfr = [
    ("Availability", "viewed pages and data keep working offline"),
    ("Performance", "station page loads within 2 s on a cellular network"),
    ("Usability", "an answer in at most 3 taps, Hebrew right-to-left"),
    ("Accessibility", "WCAG 2.1 AA; status by icon + word, not color alone"),
    ("Reliability", "official limits in one tested file; every value dated"),
]
text(cx, cy, cw, Cm(1.0), "Functional", size=22, bold=True, color=GREEN)
text(cx, cy + Cm(1.2), cw, Cm(10.0), [[("✓  ", {"bold": True, "color": SAFE}), (t, {})] for t in fr], size=18, after=5)
ny = cy + Cm(11.2)
text(cx, ny, cw, Cm(1.0), "Non-functional", size=22, bold=True, color=GREEN)
text(cx, ny + Cm(1.2), cw, Cm(7.0), [[(f"{a}: ", {"bold": True}), (b, {"color": MUTED})] for a, b in nfr], size=18, after=5)

# ── Columns 2–3 ──────────────────────────────────────────────────────────────
# 5. The app (hero): four phone screens, one caption card under each
y = TOP; h = Cm(26.6)
cx, cy, cw = section(X2, y, WIDE, h, 5, "The App")
ph_h = Cm(17.6); ph_w = int(ph_h * 1170 / 2532); ph_gap = int((cw - 4 * ph_w) / 3)
screens = [
    ("phone-map.png", "Traffic-light map",
     "Green, amber or red from each station's latest sample. Opens on the Upper Jordan sources, where the Snir, Dan and Hermon meet."),
    ("phone-station.png", "Why red?",
     "Every parameter over its official limit, with the value, the limit and its source; forecast, nearby safe alternative, Waze."),
    ("phone-recent.png", "Recent samples",
     "The latest sample from every station, newest first, each with its main exceedance and limit; filter by region or warnings only."),
    ("phone-papers.png", "Ask the papers",
     f"A RAG chat over {STATS['papers']} open-access papers: exact quotes with page and APA citation; a short written answer when a Gemini key is set."),
]
cap_y = cy + ph_h + Cm(0.5)
cap_h = y + h - cap_y - Cm(0.7)
for i, (fn, t, d) in enumerate(screens):
    px = cx + i * (ph_w + ph_gap)
    picture(ASSETS / fn, px, cy, ph_w, ph_h, name=f"Screenshot {t}")
    soft, col = (GREEN_SOFT, GREEN) if i % 2 == 0 else (WATER_SOFT, WATER)
    box(px, cap_y, ph_w, cap_h, fill=soft, line=None, radius=0.08)
    text(px + Cm(0.4), cap_y + Cm(0.35), ph_w - Cm(0.8), cap_h - Cm(0.5),
         [[(t, {"bold": True, "size": 20, "color": col})], [(d, {"size": 15})]], after=2)

# 6. Architecture / data flow: monitoring data (top row) and the papers corpus (bottom row)
y = y + h + G; h = Cm(13.3)
cx, cy, cw = section(X2, y, WIDE, h, 6, "How It Works", color=WATER)


def flow(row_y, steps, row_h=Cm(3.6)):
    n = len(steps); aw = Cm(1.1)
    sw_ = int((cw - (n - 1) * (aw + Cm(0.4))) / n)
    for i, (t, d) in enumerate(steps):
        sx = cx + i * (sw_ + aw + Cm(0.4))
        box(sx, row_y, sw_, row_h, fill=WATER_SOFT if i % 2 == 0 else GREEN_SOFT, line=None, radius=0.1)
        text(sx + Cm(0.3), row_y + Cm(0.35), sw_ - Cm(0.6), row_h - Cm(0.5),
             [[(t, {"bold": True, "size": 18, "color": WATER if i % 2 == 0 else GREEN})]]
             + [[(line, {"size": 14, "color": MUTED})] for line in d.split("\n")],
             align=PP_ALIGN.CENTER, after=2)
        if i < n - 1:
            ar = slide.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, sx + sw_ + Cm(0.2), row_y + row_h / 2 - Cm(0.55), aw, Cm(1.1))
            ar.fill.solid(); ar.fill.fore_color.rgb = NAVY; ar.line.fill.background(); ar.shadow.inherit = False


text(cx, cy - Cm(0.2), cw, Cm(0.9), "Monitoring data", size=18, bold=True, color=NAVY)
flow(cy + Cm(0.8), [
    ("data.gov.il", f"stream monitoring\n{STATS['rows']:,} samples"),
    ("build-data script", f"clean, group, place on map\n({STATS['official_coords']} official coordinates)"),
    ("Static JSON", "station index +\nhistory per station"),
    ("Next.js PWA", f"{STATS['stations']} pre-rendered station\npages, service worker"),
    ("Phone", "home-screen install,\nno login, works offline"),
])
text(cx, cy + Cm(4.7), cw, Cm(0.9), "Ask the papers (RAG)", size=18, bold=True, color=NAVY)
flow(cy + Cm(5.7), [
    (f"{STATS['papers']} papers (PDF)", "open access,\nAPA from Google Scholar"),
    ("build-papers script", f"{STATS['passages']} passages,\neach keeps its page"),
    ("R · in the browser", "BM25 search, Hebrew\nor English, top 5 quotes"),
    ("A · /api/ask", "server adds the quotes\nto the prompt"),
    ("G · Gemini", "short answer citing [n];\nquotes only without a key"),
])
text(cx, cy + Cm(9.5), cw, Cm(0.9),
     "Stack: Next.js · React · TypeScript · Tailwind CSS · Leaflet + OpenStreetMap · Recharts · Gemini API (optional) · Vitest", size=16, color=MUTED, align=PP_ALIGN.CENTER)

# 7. Traffic-light rules (left) + 8. Models (right)
y = y + h + G; h = Cm(13.7)
cx, cy, cw = section(X2, y, COL, h, 7, "Official Limits")
text(cx, cy, cw, Cm(2.2), [
    [("Green ", {"bold": True, "color": SAFE}), ("all limits met · ", {}),
     ("Amber ", {"bold": True, "color": CAUTION}), ("above the target · ", {}),
     ("Red ", {"bold": True, "color": DANGER}), ("above the maximum", {})]], size=19)
rows = [("Parameter", "Amber above", "Red above"),
        ("Fecal coliforms*", "200", "400"), ("BOD", "10", "15"), ("COD", "70", "100"),
        ("Ammonia", "1.5", "2.5"), ("Total phosphorus", "1", "2"), ("Suspended solids", "10", "15"),
        ("Dissolved O₂", "—", "below 3")]
tbl = slide.shapes.add_table(len(rows), 3, cx, cy + Cm(1.9), cw, Cm(len(rows) * 1.0)).table
tbl.columns[0].width = int(cw * 0.46); tbl.columns[1].width = int(cw * 0.27); tbl.columns[2].width = cw - tbl.columns[0].width - tbl.columns[1].width
for r, row in enumerate(rows):
    for c, val in enumerate(row):
        cell = tbl.cell(r, c)
        cell.fill.solid()
        cell.fill.fore_color.rgb = NAVY if r == 0 else (CARD if r % 2 else BG)
        cell.margin_left = cell.margin_right = Cm(0.25); cell.margin_top = cell.margin_bottom = Cm(0.06)
        p = cell.text_frame.paragraphs[0]
        p.alignment = PP_ALIGN.LEFT if c == 0 else PP_ALIGN.CENTER
        run = p.add_run(); run.text = val
        run.font.size = Pt(17); run.font.name = BODY_FONT; run.font.bold = r == 0 or c == 2
        run.font.color.rgb = WHITE if r == 0 else DANGER if c == 2 else CAUTION if c == 1 and val != "—" else FG
text(cx, cy + Cm(1.9) + Cm(len(rows) * 1.0) + Cm(0.35), cw, Cm(2.4), [
    [("* Ministry of Health, streams (cfu/100 ml). Others: Inbar regulations 2010, discharge to streams (mg/l); "
      "metals, chloride, sodium, oil and detergents likewise.", {})]], size=13, color=MUTED)

cx, cy, cw = section(X3, y, COL, h, 8, "Ecological Models", color=WATER)
eqs = [
    ("Logistic growth — the 3-day forecast", "dN/dt = r·N·(1 − N/K)",
     "N₀ = last measured bacteria, K = the station's median for that month, r = 0.35 / day."),
    ("Lotka–Volterra — bacteria & grazers", "dB/dt = αB − βBP     dP/dt = δBP − γP",
     "Protozoa graze on bacteria: an interactive simulator shows the natural boom-and-bust cycle."),
]
for i, (t, eq, d) in enumerate(eqs):
    ey = cy + i * Cm(5.5)
    text(cx, ey, cw, Cm(1.0), t, size=21, bold=True, color=WATER)
    box(cx, ey + Cm(1.2), cw, Cm(1.8), fill=WATER_SOFT, line=None, radius=0.15)
    text(cx, ey + Cm(1.2), cw, Cm(1.8), eq, size=24, font="Cambria Math", align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, color=NAVY)
    text(cx, ey + Cm(3.25), cw, Cm(3.0), d, size=18, color=MUTED)

# 9. Findings: model vs field (chart) + key findings
y = y + h + G; h = FOOT_Y - G - y
cx, cy, cw = section(X2, y, COL, h, 9, "Model vs. Field")
cd = CategoryChartData()
cd.categories = MONTHS
cd.add_series("Median fecal coliforms", [x if x is not None else 0 for x in monthly])
gf = slide.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, cx, cy - Cm(0.3), cw, Cm(6.4), cd)
gf.name = "Hermon seasonality chart"
ch = gf.chart
ch.has_legend = False
ch.has_title = True
ch.chart_title.text_frame.text = "Hermon @ Kfar Szold: median fecal coliforms by month"
tr = ch.chart_title.text_frame.paragraphs[0].runs[0]
tr.font.size = Pt(17); tr.font.bold = True; tr.font.color.rgb = FG; tr.font.name = BODY_FONT
plot = ch.plots[0]; plot.gap_width = 40
plot.has_data_labels = True
dl = plot.data_labels; dl.font.size = Pt(12); dl.font.color.rgb = MUTED; dl.position = XL_LABEL_POSITION.OUTSIDE_END; dl.number_format = "#,##0"; dl.number_format_is_linked = False
for idx, x in enumerate(monthly):
    pt = plot.series[0].points[idx]
    pt.format.fill.solid()
    pt.format.fill.fore_color.rgb = DANGER if (x or 0) > 400 else CAUTION if (x or 0) > 200 else SAFE
for ax in (ch.category_axis, ch.value_axis):
    ax.tick_labels.font.size = Pt(13); ax.tick_labels.font.color.rgb = MUTED
    ax.format.line.color.rgb = BORDER
ch.value_axis.major_gridlines.format.line.color.rgb = BORDER
ch.value_axis.has_major_gridlines = True
kw = int((cw - Cm(0.6)) / 2)
for i, (num, lab, col, soft) in enumerate([
    (f"{STATS['hermon_acc']}%", f"correct light at Hermon\n({STATS['hermon_n']} samples)", SAFE, SAFE_SOFT),
    (f"{STATS['overall_acc']}%", f"correct light, all stations\n({STATS['overall_n']:,} samples)", WATER, WATER_SOFT),
]):
    kx_ = cx + i * (kw + Cm(0.6)); ky_ = cy + Cm(6.2)
    box(kx_, ky_, kw, Cm(3.1), fill=soft, line=None, radius=0.1)
    text(kx_, ky_ + Cm(0.1), kw, Cm(1.8), num, size=40, bold=True, color=col, align=PP_ALIGN.CENTER, font=HEAD_FONT)
    text(kx_, ky_ + Cm(1.85), kw, Cm(1.3), [[(line, {})] for line in lab.split("\n")], size=14, color=MUTED, align=PP_ALIGN.CENTER)

cx, cy, cw = section(X3, y, COL, h, 10, "Key Findings")
findings = [
    [("Northern streams: ", {"bold": True}),
     (f"of {STATS['north_n']} stations sampled in the last 3 years, {STATS['north_safe']}% are green, "
      f"{STATS['north_caution']}% amber and {STATS['north_danger']}% red.", {})],
    [("Seasonality: ", {"bold": True}),
     (f"at Hermon the median peaks in {STATS['peak_month']} ({STATS['peak']:,}) and is lowest in "
      f"{STATS['low_month']} ({STATS['low']:,} cfu/100 ml).", {})],
    [("Pollution is common: ", {"bold": True}),
     (f"{STATS['share_over_400']}% of all {STATS['fcoli_n']:,} fecal-coliform samples are above the Ministry of Health limit of 400.", {})],
    [("Model vs. field: ", {"bold": True}),
     (f"across all stations the seasonal model flagged {STATS['red_caught']}% of the {STATS['red_n']:,} samples "
      "that were actually red.", {})],
]
text(cx, cy, cw, Cm(6.2), findings, size=15, after=3)
box(cx, cy + Cm(6.4), cw, Cm(2.9), fill=CAUTION_SOFT, line=None, radius=0.08)
text(cx + Cm(0.4), cy + Cm(6.55), cw - Cm(0.8), Cm(2.7), [
    [("Limitations: ", {"bold": True, "color": CAUTION}),
     (f"no GPS in the source — {STATS['official_coords']} stations use official Water Authority coordinates, the rest are "
      f"estimated; newest sample: {STATS['last_sample']}; the color is the last sample, not live conditions.", {})]], size=14)

# ── Footer ───────────────────────────────────────────────────────────────────
fy = FOOT_Y + Cm(0.2)
box(M, fy, SW - 2 * M - Cm(6.4) - G, Cm(3.9), fill=NAVY, line=None, radius=0.12, name="Footer")
text(M + Cm(1.0), fy, SW - 2 * M - Cm(8.4) - G, Cm(3.9), [
    [("Department of Software Engineering", {"bold": True}),
     ("   ·   Braude College of Engineering, Karmiel", {})],
    [(f"Data: Israeli stream water-quality monitoring, {STATS['years']} · Map © OpenStreetMap contributors", {"size": 17, "color": RGBColor(0xC9, 0xD2, 0xEA)})],
], size=21, color=WHITE, anchor=MSO_ANCHOR.MIDDLE, after=4)
# QR to the live site, https://nahal-watch.vercel.app (assets/qr-site.png, made with segno:
# segno.make(url, error="m").save(..., scale=20, border=2, dark="#2B2765")). The GitHub QR,
# assets/qr-github.png, is kept in assets but not placed on the poster.
box(SW - M - Cm(6.4), fy, Cm(6.4), Cm(3.9), fill=CARD, line=NAVY, radius=0.12, name="QR card")
picture(ASSETS / "qr-site.png", SW - M - Cm(6.1), fy + Cm(0.3), Cm(3.3), Cm(3.3), name="QR live site", border=False)
text(SW - M - Cm(2.7), fy, Cm(2.5), Cm(3.9), [[("Open the", {"size": 14, "color": MUTED})], [("app", {"bold": True, "size": 18, "color": NAVY})]],
     align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)

prs.save(OUT)
print("saved", OUT)
