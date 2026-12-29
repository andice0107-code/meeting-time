"""把 src/ 組成三個成品：
   ../index.html、../404.html   大家填時間的網頁（連結打開就是這一頁）
   ../plan/index.html           排程小幫手（網站版）
   ../guide/index.html          給特教老師看的使用說明（圖在 ../guide/img/，由 guide/shots.js 拍）
   ../IEP會議排程小幫手.html     排程小幫手（單一檔案版，不放進儲存庫）
   site.json 的 home 是收件箱代號，填了以後連結會變短。"""
import json, pathlib, re
root = pathlib.Path(__file__).resolve().parent
src = root / 'src'
g = lambda n: (src / n).read_text(encoding='utf-8').rstrip()
conf = json.loads((root / 'site.json').read_text(encoding='utf-8'))
HOME = f'<script>window.MEETING_BOX = {json.dumps(conf["home"])};</script>'

def page(title, head, css, body, scripts):
    js = '\n'.join(f'<script id="{i}">\n{g(f)}\n</script>' for i, f in scripts)
    return f'''<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{title}</title>
{head}
<style>
{chr(10).join(g(c) for c in css)}
</style>
</head>
<body>
{body}
{HOME}
{js}
</body>
</html>
'''

quiet = '<meta name="robots" content="noindex">\n<meta name="referrer" content="no-referrer">'
fill = page('請填寫可以開會的時間', quiet + '\n<meta property="og:title" content="請填寫可以開會的時間">\n<meta property="og:description" content="點開就能選，不用登入。">',
    ['base.css', 'fill.css'], '<div id="app"></div>', [('net', 'net.js'), ('fill', 'fill.js'), ('start', 'start.js')])

shell = '<header id="head"></header>\n<nav id="nav" aria-label="步驟"></nav>\n<main id="main"></main>\n<dialog id="dlg"></dialog>\n<dialog id="see" aria-label="對方看到的畫面"></dialog>\n<div id="toast" role="status" aria-live="polite"></div>'
parts = [('engine', 'engine.js'), ('demo', 'demo.js'), ('net', 'net.js'), ('box', 'server.gs'), ('fill', 'fill.js'), ('app', 'app.js')]
find = '<meta name="claude:search" content="A meeting scheduler for a school resource-class teacher, in Traditional Chinese. It gives every homeroom teacher, administrator and parent a personal link to mark when they are free, collects the answers, fills a blackboard-style timetable for many students at once, and says who to ask when a meeting does not fit. Opens with made-up sample data. Also called an IEP scheduling tool or timetable planner.">'
tool = lambda head: page('IEP 會議排程小幫手', head, ['base.css', 'style.css', 'fill.css'], shell, parts)

# 使用說明：guide.html 裡的 {{檔名|圖片說明|樣式}} 換成圖片，寬高從檔案讀，畫面才不會跳
def size(f):
    b = f.read_bytes(); n = lambda i, k: int.from_bytes(b[i:i + k], 'little')
    return {b'VP8 ': lambda: (n(26, 2) & 0x3fff, n(28, 2) & 0x3fff), b'VP8L': lambda: ((n(21, 4) & 0x3fff) + 1, (n(21, 4) >> 14 & 0x3fff) + 1), b'VP8X': lambda: (n(24, 3) + 1, n(27, 3) + 1)}[b[12:16]]()

def shot(m):
    name, alt, *kind = m[1].split('|'); w, h = size(root.parent / 'guide/img' / f'{name}.webp')
    return f'<a class="{" ".join(["shot", *kind])}" href="img/{name}.webp" target="_blank" rel="noopener"><img src="img/{name}.webp" width="{w // 2}" height="{h // 2}" alt="{alt}" loading="lazy"></a>'

spot = """<script>
/* 捲到哪一段，上面就標哪一段 */
const links = [...document.querySelectorAll('nav a')], parts = links.map(a => document.querySelector(a.hash));
const mark = () => { const i = Math.max(0, parts.findLastIndex ? parts.findLastIndex(x => x.getBoundingClientRect().top < innerHeight * .4) : 0); links.forEach((a, j) => { if (j === i) { if (!a.hasAttribute('aria-current')) { a.setAttribute('aria-current', 'true'); a.parentNode.scrollTo({ left: a.offsetLeft - 60 }); } } else a.removeAttribute('aria-current'); }); };
addEventListener('scroll', mark, { passive: true }); mark();
</script>"""
guide = f'''<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>IEP 會議排程小幫手使用說明</title>
{quiet}
<style>
{g('base.css')}
{(root / 'guide/guide.css').read_text(encoding='utf-8').rstrip()}
</style>
</head>
<body>
{re.sub(r'{{(.+?)}}', shot, (root / 'guide/guide.html').read_text(encoding='utf-8')).rstrip()}
{spot}
</body>
</html>
'''

out = {'guide/index.html': guide, 'index.html': fill, '404.html': fill, 'plan/index.html': tool(quiet), 'IEP會議排程小幫手.html': tool(find)}
for name, html in out.items():
    f = root.parent / name; f.parent.mkdir(parents=True, exist_ok=True); f.write_text(html, encoding='utf-8'); print(name, len(html.encode()))
