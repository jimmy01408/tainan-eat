"""把 src/ 組成 index.html 與 rate.html，並計算 CSP 雜湊。只用 Python 標準函式庫。"""
import base64, datetime, hashlib, json, pathlib, re
root = pathlib.Path(__file__).parent
src = root / 'src'
shops = json.loads((src / 'shops.json').read_text('utf-8'))
CATS = {'牛肉湯','羊肉湯','肉燥飯','米糕','意麵','鍋燒麵','土魠魚羹','擔仔麵','虱目魚・鹹粥','鴨肉','碗粿・粽','其他小吃','鍋物','台菜','甜點冰品','糕餅','飲料'}
ZONES = ['中西區', '安平區', '東區', '南區', '北區']
BAD = re.compile(r'[<>"\'`\\\x00-\x1f\x7f-\x9f\u061c\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]')
def need(ok, s):  # 不用 assert：python -O 會略過 assert
    if not ok: raise SystemExit(f'資料錯誤：{str(s)[:200]}')
def num(v): return isinstance(v, (int, float)) and not isinstance(v, bool)
def day(r, s):
    need(isinstance(r, list), s); end = -1
    for x in r:
        need(isinstance(x, list) and len(x) == 2 and all(type(v) is int for v in x), s)
        need(0 <= x[0] < 1440 and x[0] < x[1] <= x[0] + 1440 and x[0] >= end, s); end = x[1]
ids = set()
for s in shops:  # 資料驗證：格式不符就停止
    need(isinstance(s, dict) and set('ncioah') <= set(s) <= set('ncioahtkbxgrzw'), s)
    need(isinstance(s['i'], str) and re.fullmatch(r'ChIJ[A-Za-z0-9_-]{20,30}', s['i']) and s['i'] not in ids, s); ids.add(s['i'])
    need(isinstance(s['c'], list) and s['c'] and all(isinstance(c, str) for c in s['c']) and set(s['c']) <= CATS, s)
    need(isinstance(s['n'], str) and 0 < len(s['n']) <= 40 and not BAD.search(s['n']), s)
    need('t' not in s or isinstance(s['t'], str) and 0 < len(s['t']) <= 60 and not BAD.search(s['t']) and '&' not in s['t'], s)
    need('w' not in s or isinstance(s['w'], str) and 0 < len(s['w']) <= 60 and not BAD.search(s['w']) and '&' not in s['w'], s)
    need(all(num(s.get(k, 1)) and 1 <= s.get(k, 1) <= 5 for k in 'gr'), s)
    need(s.get('z', '東區') in ZONES and ('牛肉湯' not in s['c'] or 'z' in s and 'g' in s), s)
    need(all(s.get(k, 1) == 1 and type(s.get(k, 1)) is int for k in 'kb'), s)
    need(num(s['a']) and num(s['o']) and 22.8 < s['a'] < 23.4 and 120 < s['o'] < 120.4, s)
    need(isinstance(s['h'], list) and len(s['h']) == 7, s)
    for r in s['h']: day(r, s)
    need(isinstance(s.get('x', {}), dict), s)
    for k, r in s.get('x', {}).items():
        try: ok = re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', k) and datetime.date.fromisoformat(k)
        except ValueError: ok = False
        need(ok, s); day(r, s)
data = json.dumps(shops, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c').replace('\u2028', '').replace('\u2029', '')
beef = [[s['i'][-8:], s['n'], s['z'], s['g'], s.get('r', 0), s.get('w', '')] for s in shops if '牛肉湯' in s['c']]
need(len(beef) <= 95, '牛肉湯超過評比頁上限')  # 讀取上限 300 家＝名單外 200＋名單內 100
need(len({x[0] for x in beef}) == len(beef), '牛肉湯代號重複')
small = json.dumps(beef, ensure_ascii=False, separators=(',', ':'))
h = lambda t: 'sha256-' + base64.b64encode(hashlib.sha256(t.encode()).digest()).decode()
base = (src / 'style.css').read_text('utf-8')
def page(tpl, script, mark, value, css, out):
    js = (src / script).read_text('utf-8'); need(js.count(mark) == 1, script); js = js.replace(mark, value)
    need('</script' not in js.lower() and '</style' not in css.lower(), '樣板')
    html = (src / tpl).read_text('utf-8')
    for k, v in {'JS': h(js), 'CSS': h(css), 'STYLE': css, 'SCRIPT': js}.items():
        need(html.count('{{%s}}' % k) == 1, k)
        html = html.replace('{{%s}}' % k, v)
    (root / out).write_text(html, 'utf-8')
    print(out, len(html.encode()), 'bytes')
page('template.html', 'app.js', '/*DATA*/[]', data, base, 'index.html')
page('rate.html', 'rate.js', '/*SHOPS*/[]', small, base + (src / 'rate.css').read_text('utf-8'), 'rate.html')
print(len(shops), 'shops', len(beef), 'beef')
