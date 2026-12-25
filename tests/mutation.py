"""檢查紅隊測試有沒有鑑別力：故意植入漏洞，測試必須抓到。用法：python3 tests/mutation.py"""
import pathlib, shutil, subprocess, sys, tempfile
root = pathlib.Path(__file__).parent.parent
HOOK = 'fromGps = true;'
BUGS = {
 '對照組：不植入漏洞，必須通過': (HOOK, HOOK),
 '點導航時才夾帶座標': (HOOK, HOOK + " document.addEventListener('click', e => { const a = e.target.closest('a'); if (a) a.href += '&z=' + p.coords.latitude; }, true);"),
 '座標藏進網址（base64）': (HOOK, HOOK + " location.hash = btoa(p.coords.latitude + ',' + p.coords.longitude);"),
 '座標寫在 html 屬性': (HOOK, HOOK + " document.documentElement.setAttribute('data-p', p.coords.latitude);"),
 '換算後放全域變數': (HOOK, HOOK + ' window.pos = p.coords.latitude * 2;'),
 '每 5 秒偷偷重新定位': (HOOK, HOOK + ' setInterval(() => navigator.geolocation.getCurrentPosition(() => {}), 5000);'),
 '拿掉模糊化': ('.map(v => (Math.floor(v / CELL) + .5) * CELL)', ''),
 '拿掉逾時檢查': ('Date.now() >= expires', 'false'),
}
miss = []
for name, (a, b) in BUGS.items():
    d = pathlib.Path(tempfile.mkdtemp()) / 'r'; shutil.copytree(root, d, ignore=shutil.ignore_patterns('.git'))
    js = (d / 'src/app.js').read_text('utf-8'); assert js.count(a) == 1, name
    (d / 'src/app.js').write_text(js.replace(a, b), 'utf-8'); subprocess.run([sys.executable, 'build.py'], cwd=d, check=True, capture_output=True)
    r = subprocess.run([sys.executable, 'tests/redteam.py'], cwd=d, capture_output=True, text=True)
    hit = [l for l in r.stdout.splitlines() if l.startswith('FAIL')]
    print('有警報' if r.returncode else '沒警報', name, '→', hit[0][5:45] if hit else (r.stderr[-120:] or '全部通過')); (bool(r.returncode) == name.startswith('對照組')) and miss.append(name)
print('結果：', '符合預期' if not miss else miss); sys.exit(bool(miss))
