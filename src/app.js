(() => {
'use strict';
const $ = id => document.getElementById(id);
// 防嵌入：GitHub Pages 不能設 frame-ancestors，被嵌入時整頁停用，也不要求定位
if (window.top !== window.self) { $('app').remove(); $('framed').hidden = false; return; }

const SHOPS = /*DATA*/[];
const CATS = ['全部', '牛肉湯', '羊肉湯', '肉燥飯', '米糕', '意麵', '鍋燒麵', '土魠魚羹', '擔仔麵', '虱目魚・鹹粥', '鴨肉', '碗粿・粽', '其他小吃', '鍋物', '台菜', '甜點冰品', '糕餅', '飲料'];
const MAIN = ['牛肉湯', '羊肉湯', '肉燥飯', '米糕', '意麵', '鍋燒麵', '土魠魚羹', '擔仔麵', '虱目魚・鹹粥', '鴨肉'];
const SNACK = ['碗粿・粽', '其他小吃', '米糕', '擔仔麵'];
const SWEET = ['甜點冰品', '飲料', '糕餅'];
const AREAS = [['國華街', 22.9945, 120.1975], ['赤崁樓', 22.9974, 120.2025], ['忠義路二段', 22.997, 120.204], ['孔廟・美術館', 22.9904, 120.2043], ['台南車站', 22.9971, 120.2126], ['安平老街', 23.0009, 120.1609], ['花園夜市', 23.0113, 120.2003], ['成大・東寧', 22.9935, 120.2226], ['東門・後甲', 22.9879, 120.2330], ['南區・水交社', 22.9800, 120.1985]];
const DAY = '日一二三四五六';
const PAGE = 15, KEEP_MS = 10 * 60 * 1000;
const CELL = 0.003; // 約 300 公尺見方：定位一取得就先模糊化，之後的排序與距離都只用格點中心

// 位置只存在這個變數：不寫入儲存空間、網址、標題、主控台，也沒有任何傳送程式
let here = null, fromGps = false, timer = 0, expires = 0, asked = 0;
let cat = '全部', shown = PAGE, trip = [];

/* ---- 時間（一律用台灣時間） ---- */
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function clock(plus = 0) {
  const p = {};
  for (const x of fmt.formatToParts(new Date(Date.now() + plus * 6e4))) p[x.type] = x.value;
  const noon = Date.UTC(+p.year, +p.month - 1, +p.day, 12);
  return { noon, min: +p.hour * 60 + +p.minute };
}
function hoursOn(s, noon) {
  const d = new Date(noon), key = d.toISOString().slice(0, 10);
  if (s.x && Object.prototype.hasOwnProperty.call(s.x, key)) return s.x[key];
  return s.h[(d.getUTCDay() + 6) % 7];
}
// 營業中回傳剩餘分鐘，否則 0；跨午夜相連的時段會接起來算
function left(s, plus = 0) {
  const { noon, min } = clock(plus), spans = [];
  for (let i = -1; i <= 2; i++) for (const [a, b] of hoursOn(s, noon + i * 864e5)) spans.push([a + i * 1440, b + i * 1440]);
  spans.sort((x, y) => x[0] - y[0]);
  let end = 0;
  for (const [a, b] of spans) if (end ? a <= end && b > end : a <= min && min < b) end = b;
  return end ? end - min : 0;
}
const hm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function next(s) {
  const { noon, min } = clock();
  for (let i = 0; i < 8; i++) {
    const d = noon + i * 864e5;
    for (const [a] of hoursOn(s, d)) if (i || a > min) return `${i === 0 ? '今天' : i === 1 ? '明天' : '週' + DAY[new Date(d).getUTCDay()]} ${hm(a)} 開`;
  }
  return '營業時間請洽店家';
}

/* ---- 距離（只在本機計算，顯示時取概數，避免截圖反推位置） ---- */
function km(p, s) {
  const r = Math.PI / 180, x = (s.o - p[1]) * r * Math.cos((s.a + p[0]) / 2 * r), y = (s.a - p[0]) * r;
  return Math.hypot(x, y) * 6371;
}
function far(d) {
  if (d < .3) return '約 300 公尺內';
  if (d < 1) return `約 ${Math.ceil(d * 5) * 200} 公尺`;
  return `約 ${Math.round(d)} 公里`;
}

/* ---- 畫面：一律用 textContent，不使用 innerHTML ---- */
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
function link(text, cls, s, dir) {
  const a = el('a', cls, text), u = new URL(dir ? 'https://www.google.com/maps/dir/' : 'https://www.google.com/maps/search/');
  u.searchParams.set('api', '1');
  u.searchParams.set(dir ? 'destination' : 'query', s.n);
  u.searchParams.set(dir ? 'destination_place_id' : 'query_place_id', s.i);
  a.href = u.href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.referrerPolicy = 'no-referrer';
  a.setAttribute('aria-label', `${text}：${s.n}（開啟 Google 地圖）`);
  return a;
}
function body(s, from, wait = 0) {
  const box = el('div', 'shop'), m = el('p', 'meta'), l = left(s, wait);
  box.append(el('h3', '', s.n));
  const { min } = clock(wait), go = wait ? `約 ${wait} 分後前往，` : '';
  const known = s.h.some(d => d.length) || s.x;
  if (!known) m.append(el('span', 'shut', '營業時間不明'));
  else m.append(el('span', l ? (l <= 40 ? 'soon' : 'open') : 'shut', l ? (l >= 1440 ? `${go}整天營業` : `${go}${l <= 40 ? '快打烊，' : ''}營業到 ${hm(min + l)}`) : `休息中，${next(s)}`));
  const bits = [s.c.join('、')];
  if (from) bits.push(far(km(from, s)));
  if (s.g) bits.push(`Google ${s.g.toFixed(1)} 分${s.r ? `，近 30 則 ${s.r.toFixed(2)}` : ''}`);
  if (s.k) bits.push('千則評價');
  if (s.b) bits.push('候補');
  for (const b of bits) m.append(' ', el('span', 'bit', b));
  box.append(m);
  if (s.t) box.append(el('p', 'note', s.t));
  if (s.w) box.append(el('p', 'note warn', `提醒：${s.w}`));
  const acts = el('div', 'acts');
  acts.append(link('導航', 'go', s, true), link('看店家', 'go alt', s, false));
  box.append(acts);
  return box;
}

/* ---- 排一趟：正餐 → 小吃 → 甜的 ---- */
function rnd(n) { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; }
function pick(groups, from, wait, used, limit) {
  let c = SHOPS.filter(s => !s.b && !s.w && !used.includes(s) && s.c.some(x => groups.includes(x)) && left(s, wait) >= 30);
  if (from) {
    c = c.map(s => [km(from, s), s]).filter(x => x[0] <= limit).sort((a, b) => a[0] - b[0]).slice(0, 8).map(x => x[1]);
  }
  return c.length ? c[rnd(c.length)] : null;
}
function tryPlan() {
  const got = [], used = [];
  let from = here;
  for (const [name, g, wait] of [['正餐', MAIN.includes(cat) ? [cat] : MAIN, 0], ['小吃', SNACK, 45], ['甜的', SWEET, 80]]) {
    const s = pick(g, from, wait, used, got.length ? 2.5 : 6);
    if (s) { got.push([name, s, wait]); used.push(s); from = [s.a, s.o]; }
  }
  return got;
}
// 多試幾次，留下站數最多的一組，避免第一站選得太偏
function plan() {
  trip = [];
  for (let i = 0; i < 40 && trip.length < 3; i++) { const t = tryPlan(); if (t.length > trip.length) trip = t; }
}
// 內容沒變就不重畫，避免每分鐘更新時搶走焦點
function swap(box, frag) {
  const sig = [...frag.children].map(x => x.textContent).join('|');
  if (box.childElementCount && sig === [...box.children].map(x => x.textContent).join('|')) return;
  box.replaceChildren(frag);
}
function say(id, t) { if ($(id).textContent !== t) $(id).textContent = t; }
function drawTrip() {
  const o = document.createDocumentFragment();
  for (const [name, s, wait] of trip) { const li = el('li'); li.append(el('span', 'dot', name), body(s, here, wait)); o.append(li); }
  if (trip.length < 3) { const e = el('p', 'empty', trip.length ? '這個時間和範圍只湊得出這些，可以換地點再試。' : '這個時間附近沒有合適的店，換個地點，或到下方取消「只看營業中」。'); const li = el('li', 'full'); li.append(e); o.append(li); }
  swap($('trip'), o);
}
function drawList() {
  let c = SHOPS.filter(s => (cat === '全部' || s.c.includes(cat)) && ($('backup').checked || !s.b));
  const all = c.length;
  if ($('onlyopen').checked) c = c.filter(s => left(s));
  c = c.map(s => ({ s, l: left(s) ? 0 : 1, d: here ? km(here, s) : 0 }))
    .sort((a, b) => a.l - b.l || a.d - b.d || (b.s.k || 0) - (a.s.k || 0) || a.s.n.localeCompare(b.s.n, 'zh-Hant'));
  say('count', `${cat === '全部' ? '' : cat + '：'}${c.length} 家${$('onlyopen').checked ? `營業中（共 ${all} 家）` : ''}${here ? '，由近到遠' : ''}`);
  const o = document.createDocumentFragment();
  o.append(...c.slice(0, shown).map(x => { const li = el('li'); li.append(body(x.s, here)); return li; }));
  if (!c.length) o.append(el('li', 'empty', '現在沒有營業中的店。取消「只看營業中」可以看到下次開店時間。'));
  swap($('list'), o);
  $('more').hidden = c.length <= shown;
}
function draw() {
  if (fromGps && Date.now() >= expires) { forget('已超過 10 分鐘，位置已清除。需要時再按一次定位。'); plan(); }
  else if (trip.some(([, s, wait]) => !left(s, wait))) plan(); // 有店打烊就重排
  const { noon, min } = clock();
  $('now').textContent = `台灣時間 週${DAY[new Date(noon).getUTCDay()]} ${hm(min)}`;
  for (const b of $('areas').children) b.setAttribute('aria-pressed', String(!fromGps && here !== null && b.textContent === here[2]));
  for (const b of $('cats').children) b.setAttribute('aria-pressed', String(b.textContent === cat));
  $('clear').hidden = !here && !$('gps').disabled;
  $('clear').textContent = fromGps ? '清除我的位置' : here ? '取消選擇地點' : '取消定位';
  drawTrip(); drawList();
}
function refresh() { shown = PAGE; plan(); draw(); }

/* ---- 定位 ---- */
function forget(msg) {
  asked++; clearTimeout(timer); here = null; fromGps = false; expires = 0;
  $('gps').disabled = false; $('gps').textContent = '用我的位置找';
  $('status').textContent = msg || '不想開定位，也可以選附近的地點：';
}
$('gps').addEventListener('click', () => {
  if (!window.isSecureContext || !navigator.geolocation) { $('status').textContent = '這個瀏覽器不能定位，請選附近的地點：'; return; }
  forget('請在手機跳出的視窗允許定位。');
  const ticket = ++asked;
  $('gps').disabled = true; $('gps').textContent = '定位中…'; refresh();
  navigator.geolocation.getCurrentPosition(p => {
    if (ticket !== asked) return; // 等待期間已清除或改選地點，丟棄結果
    here = [p.coords.latitude, p.coords.longitude].map(v => (Math.floor(v / CELL) + .5) * CELL); fromGps = true;
    expires = Date.now() + KEEP_MS;
    timer = setTimeout(() => { expires = 0; draw(); }, KEEP_MS); // 計時到就清，不看時鐘；睡眠醒來則由 draw() 比對時鐘
    $('gps').disabled = false; $('gps').textContent = '重新定位';
    $('status').textContent = Math.min(...SHOPS.map(s => km(here, s))) > 15 ? '你離台南市區有點遠，下面依距離排序；也可以先選地點：' : '已依你的大概位置排序，只保留 10 分鐘。';
    refresh();
  }, e => {
    if (ticket !== asked) return;
    forget();
    $('status').textContent = e.code === 1 ? '沒有取得定位權限，請選附近的地點：' : '暫時定位不到，請再試一次，或選附近的地點：';
    refresh();
  }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 0 });
});
$('clear').addEventListener('click', () => { forget(); refresh(); });
// 離開頁面就清除，避免返回時從快取還原位置
window.addEventListener('pagehide', () => { if (fromGps || $('gps').disabled) { forget(); refresh(); } });

for (const a of AREAS) {
  const b = el('button', '', a[0]); b.type = 'button';
  b.addEventListener('click', () => { forget(); here = [a[1], a[2], a[0]]; $('status').textContent = `以「${a[0]}」為中心，由近到遠。`; refresh(); });
  $('areas').append(b);
}
for (const c of CATS) {
  if (c !== '全部' && !SHOPS.some(s => s.c.includes(c))) continue;
  const b = el('button', '', c); b.type = 'button';
  b.addEventListener('click', () => { cat = c; refresh(); });
  $('cats').append(b);
}
$('again').addEventListener('click', () => { plan(); draw(); });
for (const id of ['onlyopen', 'backup']) $(id).addEventListener('change', () => { shown = PAGE; draw(); });
$('more').addEventListener('click', () => { shown += PAGE; draw(); });
setInterval(() => { if (!document.hidden) draw(); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.hidden) return; draw(); if (trip.length < 3) { plan(); draw(); } });
window.addEventListener('pageshow', draw);
refresh();
})();
