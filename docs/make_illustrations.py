# /// script
# dependencies = []
# ///
"""README 用の使い方イラスト（SVG）を生成し、ヘッドレス Chrome で PNG に変換する。

実行: uv run docs/make_illustrations.py
出力: docs/svg/stepN.svg, docs/img/stepN.png
"""
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SVG_DIR = ROOT / "svg"
PNG_DIR = ROOT / "img"
W, H = 800, 520
SX, SY, SW, SH = 72, 40, 236, 440  # スマホ画面の位置とサイズ

FONT = "'Yu Gothic UI','BIZ UDGothic','Noto Sans JP','Hiragino Sans',sans-serif"
ACCENT = "#2f8cff"
MARK = "#ff8a00"
PANEL = "#1b2027"
LINE = "#2c333d"
DARK = "#111418"
DANGER = "#ff5a5a"


# ---------------- 共通パーツ ----------------
def text(x, y, s, size=10, fill="#e8ebef", weight="normal", anchor="start", extra=""):
    return (f'<text x="{x}" y="{y}" font-size="{size}" fill="{fill}" font-weight="{weight}" '
            f'text-anchor="{anchor}" {extra}>{s}</text>')


def marker(n, x, y):
    return (f'<g><circle cx="{x}" cy="{y}" r="11" fill="{MARK}" stroke="#fff" stroke-width="2"/>'
            f'{text(x, y + 4.5, n, 13, "#fff", "bold", "middle")}</g>')


def header(count="0"):
    return (f'<rect x="0" y="0" width="{SW}" height="32" fill="#161a1f"/>'
            + text(12, 21, "名刺スキャンPDF", 11, weight="bold")
            + f'<text x="224" y="21" font-size="8" fill="#9aa3ae" text-anchor="end">'
              f'<tspan font-size="12" fill="#e8ebef" font-weight="bold">{count}</tspan> / 100 枚</text>')


def biz_card(x, y, w, h, rot=0):
    """名刺のイラスト"""
    s = w / 200
    g = (f'<g transform="translate({x + w / 2},{y + h / 2}) rotate({rot}) translate({-w / 2},{-h / 2})">'
         f'<rect width="{w}" height="{h}" rx="{4 * s}" fill="#fff"/>'
         f'<rect x="{12 * s}" y="{12 * s}" width="{22 * s}" height="{22 * s}" rx="{4 * s}" fill="{ACCENT}"/>'
         f'<rect x="{40 * s}" y="{16 * s}" width="{70 * s}" height="{5 * s}" rx="{2 * s}" fill="#9aa3ae"/>'
         f'<rect x="{40 * s}" y="{26 * s}" width="{50 * s}" height="{4 * s}" rx="{2 * s}" fill="#c6ccd3"/>'
         + text(20 * s, 72 * s, "山田 太郎", 22 * s, "#222", "bold")
         + f'<rect x="{20 * s}" y="{86 * s}" width="{110 * s}" height="{4 * s}" rx="{2 * s}" fill="#c6ccd3"/>'
           f'<rect x="{20 * s}" y="{96 * s}" width="{90 * s}" height="{4 * s}" rx="{2 * s}" fill="#c6ccd3"/>'
           f'<rect x="{20 * s}" y="{106 * s}" width="{120 * s}" height="{4 * s}" rx="{2 * s}" fill="#c6ccd3"/>'
           '</g>')
    return g


def phone(screen, marks=""):
    return (
        f'<rect x="{SX - 14}" y="{SY - 26}" width="{SW + 28}" height="{SH + 52}" rx="38" fill="#262b33"/>'
        f'<rect x="{SX - 10}" y="{SY - 22}" width="{SW + 20}" height="{SH + 44}" rx="34" fill="#0b0d10"/>'
        f'<rect x="{SX + SW / 2 - 34}" y="{SY - 14}" width="68" height="8" rx="4" fill="#262b33"/>'
        f'<clipPath id="scr"><rect x="0" y="0" width="{SW}" height="{SH}" rx="18"/></clipPath>'
        f'<g transform="translate({SX},{SY})"><g clip-path="url(#scr)">'
        f'<rect width="{SW}" height="{SH}" fill="{DARK}"/>{screen}</g>{marks}</g>'
    )


def side(step, title, callouts, tip=None):
    out = (f'<circle cx="392" cy="70" r="22" fill="{ACCENT}"/>'
           + text(392, 78, step, 22, "#fff", "bold", "middle")
           + text(428, 60, f"STEP {step}", 12, ACCENT, "bold")
           + text(428, 86, title, 26, "#1d2430", "bold"))
    y = 142
    for n, ttl, sub in callouts:
        out += marker(n, 392, y - 6) + text(414, y, ttl, 17, "#1d2430", "bold")
        for i, line in enumerate(sub.split("\n")):
            out += text(414, y + 22 + i * 19, line, 13.5, "#5a6573")
        y += 40 + 19 * len(sub.split("\n")) + 12
    if tip:
        out += (f'<rect x="380" y="{y - 14}" width="390" height="{14 + 20 * len(tip.split(chr(10)))}" rx="10" fill="#e7f1ff"/>'
                f'<rect x="392" y="{y - 4}" width="34" height="17" rx="8.5" fill="{ACCENT}"/>'
                + text(409, y + 8.5, "TIP", 10, "#fff", "bold", "middle"))
        for i, line in enumerate(tip.split("\n")):
            out += text(434, y + 9 + i * 20, line, 13, "#2b4a73")
    return out


def svg(body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
            f'font-family="{FONT}">'
            f'<rect width="{W}" height="{H}" rx="24" fill="#f4f6f9"/>{body}</svg>')


def button(x, y, w, h, label, primary=False, size=8.5, icon=""):
    fill = ACCENT if primary else PANEL
    stroke = ACCENT if primary else LINE
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="8" fill="{fill}" stroke="{stroke}"/>'
            + icon + text(x + w / 2, y + h / 2 + (10 if icon else 3.5), label, size, "#fff", "bold" if primary else "normal", "middle"))


def doc_icon(cx, cy, color="#fff"):
    return (f'<path d="M{cx - 6} {cy - 8} h8 l5 5 v11 h-13 z" fill="none" stroke="{color}" stroke-width="1.6" stroke-linejoin="round"/>'
            f'<path d="M{cx + 2} {cy - 8} v5 h5" fill="none" stroke="{color}" stroke-width="1.6"/>')


def photo_icon(cx, cy, color="#fff"):
    return (f'<rect x="{cx - 8}" y="{cy - 7}" width="16" height="13" rx="2" fill="none" stroke="{color}" stroke-width="1.6"/>'
            f'<path d="M{cx - 6} {cy + 4} l4 -5 l3 3 l2 -2 l4 4" fill="none" stroke="{color}" stroke-width="1.4"/>')


def controls(y, highlight_pdf=False):
    glow = (f'<rect x="158" y="{y - 4}" width="68" height="54" rx="11" fill="none" stroke="{MARK}" stroke-width="2.5"/>'
            if highlight_pdf else "")
    return (button(14, y, 60, 46, "写真を選ぶ", icon=photo_icon(44, y + 16))
            + f'<circle cx="118" cy="{y + 23}" r="27" fill="#fff"/>'
              f'<circle cx="118" cy="{y + 23}" r="22" fill="none" stroke="{DARK}" stroke-width="3"/>'
            + button(162, y, 60, 46, "PDF作成", primary=True, icon=doc_icon(192, y + 17)) + glow)


def thumb_small(x, y, n):
    return (f'<rect x="{x}" y="{y}" width="66" height="58" rx="6" fill="{PANEL}" stroke="{LINE}"/>'
            f'<rect x="{x + 1}" y="{y + 1}" width="64" height="40" rx="5" fill="#000"/>'
            + biz_card(x + 12, y + 7, 42, 25)
            + f'<rect x="{x + 3}" y="{y + 3}" width="12" height="10" rx="5" fill="rgba(0,0,0,.65)"/>'
            + text(x + 9, y + 11, n, 7, anchor="middle")
            + f'<line x1="{x}" y1="{y + 42}" x2="{x + 66}" y2="{y + 42}" stroke="{LINE}"/>')


def viewfinder(y0, h, card=True):
    """机の上の名刺とガイド枠"""
    gw = min(SW * 0.88, h * 0.84 * 91 / 55)
    gh = gw * 55 / 91
    gx = (SW - gw) / 2
    gy = y0 + (h - gh) / 2
    out = (f'<defs><linearGradient id="desk" x1="0" y1="0" x2="1" y2="1">'
           f'<stop offset="0" stop-color="#6d5544"/><stop offset="1" stop-color="#3f3027"/></linearGradient></defs>'
           f'<rect x="0" y="{y0}" width="{SW}" height="{h}" fill="url(#desk)"/>')
    if card:
        out += biz_card(gx + 6, gy + 5, gw - 12, gh - 10, rot=-2)
    out += (f'<path fill-rule="evenodd" fill="rgba(0,0,0,.45)" d="M0 {y0} h{SW} v{h} h{-SW} z '
            f'M{gx} {gy} v{gh} h{gw} v{-gh} z"/>'
            f'<rect x="{gx}" y="{gy}" width="{gw}" height="{gh}" rx="6" fill="none" stroke="#fff" stroke-width="2"/>')
    return out, (gx, gy, gw, gh)


# ---------------- 各ステップ ----------------
def step1():
    vf, _ = viewfinder(70, 250, card=False)
    screen = (
        f'<rect x="0" y="0" width="{SW}" height="38" fill="#1f2329"/>'
        f'<rect x="10" y="9" width="216" height="22" rx="11" fill="#33383f"/>'
        f'<rect x="22" y="17" width="7" height="6" rx="1" fill="#9aa3ae"/>'
        f'<path d="M23.5 17 v-2 a2 2 0 0 1 4 0 v2" fill="none" stroke="#9aa3ae" stroke-width="1.2"/>'
        + text(36, 24, "yugo-yamamoto.github.io/clearnrolll", 8.5, "#c9d0d8")
        + f'<g transform="translate(0,38)">{header("0")}</g>' + vf
        + f'<rect x="0" y="70" width="{SW}" height="370" fill="rgba(0,0,0,.45)"/>'
          f'<rect x="20" y="150" width="196" height="118" rx="14" fill="#f4f5f7"/>'
        + text(118, 180, "“yugo-yamamoto.github.io”が", 9.5, "#111", "bold", "middle")
        + text(118, 196, "カメラへのアクセスを", 9.5, "#111", "bold", "middle")
        + text(118, 212, "求めています", 9.5, "#111", "bold", "middle")
        + f'<line x1="20" y1="230" x2="216" y2="230" stroke="#c9ccd1"/>'
          f'<line x1="118" y1="230" x2="118" y2="268" stroke="#c9ccd1"/>'
        + text(69, 254, "許可しない", 10, "#007aff", anchor="middle")
        + text(167, 254, "許可", 10.5, "#007aff", "bold", "middle")
        + f'<rect x="124" y="236" width="86" height="26" rx="8" fill="none" stroke="{MARK}" stroke-width="2"/>'
        + controls(330)
    )
    marks = marker("A", 220, 10) + marker("B", 210, 236)
    # QRコードのアイコン（右下）
    qr = '<g transform="translate(682,392)">' + '<rect width="80" height="80" rx="8" fill="#fff" stroke="#d5dae1"/>'
    for fx, fy in [(8, 8), (50, 8), (8, 50)]:
        qr += (f'<rect x="{fx}" y="{fy}" width="22" height="22" fill="#1d2430"/>'
               f'<rect x="{fx + 4}" y="{fy + 4}" width="14" height="14" fill="#fff"/>'
               f'<rect x="{fx + 7}" y="{fy + 7}" width="8" height="8" fill="#1d2430"/>')
    bits = [(34, 8), (40, 14), (34, 22), (40, 34), (34, 40), (46, 40), (52, 46), (64, 40), (58, 52), (46, 58), (64, 64),
            (52, 64), (40, 52), (34, 64), (58, 34), (8, 34), (20, 40), (14, 34)]
    for bx, by in bits:
        qr += f'<rect x="{bx}" y="{by}" width="6" height="6" fill="#1d2430"/>'
    qr += '</g>'
    return svg(phone(screen, marks) + side("1", "アプリを開く", [
        ("A", "QRコードかURLでアプリを開く", "READMEのQRコードをスマホのカメラで\n読み取るだけでOK"),
        ("B", "カメラを「許可」する", "最初の1回だけ確認されます"),
    ], tip="ホーム画面に追加しておくと、\n次からアプリのようにすぐ開けます") + qr)


def step2():
    vf, (gx, gy, gw, gh) = viewfinder(32, 250)
    screen = (
        header("3") + vf + controls(292)
        + text(14, 362, "端末のカメラアプリで撮る", 8, ACCENT)
        + text(222, 362, "全て削除", 8, DANGER, anchor="end")
        + thumb_small(14, 374, "1") + thumb_small(85, 374, "2") + thumb_small(156, 374, "3")
    )
    marks = (marker("A", gx + gw - 2, gy + 2) + marker("B", 146, 296)
             + marker("C", 160, 16) + marker("D", 16, 294))
    return svg(phone(screen, marks) + side("2", "名刺を撮る", [
        ("A", "ガイド枠に名刺を合わせる", "枠の内側だけが切り取られて保存されます"),
        ("B", "シャッターをタップ", "押すたびに1ページ追加。\n続けてパシャパシャ撮れます"),
        ("C", "撮った枚数を確認", "最大100枚（100ページ）まで"),
        ("D", "アルバムから追加もできる", "撮影済みの写真をまとめて選べます"),
    ]))


def tool_icons(x, y, first=False, mark_row=False):
    cy = y + 15
    c = [x + 13, x + 39, x + 65, x + 91]
    dim = ' opacity="0.25"' if first else ""
    out = (f'<line x1="{x}" y1="{y}" x2="{x + 104}" y2="{y}" stroke="{LINE}"/>'
           + "".join(f'<line x1="{x + 26 * i}" y1="{y}" x2="{x + 26 * i}" y2="{y + 30}" stroke="{LINE}"/>' for i in (1, 2, 3))
           + f'<path d="M{c[0] + 4} {cy - 5} L{c[0] - 4} {cy} L{c[0] + 4} {cy + 5} z" fill="#e8ebef"{dim}/>'
           + f'<path d="M{c[1] + 5} {cy - 1} A5.5 5.5 0 1 1 {c[1] + 2.5} {cy - 5}" fill="none" stroke="#e8ebef" stroke-width="1.6"/>'
             f'<path d="M{c[1] + 0.5} {cy - 8.5} L{c[1] + 4} {cy - 5} L{c[1] + 0.5} {cy - 2}" fill="none" stroke="#e8ebef" stroke-width="1.6"/>'
           + f'<path d="M{c[2] - 4} {cy - 5} L{c[2] + 4} {cy} L{c[2] - 4} {cy + 5} z" fill="#e8ebef"/>'
           + f'<path d="M{c[3] - 4} {cy - 4} L{c[3] + 4} {cy + 4} M{c[3] + 4} {cy - 4} L{c[3] - 4} {cy + 4}" stroke="{DANGER}" stroke-width="1.8"/>')
    return out


def thumb_card(x, y, n, rot=0, first=False):
    out = (f'<rect x="{x}" y="{y}" width="104" height="118" rx="8" fill="{PANEL}" stroke="{LINE}"/>'
           f'<rect x="{x + 1}" y="{y + 1}" width="102" height="86" rx="7" fill="#000"/>')
    if rot:
        out += biz_card(x + 52 - 36, y + 44 - 22, 72, 44, rot=rot)
    else:
        out += biz_card(x + 14, y + 22, 76, 46)
    out += (f'<rect x="{x + 4}" y="{y + 4}" width="16" height="12" rx="6" fill="rgba(0,0,0,.65)"/>'
            + text(x + 12, y + 13, n, 8, anchor="middle") + tool_icons(x, y + 88, first))
    return out


def step3():
    screen = (
        header("6")
        + text(12, 50, "撮影した写真（タップで並べ替え・回転・削除）", 8, "#9aa3ae")
        + thumb_card(10, 60, "1", first=True) + thumb_card(122, 60, "2", rot=90)
        + thumb_card(10, 188, "3") + thumb_card(122, 188, "4")
        + thumb_card(10, 316, "5") + thumb_card(122, 316, "6")
        + f'<rect x="{122 + 1}" y="{60 + 88}" width="102" height="30" fill="none" stroke="{MARK}" stroke-width="2" rx="3"/>'
    )
    marks = marker("A", 10 + 65, 136) + marker("B", 122 + 39, 136) + marker("C", 10 + 91, 392)
    return svg(phone(screen, marks) + side("3", "並びを整える", [
        ("A", "◀ ▶ で順番を入れ替え", "PDFのページ順はこの並び順になります"),
        ("B", "⟳ で90°回転", "横向きに撮れた写真をまっすぐに"),
        ("C", "✕ で削除", "撮り直したいときは削除して再撮影"),
    ], tip="写真はブラウザ内に保存されるので、\nリロードしても消えません"))


def select_box(y, label):
    return (f'<rect x="18" y="{y}" width="200" height="22" rx="6" fill="{DARK}" stroke="{LINE}"/>'
            + text(26, y + 15, label, 9)
            + f'<path d="M204 {y + 9} l4 4 l4 -4" fill="none" stroke="#9aa3ae" stroke-width="1.4"/>')


def checkbox(y, label, checked):
    box = (f'<rect x="18" y="{y - 10}" width="12" height="12" rx="3" fill="{ACCENT if checked else DARK}" stroke="{ACCENT if checked else LINE}"/>'
           + (f'<path d="M20.5 {y - 4} l3 3 l5 -6" fill="none" stroke="#fff" stroke-width="1.6"/>' if checked else ""))
    return box + text(36, y, label, 9)


def step4():
    knob = 18 + 200 * (0.8 - 0.3) / 0.7
    screen = (
        header("6")
        + f'<rect x="8" y="42" width="220" height="392" rx="10" fill="{PANEL}" stroke="{LINE}"/>'
        + text(18, 64, "▾ 設定", 11, weight="bold")
        + f'<text x="18" y="88" font-size="9" fill="#9aa3ae">JPEG品質 <tspan fill="#e8ebef" font-weight="bold">80</tspan></text>'
        + f'<rect x="18" y="97" width="200" height="4" rx="2" fill="{LINE}"/>'
          f'<rect x="18" y="97" width="{knob - 18}" height="4" rx="2" fill="{ACCENT}"/>'
          f'<circle cx="{knob}" cy="99" r="7" fill="{ACCENT}" stroke="#fff" stroke-width="1.5"/>'
        + text(18, 126, "最大解像度（長辺）", 9, "#9aa3ae") + select_box(132, "2000px（標準）")
        + text(18, 172, "ページサイズ", 9, "#9aa3ae") + select_box(178, "写真に合わせる")
        + text(18, 218, "余白", 9, "#9aa3ae") + select_box(224, "なし")
        + checkbox(268, "グレースケールにする", False)
        + text(18, 296, "撮影ガイド枠", 9, "#9aa3ae") + select_box(302, "名刺（横）")
        + checkbox(346, "ガイド枠の内側だけを保存する", True)
        + text(18, 374, "ファイル名", 9, "#9aa3ae")
        + f'<rect x="18" y="380" width="200" height="22" rx="6" fill="{DARK}" stroke="{LINE}"/>'
        + text(26, 395, "scan_日時", 9, "#5d6672")
    )
    marks = marker("A", 214, 84) + marker("B", 214, 122) + marker("C", 214, 168) + marker("D", 214, 292)
    return svg(phone(screen, marks) + side("4", "必要なら設定", [
        ("A", "JPEG品質", "下げるほど軽く、上げるほど高画質（30〜100）"),
        ("B", "最大解像度", "写真の長辺のピクセル数（1200〜3200px）"),
        ("C", "ページサイズ・余白", "「写真に合わせる」または A4"),
        ("D", "撮影ガイド枠", "名刺（横・縦）／A4／なし"),
    ], tip="設定は自動で保存され、次回も引き継がれます"))


def step5():
    vf, _ = viewfinder(32, 120)
    screen = (
        header("12") + vf + controls(160, highlight_pdf=True)
        + f'<rect x="10" y="222" width="216" height="104" rx="10" fill="{PANEL}" stroke="{LINE}"/>'
          f'<rect x="20" y="234" width="196" height="5" rx="2.5" fill="{ACCENT}"/>'
        + text(20, 258, "完成：scan_20261202_153000.pdf", 8.5)
        + text(20, 272, "（12ページ / 2.4MB）", 8.5, "#9aa3ae")
        + button(20, 284, 82, 30, "ダウンロード", primary=True, size=8.5)
        + button(108, 284, 50, 30, "共有", size=8.5)
        + button(164, 284, 50, 30, "開く", size=8.5)
        + thumb_small(14, 340, "1") + thumb_small(85, 340, "2") + thumb_small(156, 340, "3")
    )
    marks = marker("A", 222, 160) + marker("B", 98, 284) + marker("C", 154, 284) + marker("D", 210, 284)
    pdf_stack = '<g transform="translate(690,388)">'
    for i in range(3, -1, -1):
        pdf_stack += (f'<rect x="{i * 7}" y="{-i * 7}" width="56" height="74" rx="5" fill="#fff" stroke="#c6ccd3"/>')
    pdf_stack += (f'<rect x="8" y="14" width="40" height="24" rx="2" fill="#dde3ea"/>'
                  f'<rect x="8" y="48" width="40" height="18" rx="4" fill="{DANGER}"/>'
                  + text(28, 61, "PDF", 11, "#fff", "bold", "middle") + '</g>')
    return svg(phone(screen, marks) + side("5", "PDFにする", [
        ("A", "「PDF作成」をタップ", "1枚＝1ページのPDFが1つできます"),
        ("B", "ダウンロード", "スマホに保存"),
        ("C", "共有", "LINE・メール・ドライブなどへ送る"),
        ("D", "開く", "その場で中身を確認"),
    ]) + pdf_stack)


def to_png(svg_path: Path, png_path: Path):
    chrome = shutil.which("google-chrome") or shutil.which("chromium") or shutil.which("chromium-browser")
    if not chrome:
        raise SystemExit("google-chrome が見つかりません")
    subprocess.run([
        chrome, "--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
        "--default-background-color=00000000", f"--window-size={W},{H}", "--force-device-scale-factor=2",
        f"--screenshot={png_path}", svg_path.as_uri(),
    ], check=True, capture_output=True)


def main():
    SVG_DIR.mkdir(exist_ok=True)
    PNG_DIR.mkdir(exist_ok=True)
    for i, fn in enumerate([step1, step2, step3, step4, step5], 1):
        s = SVG_DIR / f"step{i}.svg"
        p = PNG_DIR / f"step{i}.png"
        s.write_text(fn(), encoding="utf-8")
        to_png(s, p)
        print("wrote", s.relative_to(ROOT.parent), "->", p.relative_to(ROOT.parent))


if __name__ == "__main__":
    main()
