"""評比頁測試：python3 tests/rate.py。使用假名與隨機分數。"""
import functools, http.server, json, pathlib, random, re, shutil, subprocess, sys, threading
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).parent.parent
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=str(root)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_port}/rate.html'
bad = []
def ok(name, cond, info=''):
    print(('PASS ' if cond else 'FAIL ') + name, info if not cond else ''); cond or bad.append(name)
shops = [(s['i'][-8:], s['n']) for s in json.loads((root / 'src/shops.json').read_text('utf-8')) if '牛肉湯' in s['c']]
W = [2, 2, 1, 1, 1, 1, 1]; ITEMS = ['肉', '湯', '飯', '菜', '沾醬', '環境服務', 'CP 值']
random.seed(7)
def fnv(s):
    h = 2166136261
    for c in s: h = ((h ^ ord(c)) * 16777619) & 0xffffffff
    d = '0123456789abcdefghijklmnopqrstuvwxyz'; o = ''
    while h: h, r = divmod(h, 36); o = d[r] + o
    return o.rjust(7, '0')
import base64, hashlib
def pid(n): return base64.urlsafe_b64encode(hashlib.sha256(str(n).encode('utf-8', 'replace')).digest())[:8].decode()
def full(o): return [[pid(x[0]), x[0], T, x[1]] if isinstance(x, list) and len(x) == 2 else x for x in o] if isinstance(o, list) else o
def code(obj, raw=None):
    obj = full(obj)
    p = base64.urlsafe_b64encode(raw if raw is not None else json.dumps(obj, ensure_ascii=False, separators=(',', ':')).encode()).decode().rstrip('=')
    return f'NRT1={p}={fnv(p)}'
T = 1790000000
def ratings(ids): return [[i, ''.join(random.choice('123456789AA-') if k > 1 else random.choice('456789A') for k in range(7)), T + random.randrange(9999)] for i in ids]
def expect(people):  # 與網頁無關的獨立計分
    v = lambda c: 0 if c == '-' else 10 if c == 'A' else int(c)
    need = min(2, len(people)); tops = []; items = [[] for _ in W]
    for i, n in shops:
        rows = [s for _, r in people for j, s, _ in r if j == i]
        tot = [sum(v(c) * w for c, w in zip(s, W)) / sum(w for c, w in zip(s, W) if v(c)) for s in rows if v(s[0]) and v(s[1])]
        if tot and len(tot) >= need: tops.append((sum(tot) / len(tot), len(tot), n))
        for k in range(7):
            l = [v(s[k]) for s in rows if v(s[k])]
            if l and len(l) >= need: items[k].append((sum(l) / len(l), n))
    out = []
    for l in items: m = max((x[0] for x in l), default=0); out.append((round(m, 2), {n for a, n in l if abs(a - m) < 1e-9}))
    tops.sort(key=lambda x: -x[0]); cut = [t for t in tops if sum(o[0] > t[0] + 1e-9 for o in tops) < 3]
    return [(n, round(a, 2)) for a, _, n in cut], out
READ = """()=>({top:[...document.querySelectorAll('#top li:not(.empty)')].map(l=>[l.querySelector('h3').textContent,+l.querySelector('.big').textContent]),best:[...document.querySelectorAll('#best li')].map(l=>[+l.querySelector('strong').textContent,l.querySelector('span').textContent])})"""
def same(got, people):
    top, best = expect(people)
    g, t = dict(got['top']), dict(top)
    if g.keys() != t.keys() or any(abs(g[n] - t[n]) > .011 for n in g): return False  # 四捨五入方式不同，容許 0.01
    return all(abs(g[0] - b[0]) < .011 and (set(g[1].replace('（並列）', '').split('、')) == b[1] if b[1] else g[1] == '還沒有') for g, b in zip(got['best'], best))
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=shutil.which('google-chrome') or shutil.which('chromium'), args=['--no-sandbox'])
    def new(**k):
        c = br.new_context(viewport={'width': 390, 'height': 844}, **k); pg = c.new_page(); pg.errs = []; pg.reqs = []; pg.dlg = []; pg.yes = True
        pg.on('pageerror', lambda e: pg.errs.append(str(e))); pg.on('request', lambda r: pg.reqs.append(r.url))
        pg.on('dialog', lambda d: (pg.dlg.append(d.message), d.accept() if pg.yes else d.dismiss()))
        pg.add_init_script("window.G=0;for(const k of ['getCurrentPosition','watchPosition'])Geolocation.prototype[k]=()=>{window.G++}")
        pg.goto(URL); return c, pg
    def join(pg, t): pg.fill('#in', t); pg.click('#join'); return pg.inner_text('#swapmsg')
    def store(pg): return pg.evaluate("localStorage.getItem('beef-rating-1')")
    # 真人操作流程：三支手機
    c, pg = new(permissions=['clipboard-read', 'clipboard-write'])
    ok('初次開啟無錯誤、還沒有評分', not pg.errs and '還沒有評分' in pg.inner_text('#based'), pg.errs)
    pg.fill('#name', '測試甲'); pg.click('#add button'); pg.select_option('#shop', shops[0][0])
    for i, v in enumerate((9, 10, 8, 7, 6, 5, 4)): pg.locator('#scores .item').nth(i).locator('button').nth(v - 1).click()
    ok('總分計算正確（肉湯加倍）', '7.56' in pg.inner_text('#mine'), pg.inner_text('#mine'))
    pg.locator('#scores .item').nth(2).locator('button').nth(7).click(); ok('再點一次取消，該項不計入', '7.50' in pg.inner_text('#mine'), pg.inner_text('#mine'))
    pg.locator('#scores .item').nth(1).locator('button').nth(9).click(); ok('缺湯不算總分', '都評了' in pg.inner_text('#mine')); pg.locator('#scores .item').nth(1).locator('button').nth(9).click()
    pg.reload(); pg.select_option('#shop', shops[0][0]); ok('重新整理後評分還在', '7.50' in pg.inner_text('#mine'))
    pg.click('#copy'); pg.wait_for_function("document.getElementById('swapmsg').textContent.includes('已複製')"); clip = pg.evaluate('navigator.clipboard.readText()')
    c2, p2 = new(); m = join(p2, '小明 12:01\n' + clip + '\n謝謝'); ok('複製的代碼可在另一支手機合併', '測試甲' in m and '7.50' in p2.inner_text('#top'), m); c2.close()
    pg.click('#wipe'); ok('清除單店評分', pg.inner_text('#based') == '還沒有評分。'); pg.click('#drop'); ok('清除與刪除都要先確認', len(pg.dlg) == 2 and store(pg) == '[]')
    ok('全程零額外網路請求、未動用定位', set(pg.reqs) == {URL} and pg.evaluate('G') == 0, set(pg.reqs)); c.close()
    # 隨機資料與獨立計分比對，且合併順序不影響結果
    miss = []; order = []
    for r in range(25):
        ids = [i for i, _ in shops]; people = [[n, ratings(random.sample(ids, random.randint(3, 9 if r % 2 else 30)))] for n in ('甲', '乙', '丙')[:random.choice((1, 2, 3, 3))]]
        res = []
        for perm in (people, people[::-1]):
            c, pg = new(); join(pg, code([perm[0]])); [join(pg, code([x])) for x in perm[1:]]; join(pg, code(people)); res.append(pg.evaluate(READ)); c.close()
        if not same(res[0], people): miss.append((r, res[0], expect(people)))
        if res[0] != res[1]: order.append(r)
    ok('25 組隨機評分：總分前三與各項第一全對', not miss, miss[:1]); ok('合併順序不影響結果', not order, order)
    # 新舊版本
    A = shops[0][0]; c, pg = new(); join(pg, code([['乙', [[A, 'AA-----', T + 5]]]])); join(pg, code([['乙', [[A, '11-----', T]]]])); ok('舊代碼不會蓋掉新評分', '10.00' in pg.inner_text('#top'))
    ok('合併後不會自動選成別人', not pg.is_visible('#scorebox')); pg.click('#people button'); pg.reload(); ok('記得選過的人', pg.is_visible('#scorebox'))
    pg.fill('#name', '乙'); pg.click('#add button'); ok('已有同名時不會直接接手別人的評分', '已經有' in pg.inner_text('#addmsg') and pg.locator('#people button').count() == 1)
    m = join(pg, code([['twinidAA', '乙', T, [[A, '33-----', T + 99]]]])); ok('不同人同名會分開計算並提醒', '兩位都叫' in m and pg.locator('#people button').all_inner_texts().__len__() == 2 and '6.50' in pg.inner_text('#top'), pg.inner_text('#top'))
    pg.once('dialog', lambda d: None); pg.evaluate("window.prompt=()=>'新名字'"); pg.locator('#people button').first.click(); pg.click('#rename'); ok('可以改名且評分保留', '新名字' in pg.inner_text('#top') and '6.50' in pg.inner_text('#top')); c.close()
    # 斷掉的訊息：不能默默漏人；換行可以修復
    a, b = code([['甲', [[A, '99-----', T]]]]), code([['乙', [[A, '77-----', T]]]])
    c, pg = new(); res = [join(pg, a + '\n' + b[:-20]), join(pg, b[:-20] + '\n' + a), join(pg, a + '\n' + b[:30])]; ok('其中一段斷掉就全部不合併並說明', all('都沒有合併' in r for r in res) and not store(pg), res)
    m = join(pg, '阿甲 12:01\n' + a[:40] + '\n' + a[40:] + '\n謝謝\n' + b); ok('被換行切開的代碼可以修復', '已合併 2 人' in m, m); c.close()
    # 時鐘不準也要維持先後
    F = 4000000000; new7, new5 = code([['甲', [[A, '77-----', F]]]]), code([['甲', [[A, '55-----', F + 1]]]])
    for seq in ((new7, new5), (new5, new7), (new7 + '\n' + new5,)):
        c, pg = new(); [join(pg, x) for x in seq]; ok('時鐘過快時新分數仍優先', '5.00' in pg.inner_text('#top')); c.close()
    c, pg = new(); join(pg, new7); pg.click('#people button'); pg.select_option('#shop', A); pg.locator('#scores .item').first.locator('button').nth(4).click(); join(pg, new7); ok('自己改過的分數不會被舊代碼還原', '6.00' in pg.inner_text('#top'), pg.inner_text('#top')); c.close()
    # 塞滿名單外店家後再評分，重新整理仍讀得回來
    c, pg = new(); join(pg, code([['甲', [[f'u{i:07d}', '99-----', 10**12] for i in range(200)]]])); pg.click('#people button')
    for i, _ in shops: pg.select_option('#shop', i); pg.locator('#scores .item').first.locator('button').nth(4).click()
    pg.click('#people button'); pg.reload(); ok('塞滿後把整份名單評完，資料仍在', pg.locator('#people button').count() == 1 and not pg.is_visible('#lost')); c.close()
    # 存進去的一定讀得回來
    big = lambda s, n: [['大', [[f'{s}{i:07d}', '99-----', T] for i in range(n)]]]
    c, pg = new(); join(pg, code([['甲', [[A, '99-----', T]]]])); join(pg, code(big('x', 200))); keep = store(pg); m = join(pg, code(big('y', 1))); pg.reload(); ok('合併後超過上限會拒絕，資料不遺失', '超過上限' in m and store(pg) == keep and pg.locator('#people button').count() == 2, m); c.close()
    for n, off in {'快兩天': 2 * 86400000, '停在 2020 年': -220000000000}.items():
        c, pg = new(); pg.evaluate(f"{{const r=Date.now;Date.now=()=>r()+({off})}}"); pg.fill('#name', '甲'); pg.click('#add button'); pg.select_option('#shop', A)
        for k in (0, 1): pg.locator('#scores .item').nth(k).locator('button').nth(8).click()
        share = pg.evaluate("localStorage.getItem('beef-rating-1')"); pg.reload(); good = '9.00' in pg.inner_text('#top')
        c2, p2 = new(); join(p2, code(None, share.encode())); ok(f'手機時鐘{n}，評分不遺失也能合併', good and '9.00' in p2.inner_text('#top')); c2.close(); c.close()
    c, pg = new(); join(pg, code([['甲', [[A, '99-----', T]]]])); q = c.new_page(); q.goto(URL); q.evaluate("window.addEventListener('storage',e=>e.stopImmediatePropagation(),true)"); join(pg, code([['甲', [[A, '11-----', T + 9]]]])); q.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); ok('回到舊分頁會重新讀取', '1.00' in q.inner_text('#top')); q.close()
    m = join(pg, code([['丙', [['ZZZZZZZZ', '99-----', T]]]])); ok('名單外的店保留但不排名', '1 家不在' in m and 'ZZZZZZZZ' in store(pg)); c.close()
    # 惡意代碼：全部拒收且資料不變
    c, pg = new(); join(pg, code([['甲', [[A, '99-----', T]]]])); base = store(pg); g = [A, '99-----', T]
    evil = {'HTML 名字': [['<img src=x>', [g]]], '隱形名字': [['\u3164', [g]]], '只有符號': [['\u2800', [g]]], '過長名字': [['一二三四五六七八九', [g]]], '反向字元': [['a\u202eb', [g]]], '零寬字元': [['a\u200bb', [g]]], '空名字': [['', [g]]], '分數超出': [['乙', [[A, '0BZ9999', T]]]], '分數長度': [['乙', [[A, '9' * 99, T]]]], '分數是數字': [['乙', [[A, 9999999, T]]]],
     '負時間': [['乙', [[A, '99-----', -5]]]], '離譜時間': [['乙', [[A, '99-----', 10**13]]]], '識別碼異常': [['__proto__', '乙', T, [g]]], '小數時間': [['乙', [[A, '99-----', T + .5]]]], '店代號異常': [['乙', [['__proto__', '99-----', T]]]], '重複店': [['乙', [g, g]]], '重複人': [['乙', [g]], ['乙', [g]]], '少欄位': [[pid('乙'), '乙', T]], '七個人': [[str(i), [g]] for i in range(7)], '不是陣列': {'乙': [g]}, 'null': None, '過多店': [['乙', [[f'{i:08d}', '99-----', T] for i in range(301)]]], '好壞混合': [['乙', [g]], ['<b>', [g]]]}
    got = [k for k, v in evil.items() if '沒有合併' not in join(pg, code(v)) or store(pg) != base]
    good = code([['乙', [g]]]); raw = {'截斷': good[:-1], '開頭被切': good + '\n' + good[3:], '開頭斷行': good + '\nNR\nT1' + good[4:], '改一個字': good.replace('=W', '=X', 1), '空白': '', '純文字': '牛肉湯好吃', '非 UTF-8': code(None, b'\xff\xfe[]'), '巢狀炸彈': code(None, b'[' * 30000), '超長': good + 'x' * 130000}
    got += [k for k, v in raw.items() if '沒有合併' not in join(pg, v) or store(pg) != base]
    ok(f'{len(evil) + len(raw)} 種惡意或壞掉的代碼全部拒收、原資料不變', not got, got)
    m = join(pg, code([['__proto__', [g]]])); ok('特殊名字不污染物件', pg.evaluate("({}).x===undefined&&Object.keys(Object.prototype).length===0") and '__proto__'  not in pg.inner_text('#people'))
    m = join(pg, code([[str(i), [g]] for i in range(6)])); ok('超過 6 人不合併', '超過' in m and store(pg) == base)
    ok('惡意測試期間無執行錯誤', not pg.errs, pg.errs); c.close()
    # 存檔被竄改或不可用
    for n, js in {'壞 JSON': "localStorage.setItem('beef-rating-1','{x')", '惡意存檔': "localStorage.setItem('beef-rating-1',JSON.stringify([['<img src=x onerror=1>',[]]]))"}.items():
        c, pg = new(); pg.evaluate(js); pg.reload(); ok('存檔異常會提醒並保留原檔：' + n, not pg.errs and pg.is_visible('#lost') and pg.evaluate("!!localStorage.getItem('beef-rating-broken')")); c.close()
    c, pg = new(); pg.add_init_script("Storage.prototype.setItem=()=>{throw 1};Storage.prototype.getItem=()=>{throw 1}"); pg.goto(URL); pg.fill('#name', '甲'); pg.click('#add button'); ok('不能存檔時會提醒', pg.is_visible('#nosave') and not pg.errs); c.close()
    # 備註：跟著代碼走、不影響分數、不可注入
    def ncode(obj, raw=None):
        q = base64.urlsafe_b64encode(raw if raw is not None else json.dumps([[pid(n), r] for n, r in obj], ensure_ascii=False).encode()).decode().rstrip('=')
        return 'NRN1=' + re.sub(r'.{32}(?=.)', r'\g<0> ', q) + '=' + fnv(q)
    nstore = lambda pg: pg.evaluate("localStorage.getItem('beef-notes-1')")
    c, pg = new(permissions=['clipboard-read', 'clipboard-write']); pg.fill('#name', '甲'); pg.click('#add button'); ok('沒選店時不顯示備註欄', not pg.is_visible('#note')); pg.select_option('#shop', A)
    for k in (0, 1): pg.locator('#scores .item').nth(k).locator('button').nth(8).click()
    txt = '湯很甜 <b>"肉"</b> 👨‍👩‍👧 \u202e偏老\n要排隊e\u200e\u0301'; pg.click('#note'); pg.keyboard.insert_text(txt); clean = '湯很甜 <b>"肉"</b> 👨‍👩‍👧 偏老 要排隊é'
    pg.locator('#scores .item').nth(2).locator('button').nth(2).click(); ok('打完備註直接點分數不會落空', '3 分' in pg.locator('#scores .item').nth(2).inner_text())
    pg.click('summary'); ok('備註以純文字顯示在全部店家', f'甲：{clean}' in pg.inner_text('#all') and pg.locator('#all b').count() == 0, pg.inner_text('#all'))
    pg.reload(); pg.select_option('#shop', A); ok('重新整理後備註還在', pg.input_value('#note') == clean, pg.input_value('#note')); pg.select_option('#shop', shops[1][0]); ok('換店不會帶到別家的備註', pg.input_value('#note') == '')
    pg.fill('#note', '只寫備註'); ok('只寫備註也會列出，不列入排名', '只有備註' in pg.evaluate("document.getElementById('all').textContent") and pg.locator('#top li').count() == 1)
    pg.click('#copy'); pg.wait_for_function("document.getElementById('swapmsg').textContent.includes('已複製')"); clip = pg.evaluate('navigator.clipboard.readText()')
    c2, p2 = new(); m = join(p2, clip + '\n謝謝'); ok('備註可在另一支手機合併', '已合併 1 人' in m and nstore(p2) == nstore(pg) and clean in p2.evaluate("document.getElementById('all').textContent"), m)
    b4 = (store(p2), nstore(p2)); cut = clip.rstrip(); hdr = cut.index('NRN1=')
    res = [join(p2, x) for x in (cut[:-1], cut[:-30], cut[:hdr + 4], cut[:hdr + 5], cut[:hdr + 50], cut[:hdr] + cut[hdr + 5:], cut.replace('NRN1=', 'NRN1=A'))]; ok('備註段斷掉或被改就全部不合併', all('都沒有合併' in r for r in res) and (store(p2), nstore(p2)) == b4, res); c2.close()
    c2 = br.new_context(); p2 = c2.new_page(); old = subprocess.run(['git', 'show', '4d1a81b:rate.html'], cwd=root, capture_output=True).stdout; c2.route('**/rate.html', lambda rt: rt.fulfill(body=old, content_type='text/html')) if old else print('略過舊版比對：找不到舊版'); p2.goto(URL); m = join(p2, clip); ok('還沒更新的舊版頁面仍可合併評分', '已合併 1 人' in m and '7.80' in p2.inner_text('#top'), m); c2.close()
    pg.select_option('#shop', A); pg.click('#wipe'); ok('清除分數時保留備註', pg.input_value('#note') == clean); pg.fill('#note', ''); join(pg, clip); ok('刪掉的備註不會被舊代碼還原', pg.input_value('#note') == '')
    pg.click('#drop'); ok('刪除人時備註一起刪除', nstore(pg) == '[]'); ok('備註全程無額外網路請求', set(pg.reqs) == {URL} and not pg.errs, pg.errs); c.close()
    c, pg = new(); s0 = code([['甲', [[A, '99-----', T]]]]); join(pg, s0 + '\n' + ncode([['甲', [[A, '新', T + 5]]]])); join(pg, s0 + '\n' + ncode([['甲', [[A, '舊', T]]]])); ok('舊備註不會蓋掉新備註', '新' in nstore(pg) and '舊' not in nstore(pg)); b4 = (store(pg), nstore(pg))
    wrong = [ncode([['丁', [[A, 'x', T]]]]), ncode([['甲', [[A, 'a\u202eb', T]]]]), ncode([['甲', [[A, 'a\nb', T]]]]), ncode([['甲', [[A, '長' * 101, T]]]]), ncode([['甲', [[A, '好吃\U000e0069', T]]]]), ncode([['甲', [[A, 'a\u200bb', T]]]]), ncode([['甲', [[A, 5, T]]]]), ncode([['甲', [[A, 'x', -1]]]]), ncode([['甲', [['__proto__', 'x', T]]]]), ncode([['甲', [[A, 'x', T], [A, 'y', T]]]]), ncode(None, b'{}'), ncode(None, b'\xff'), ncode(None, b'[' * 30000)]
    res = [join(pg, s0 + '\n' + x) for x in wrong]; ok(f'{len(wrong)} 種惡意備註全部拒收、原資料不變', all('都沒有合併' in r for r in res) and (store(pg), nstore(pg)) == b4, res)
    pg.evaluate("localStorage.setItem('beef-notes-1','{x')"); pg.reload(); ok('備註存檔異常會提醒，評分不受影響', pg.is_visible('#lost') and '9.00' in pg.inner_text('#top') and pg.evaluate("localStorage.getItem('beef-notes-broken')") == '{x'); c.close()
    c, pg = new(permissions=['clipboard-read', 'clipboard-write']); ids = [i for i, _ in shops[:12]]; join(pg, code([[n, ratings(ids)] for n in '甲乙丙']) + '\n' + ncode([[n, [[i, '好' * 100, T] for i in ids]] for n in '甲乙丙'])); pg.locator('#people button').first.click(); pg.click('#copy'); pg.wait_for_function("document.getElementById('swapmsg').textContent.includes('已複製')"); clip = pg.evaluate('navigator.clipboard.readText()')
    c2, p2 = new(); m = join(p2, clip); ok('太長時只附自己的備註並說明', len(clip) <= 9500 and '只附上你自己的備註' in pg.inner_text('#swapmsg') and '已合併 3 人' in m and len(json.loads(nstore(p2))) == 1, (len(clip), m)); c2.close(); c.close()
    c, pg = new(); pg.evaluate("()=>{navigator.share=async x=>{window.S=x.text}}"); pg.evaluate("document.getElementById('share').hidden=false"); join(pg, code([[n, ratings(ids)] for n in '甲乙丙']) + '\n' + ncode([[n, [[i, '好' * 100, T] for i in ids]] for n in '甲乙丙'])); pg.locator('#people button').first.click(); pg.click('#share'); ok('分享時也會說明只附自己的備註', '只附上你自己的備註' in pg.inner_text('#swapmsg')); c.close()
    c, pg = new(); res = [join(pg, s0 + x) for x in ('\nN', '\nNR', '\nNRN', '\nNRN1')]; ok('斷在備註段開頭會拒收', all('都沒有合併' in r for r in res), res); ok('合併後會說明備註則數', '備註 0 則' in join(pg, s0) and '備註 1 則' in join(pg, s0 + '\n' + ncode([['甲', [[A, '好', T]]]])))
    ok('名單外的備註會說明', '1 家不在' in join(pg, s0 + '\n' + ncode([['甲', [['zzzzzzzz', '好', T]]]]))); ok('大量小段直接拒收', '都沒有合併' in join(pg, '\n'.join([s0] * 41)))
    pg.click('#people button'); pg.select_option('#shop', A); q = c.new_page(); q.goto(URL); q.select_option('#shop', A); pg.click('#note'); q.fill('#note', '另一頁改的'); pg.wait_for_timeout(300); pg.keyboard.press('End'); pg.keyboard.type('X'); ok('兩個分頁改同一則備註不會互蓋', '另一頁改的' in nstore(pg), nstore(pg)); q.close()
    pg.evaluate("localStorage.setItem('beef-rating-1','{x')"); pg.reload(); pg.fill('#name', '新人'); pg.click('#add button'); pg.reload(); join(pg, s0); ok('評分檔損壞時備註仍保留', '另一頁改的' in nstore(pg)); c.close()
    # 搜尋店家
    c, pg = new(); pg.fill('#name', '甲'); pg.click('#add button'); hits = lambda q: (pg.fill('#q', q), pg.locator('#hits button b').all_inner_texts())[1]
    lost = [n for _, n in shops if n not in hits(n[:20])]
    ok('每一家都能用店名搜到', not lost, lost)
    ok('部分店名、略字、分店、地區都搜得到', '旗哥牛肉湯' in hits('旗哥') and hits('鴻牛國華') == ['鴻牛溫體牛肉湯-國華店'] and '周鮮鮮 牛肉湯' in hits('周鮮鮮牛肉湯') and hits('文章　東寧') == ['文章牛肉湯 東寧旗艦店'] and hits('鴻牛 東區') == ['鴻牛溫體牛肉湯-東寧店'] and '台灣牛土產牛肉湯' in hits('臺灣牛'))
    ok('結果最多 8 家並說明總數', len(hits('牛肉湯')) == 8 and '先列 8 家' in pg.inner_text('#found')); ok('找不到會說明', hits('小籠包') == [] and '找不到' in pg.inner_text('#found'))
    odd = [hits(q) for q in ('<img src=x onerror=1>', '.*', '(((', '   ', '-')]; ok('特殊字元不會出錯或注入', not pg.errs and pg.locator('#hits img').count() == 0 and odd[3] == [] and odd[4] == [], odd)
    pg.fill('#q', '旗哥'); pg.click('#hits button'); ok('點結果就能評分，搜尋框清空', pg.input_value('#q') == '' and pg.locator('#hits button').count() == 0 and pg.input_value('#shop') == dict((n, i) for i, n in shops)['旗哥牛肉湯'] and pg.locator('#scores .item').count() == 7)
    pg.fill('#q', '鴻牛'); pg.locator('#scores .item').first.locator('button').nth(8).click(); ok('評分時不會清掉輸入中的搜尋', pg.input_value('#q') == '鴻牛'); pg.fill('#q', '旗哥'); ok('搜尋結果會標示已評過', pg.inner_text('#hits b').startswith('✓')); ok('搜尋不產生網路請求', set(pg.reqs) == {URL}); c.close()
    # 同步分頁
    c, pg = new(); q = c.new_page(); q.goto(URL); join(pg, code([['甲', [g]]])); q.wait_for_timeout(300); ok('兩個分頁會同步', '甲' in q.inner_text('#people')); c.close()
    # CSP
    c, pg = new(); out = []
    c.route('https://example.com/**', lambda rt: (out.append(rt.request.url), rt.fulfill(body='x')))
    for js in ("fetch('https://example.com/',{mode:'no-cors'}).catch(()=>{})", "{const i=new Image;i.src='https://example.com/a'}", "navigator.sendBeacon('https://example.com/b')", "{const s=document.createElement('script');s.textContent='window.P=1';document.body.append(s)}", "document.body.innerHTML='<b>x</b>'"):
        try: pg.evaluate('()=>{' + js + '}')
        except Exception: pass
    pg.wait_for_timeout(500); ok('CSP 擋下外送與注入', not out and not pg.evaluate('window.P') and pg.locator('#app').count() == 1, out)
    pg.evaluate("()=>{const f=document.createElement('iframe');f.src=location.href}"); c.close()
    # 版面
    ppl = [[n, ratings([i for i, _ in shops[:12]])] for n in ('一二三四五六七八', 'WWWWWWWW', '丙')]
    for w in (320, 390, 768):
        c, pg = new(); pg.set_viewport_size({'width': w, 'height': 800}); join(pg, code(ppl)); pg.click('#people button'); pg.select_option('#shop', shops[1][0]); pg.fill('#note', 'W' * 100); pg.fill('#q', '鴻牛'); pg.click('summary')
        ok(f'{w}px 不會左右溢出', pg.evaluate('document.documentElement.scrollWidth<=innerWidth')); pg.screenshot(path=f'/tmp/r{w}.png', full_page=True) if w < 700 else None; c.close()
    c, pg = new(color_scheme='dark'); join(pg, code(ppl)); pg.click('#people button'); pg.select_option('#shop', shops[1][0]); pg.screenshot(path='/tmp/rdark.png', full_page=True); c.close(); br.close()
    wk = p.webkit.launch(); c = wk.new_context(**{k: x for k, x in p.devices['iPhone 13'].items() if k != 'default_browser_type'}); pg = c.new_page(); e = []; pg.on('pageerror', lambda x: e.append(str(x))); pg.goto(URL); join(pg, code(ppl)); pg.click('#people button'); pg.select_option('#shop', shops[1][0]); pg.locator('#scores .item').first.locator('button').nth(9).click(); pg.click('#copy'); pg.wait_for_timeout(300)
    ok('iPhone 版 WebKit 可評分、合併、取得代碼', not e and same(pg.evaluate(READ), [[n, [[i, ('A' + s[1:]) if n == ppl[0][0] and i == shops[1][0] else s, t] for i, s, t in r]] for n, r in ppl]) and (pg.is_visible('#out') or '已複製' in pg.inner_text('#swapmsg')), e); wk.close()
js = (root / 'src/rate.js').read_text('utf-8')
ok('評比頁沒有定位、連線或危險 API', not re.search(r'geolocation|fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|RTCPeer|sessionStorage|indexedDB|\.cookie|console\.|innerHTML|insertAdjacent|document\.write|eval\(|new Function|location\.', js))
ok('定位頁程式碼不含評分資料', 'beef-rating' not in (root / 'index.html').read_text('utf-8'))
print('\n結果：', '全部通過' if not bad else f'{len(bad)} 項未過：{bad}'); sys.exit(bool(bad))
