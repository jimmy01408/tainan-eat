(() => {
'use strict';
const $ = id => document.getElementById(id);
if (window.top !== window.self) { $('app').remove(); $('framed').hidden = false; return; }

// 本頁不使用定位，也不連線。評分只存在這支手機的瀏覽器，要合併時由使用者自己把代碼傳給同伴。
const SHOPS = /*SHOPS*/[]; // [代號, 店名, 行政區, Google 評分, 近 30 則平均, 提醒]
const ITEMS = [['肉', 2, '鮮度、熟度、嫩度'], ['湯', 2, '鮮甜、濃淡、有沒有腥味'], ['飯', 1, '肉燥飯或白飯'], ['菜', 1, '燙青菜和其他小菜'], ['沾醬', 1, '醬料、薑絲搭不搭'], ['環境服務', 1, '乾淨、態度、等候'], ['CP 值', 1, '份量對得起價格嗎']];
const KEY = 'beef-rating-1', KEY_ME = 'beef-rating-me', KEY_BAD = 'beef-rating-broken', KEY_NOTE = 'beef-notes-1', KEY_NOTE_BAD = 'beef-notes-broken', MAX_PEOPLE = 6, MAX_CODE = 400000, MAX_NOTE = 100, LINE_MAX = 9500, EMPTY = '-'.repeat(ITEMS.length);
const NAME = new Map(SHOPS);
const BAD = /[<>"'`\\\p{C}\p{Zl}\p{Zp}]/u;
const now = () => Math.floor(Date.now() / 1000);

let people = new Map(); // 識別碼 → { n: 暱稱, t: 改名時間, r: Map(店代號 → [七項分數, 時間]) }
let notes = new Map(); // 識別碼 → Map(店代號 → [備註, 時間])；和評分分開存，舊版頁面才讀得懂評分
let me = '', shop = '', saved = true, broken = false, noteBroken = false;

/* ---- 驗證與合併：代碼和存檔都當成不可信的輸入 ---- */
function cleanName(v) {
  if (typeof v !== 'string') return '';
  const n = v.normalize('NFC').trim();
  return [...n].length <= 8 && !BAD.test(n) && !/[\u115f\u1160\u3164\uffa0]/.test(n) && /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(n) ? n : '';
}
const isId = v => typeof v === 'string' && /^[A-Za-z0-9_-]{8}$/.test(v);
const T_MAX = 1e12;
function time(t) { if (!Number.isSafeInteger(t) || t < 0 || t > T_MAX) throw 0; return t; } // 時鐘可能不準：保留原值，才能維持先後順序
const after = t => Math.min(T_MAX, Math.max(now(), t + 1)); // 每次修改都比上一筆新
function parse(text) { // 任何一筆不合格就整份拒收
  const raw = JSON.parse(text), out = new Map();
  if (!Array.isArray(raw) || raw.length > MAX_PEOPLE) throw 0;
  for (const p of raw) {
    if (!Array.isArray(p) || p.length !== 4 || !isId(p[0]) || out.has(p[0]) || !Array.isArray(p[3]) || p[3].length > 300) throw 0;
    const n = cleanName(p[1]), r = new Map();
    if (!n || n !== p[1]) throw 0;
    for (const x of p[3]) {
      if (!Array.isArray(x) || x.length !== 3 || !isId(x[0]) || r.has(x[0])) throw 0;
      if (typeof x[1] !== 'string' || x[1].length !== ITEMS.length || !/^[1-9A-]+$/.test(x[1])) throw 0;
      r.set(x[0], [x[1], time(x[2])]);
    }
    out.set(p[0], { n, t: time(p[2]), r });
  }
  return out;
}
const cleanNote = v => [...v.replace(/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]+/gu, ' ').replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff\u00ad\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200c\u2060-\u2065\u206a-\u206f\u3164\uffa0\ufe00-\ufe0e\ufff0-\ufffb\u{e0000}-\u{e0fff}]/gu, '').replace(/[\u200d\ufe0f]{3,}/g, '').normalize('NFC').trim()].slice(0, MAX_NOTE).join('').trim(); // 控制、反向與看不見的字元一律拿掉，避免藏字；只留表情符號要用的連接字元
function parseNotes(text) {
  const raw = JSON.parse(text), out = new Map();
  if (!Array.isArray(raw) || raw.length > MAX_PEOPLE * 2) throw 0;
  for (const p of raw) {
    if (!Array.isArray(p) || p.length !== 2 || !isId(p[0]) || out.has(p[0]) || !Array.isArray(p[1]) || p[1].length > 300) throw 0;
    const r = new Map();
    for (const x of p[1]) {
      if (!Array.isArray(x) || x.length !== 3 || !isId(x[0]) || r.has(x[0]) || typeof x[1] !== 'string' || x[1].length > MAX_NOTE * 2 || cleanNote(x[1]) !== x[1]) throw 0;
      r.set(x[0], [x[1], time(x[2])]);
    }
    out.set(p[0], r);
  }
  return out;
}
const dumpNotes = m => JSON.stringify([...m].filter(x => x[1].size).map(([id, r]) => [id, [...r].map(([k, [v, t]]) => [k, v, t])]));
function mergeNotes(a, b) {
  const out = new Map([...a].map(([id, r]) => [id, new Map(r)]));
  for (const [id, r] of b) {
    if (!out.has(id)) out.set(id, new Map());
    const o = out.get(id); for (const [k, v] of r) if (newer(v, o.get(k))) o.set(k, v);
  }
  return out;
}
const dump = m => JSON.stringify([...m].map(([id, p]) => [id, p.n, p.t, [...p.r].map(([k, [v, t]]) => [k, v, t])]));
const newer = (a, b) => !b || a[1] > b[1] || (a[1] === b[1] && a[0] > b[0]);
function merge(a, b) { // 同一人同一家取較新的一筆，與合併順序無關
  const out = new Map([...a].map(([id, p]) => [id, { ...p, r: new Map(p.r) }]));
  for (const [id, p] of b) {
    const o = out.get(id);
    if (!o) { out.set(id, { ...p, r: new Map(p.r) }); continue; }
    if (newer([p.n, p.t], [o.n, o.t])) { o.n = p.n; o.t = p.t; }
    for (const [k, v] of p.r) if (newer(v, o.r.get(k))) o.r.set(k, v);
  }
  return out;
}
function check(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36).padStart(7, '0'); }
function pack(text) {
  let bin = ''; for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function encode(from = notes) { // 備註另成一段、每 32 字一空格：還沒更新的舊版頁面會略過它，評分照樣合併
  const n = new Map([...from].filter(x => people.has(x[0]))), p = pack(dump(people)), q = [...n.values()].some(r => r.size) ? pack(dumpNotes(n)) : '';
  return `NRT1=${p}=${check(p)}${q ? `\nNRN1=${q.replace(/.{32}(?=.)/g, '$& ')}=${check(q)}` : ''}`;
}
function decode(text) {
  if (text.length > MAX_CODE) throw 0;
  const open = s => {
    const all = [...text.matchAll(new RegExp(s + '=([A-Za-z0-9_\\s-]+)=([a-z0-9]{7})', 'g'))].map(m => [m[1].replace(/\s/g, ''), m[2]]);
    if (all.length !== (text.match(new RegExp(s === 'NRT1' ? s : s + '(?:=|\\s*$)', 'g')) || []).length) throw 0; // 有任何一段斷掉就整份拒收，不可默默漏人
    if (all.length > 40) throw 0; // 避免大量小段拖慢頁面
    return all.map(([p, c]) => {
      if (check(p) !== c) throw 0;
      return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(p.replace(/-/g, '+').replace(/_/g, '/')), x => x.charCodeAt(0)));
    });
  };
  const a = open('NRT1'), b = open('NRN1');
  if (/=[a-z0-9]{7}\s+N(?:R(?:N1?)?)?\s*$/.test(text)) throw 0; // 剛好斷在備註段開頭
  if (!a.length || /[A-Za-z0-9_-]{40}|(?:^|\s)[A-Za-z0-9_-]{32}\s/.test(text.replace(/NR[TN]1=[A-Za-z0-9_\s-]+=[a-z0-9]{7}/g, ' '))) throw 0; // 開頭被切掉的代碼
  const got = a.map(parse).reduce(merge, new Map()), n = b.map(parseNotes).reduce(mergeNotes, new Map());
  if ([...n.keys()].some(id => !got.has(id))) throw 0; // 備註一定要有對應的人
  return { got, n };
}

/* ---- 存檔（只存評分和暱稱） ---- */
function load() {
  let v = null;
  try { v = localStorage.getItem(KEY); return v ? parse(v) : new Map(); }
  catch { if (v) { broken = true; try { localStorage.setItem(KEY_BAD, v); } catch { /* 無法備份 */ } } return new Map(); }
}
function loadNotes() {
  let v = null;
  try { v = localStorage.getItem(KEY_NOTE); const m = v ? parseNotes(v) : new Map(); return m.size > MAX_PEOPLE ? new Map([...m].filter(x => people.has(x[0]))) : m; } // 找不到主人的備註先留著，等代碼還原
  catch { if (v) { noteBroken = true; try { localStorage.setItem(KEY_NOTE_BAD, v); } catch { /* 無法備份 */ } } return new Map(); }
}
function pick(id) { me = id; try { localStorage.setItem(KEY_ME, id); } catch { /* 不能存檔時只在本次有效 */ } }
function loadMe() { try { return localStorage.getItem(KEY_ME) || ''; } catch { return ''; } }
function save() {
  try { localStorage.setItem(KEY, dump(people)); localStorage.setItem(KEY_NOTE, dumpNotes(notes)); saved = true; } catch { saved = false; }
  $('out').hidden = true; // 分數變了，舊代碼就不該再被複製
}
function reload() { if (saved) { people = load(); notes = loadNotes(); draw(); } } // 別的分頁可能改過

function label(id) { // 同名的人加上編號，避免看錯
  const n = people.get(id).n, same = [...people].filter(x => x[1].n === n).map(x => x[0]).sort();
  return same.length > 1 ? `${n}（${same.indexOf(id) + 1}）` : n;
}

const noteOf = (who, id) => notes.get(who)?.get(id)?.[0] || '';

/* ---- 計分 ---- */
const val = c => c === '-' ? 0 : c === 'A' ? 10 : +c;
function total(s) { // 個人總分：肉、湯加倍；沒點的項目不計；肉和湯都要有分數
  if (!val(s[0]) || !val(s[1])) return 0;
  let a = 0, w = 0;
  ITEMS.forEach(([, k], i) => { const v = val(s[i]); if (v) { a += v * k; w += k; } });
  return a / w;
}
const avg = l => l.reduce((a, b) => a + b, 0) / l.length;
function rank(rows) { // 同分並列
  rows.sort((a, b) => b.v - a.v || b.n - a.n || a.name.localeCompare(b.name, 'zh-Hant'));
  rows.forEach((r, i) => { r.rank = i && Math.abs(rows[i - 1].v - r.v) < 1e-9 ? rows[i - 1].rank : i + 1; });
  return rows;
}
function results() {
  const voters = [...people].filter(([, p]) => [...p.r].some(([id, v]) => NAME.has(id) && v[0] !== EMPTY)).map(([id]) => id);
  const need = Math.min(2, voters.length), all = [], items = ITEMS.map(() => []);
  for (const [id, name] of SHOPS) {
    const got = voters.map(n => [n, people.get(n).r.get(id)?.[0] || EMPTY]).filter(x => x[1] !== EMPTY);
    ITEMS.forEach((_, i) => { const l = got.map(x => val(x[1][i])).filter(Boolean); if (l.length && l.length >= need) items[i].push({ name, v: avg(l), n: l.length }); });
    const t = got.map(([n, s]) => [label(n), total(s)]).filter(x => x[1]);
    const say = [...people.keys()].map(n => [label(n), noteOf(n, id)]).filter(x => x[1]);
    if (got.length || say.length) all.push({ name, v: t.length ? avg(t.map(x => x[1])) : 0, n: t.length, by: t, say, scored: got.length > 0 });
  }
  return { voters: voters.map(label), need, items: items.map(rank), top: rank(all.filter(r => r.n && r.n >= need)), rest: all.filter(r => !r.n || r.n < need) };
}

/* ---- 畫面：一律用 textContent ---- */
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
function button(text, press, fn) { const b = el('button', '', text); b.type = 'button'; if (press !== null) b.setAttribute('aria-pressed', String(press)); b.addEventListener('click', fn); return b; }
const say = (id, t) => { $(id).textContent = t; };
const f2 = v => v.toFixed(2);

function drawPeople() {
  $('people').replaceChildren(...[...people.keys()].map((id, i) => button(label(id), id === me, () => { pick(id); draw(); $('people').children[i].focus(); })));
  $('who').hidden = !me; $('scorebox').hidden = !me;
  $('drop').textContent = me ? `刪除「${label(me)}」` : '';
  $('addbox').hidden = people.size >= MAX_PEOPLE;
  $('choose').hidden = !!me;
}
const plain = t => t.normalize('NFKC').toLowerCase().replace(/臺/g, '台').replace(/[^\p{L}\p{N}]/gu, '');
const inOrder = (t, q) => { let i = 0; for (const c of t) if (c === q[i]) i++; return i >= q.length; };
function search(text) { // 每個詞都要符合店名或行政區；找不到才放寬成「字的順序相同」
  const words = text.split(/\s+/).map(plain).filter(Boolean), all = SHOPS.map(s => [s, plain(s[1] + s[2])]);
  if (!words.length) return null;
  const hit = all.filter(([, t]) => words.every(w => t.includes(w)));
  return (hit.length ? hit : all.filter(([, t]) => inOrder(t, [...words.join('')]))).map(x => x[0]);
}
function drawHits() {
  const l = search($('q').value), mine = people.get(me)?.r || new Map();
  say('found', !l ? '' : !l.length ? '找不到。這裡只有牛肉湯的店，請換個店名試試。' : l.length > 8 ? `找到 ${l.length} 家，先列 8 家，多打幾個字會更準。` : `找到 ${l.length} 家，點店名開始評分。`);
  $('hits').replaceChildren(...(l || []).slice(0, 8).map(([id, n, z, star]) => {
    const v = mine.get(id), b = button('', null, () => { shop = id; $('q').value = ''; draw(); $('shop').focus(); });
    b.append(el('b', '', (v && v[0] !== EMPTY ? '✓ ' : '') + n), el('span', 'hint', `${z}　Google ${star.toFixed(1)} 分`)); return b;
  }));
}
function drawShops() {
  const mine = people.get(me)?.r || new Map(), sel = $('shop'), o = [new Option('請選一家店', '')];
  for (const z of new Set(SHOPS.map(x => x[2]))) {
    const g = document.createElement('optgroup'); g.label = z;
    for (const [id, n, , star] of SHOPS.filter(x => x[2] === z)) { const v = mine.get(id); g.append(new Option(`${v && v[0] !== EMPTY ? '✓ ' : ''}${n}（${star.toFixed(1)}）`, id)); }
    o.push(g);
  }
  sel.replaceChildren(...o); sel.value = shop; drawHits();
  const s = SHOPS.find(x => x[0] === shop);
  say('info', s ? `Google ${s[3].toFixed(1)} 分${s[4] ? `，近 30 則平均 ${s[4].toFixed(2)}` : ''}${s[5] ? `。提醒：${s[5]}` : ''}` : '店名後面的數字是 Google 評分。');
}
function setScore(i, c) {
  const r = people.get(me).r, old = r.get(shop) || [EMPTY, 0], s = [...old[0]];
  s[i] = s[i] === c ? '-' : c;
  r.set(shop, [s.join(''), after(old[1])]); save(); draw();
  $('scores').children[i].querySelectorAll('button')[c === 'A' ? 9 : c - 1].focus();
}
function drawScores() {
  const s = shop && me ? people.get(me).r.get(shop)?.[0] || EMPTY : '';
  $('scores').replaceChildren(...(s ? ITEMS : []).map(([n, , hint], i) => {
    const box = el('div', 'item'), h = el('p', 'lab'), g = el('div', 'nums'), v = val(s[i]);
    h.append(el('b', '', n), ' ', el('span', 'hint', hint), el('strong', v ? 'val' : 'val none', v ? `${v} 分` : '沒評'));
    g.setAttribute('role', 'group'); g.setAttribute('aria-label', `${n}分數`);
    for (let k = 1; k <= 10; k++) { const b = button(String(k), v === k, () => setScore(i, k === 10 ? 'A' : String(k))); b.setAttribute('aria-label', `${n} ${k} 分`); g.append(b); }
    box.append(h, g); return box;
  }));
  const t = s ? total(s) : 0;
  say('mine', !s ? '' : t ? `${label(me)} 給這家的總分：${f2(t)}` : s === EMPTY ? '點數字就會記錄，再點一次同一個數字可取消。' : '肉和湯都評了，才會算總分。');
  $('wipe').hidden = !s || s === EMPTY;
}
function drawNote() {
  const t = $('note'); $('notebox').hidden = !shop || !me;
  const v = shop && me ? noteOf(me, shop) : '', same = t.dataset.at === `${me} ${shop}`;
  if (!same || cleanNote(t.value) !== v) { t.value = v; say('notemsg', '最多 100 字，會自動儲存。'); } // 打字時每個字都已存檔，所以內容不同就代表別的分頁改過
  t.dataset.at = `${me} ${shop}`;
}
function drawResults() {
  const { voters, need, items, top, rest } = results();
  say('based', !voters.length ? '還沒有評分。' : `目前有 ${voters.length} 人的評分：${voters.join('、')}。${need > 1 ? '單項要至少 2 人評過、總分要至少 2 人肉和湯都評過，才列入排名。' : '現在只有 1 人，先看參考。'}`);
  $('top').replaceChildren(...(top.length ? top.filter(r => r.rank <= 3).map(r => {
    const li = el('li'), b = el('div', 'shop');
    b.append(el('h3', '', r.name), el('p', 'meta', r.by.map(([n, v]) => `${n} ${f2(v)}`).join('、')));
    li.append(el('span', 'dot', `第${'一二三'[r.rank - 1]}`), b, el('strong', 'big', f2(r.v))); return li;
  }) : [el('li', 'empty', '還沒有店家符合排名條件。')]));
  $('best').replaceChildren(...ITEMS.map(([n], i) => {
    const li = el('li'), w = items[i].filter(r => r.rank === 1);
    li.append(el('b', '', n), el('span', w.length ? '' : 'none', w.length ? w.map(r => r.name).join('、') + (w.length > 1 ? '（並列）' : '') : '還沒有'), el('strong', '', w.length ? f2(w[0].v) : '')); return li;
  }));
  const line = (r, cls, text) => { const li = el('li', cls, text); for (const [n, v] of r.say) li.append(el('p', 'say', `${n}：${v}`)); return li; };
  $('all').replaceChildren(...top.map(r => line(r, '', `${r.rank}. ${r.name}　${f2(r.v)}（${r.n} 人）`)), ...rest.map(r => line(r, 'none', `${r.name}　${r.n ? `${f2(r.v)}，只有 1 人有總分` : r.scored ? '肉或湯沒評，不算總分' : '只有備註，還沒評分'}`)));
  $('allbox').hidden = !top.length && !rest.length;
}
function drawSwap() {
  const any = [...people.values()].some(p => p.r.size) || [...notes.values()].some(r => r.size);
  $('copy').disabled = $('share').disabled = !any; $('nosave').hidden = saved; $('lost').hidden = !broken && !noteBroken;
}
function draw() {
  if (!people.has(me)) me = ''; // 不自動選人，避免用別人的名字評分
  drawPeople(); drawShops(); drawScores(); drawNote(); drawResults();
  drawSwap();
}

/* ---- 操作 ---- */
$('add').addEventListener('submit', e => {
  e.preventDefault();
  const v = $('name').value, n = cleanName(v);
  if (!n) { say('addmsg', [...v.trim()].length > 8 ? '暱稱最多 8 個字。' : '請輸入暱稱，不能只有符號，也不能用引號、括號 < > 或組合表情。'); return; }
  if ([...people.values()].some(p => p.n === n)) { say('addmsg', `已經有「${n}」。如果是你，請直接點上面的名字；不是的話，請換一個暱稱。`); return; }
  if (people.size >= MAX_PEOPLE) return;
  const id = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(6)))).replace(/\+/g, '-').replace(/\//g, '_');
  people.set(id, { n, t: now(), r: new Map() }); pick(id); $('name').value = ''; say('addmsg', ''); save(); draw();
});
$('rename').addEventListener('click', () => {
  const p = people.get(me), v = prompt('新的暱稱（最多 8 個字）', p.n);
  if (v === null) return;
  const n = cleanName(v);
  if (!n || [...people].some(([id, x]) => id !== me && x.n === n)) { say('addmsg', n ? `已經有「${n}」，請換一個。` : '這個暱稱不能用，沒有更改。'); return; }
  p.t = after(p.t); p.n = n; say('addmsg', '已改名。請重新傳一次代碼，同伴才會看到新名字。'); save(); draw();
});
$('drop').addEventListener('click', () => { if (me && confirm(`刪除「${label(me)}」在這支手機上的所有評分和備註？之後如果貼上含有這個人的代碼，他的評分會再出現。`)) { people.delete(me); notes.delete(me); pick(''); if (!people.size) { broken = noteBroken = false; try { localStorage.removeItem(KEY_BAD); localStorage.removeItem(KEY_NOTE_BAD); } catch { /* 無法存取 */ } } save(); draw(); $('name').focus(); } });
$('q').addEventListener('input', drawHits);
$('shop').addEventListener('change', () => { shop = NAME.has($('shop').value) ? $('shop').value : ''; draw(); });
$('note').addEventListener('input', () => {
  const v = cleanNote($('note').value);
  if (!people.has(me) || !shop || v === noteOf(me, shop)) return;
  if (!notes.has(me)) notes.set(me, new Map());
  const r = notes.get(me); r.set(shop, [v, after(r.get(shop)?.[1] || 0)]); save();
  say('notemsg', saved ? `已儲存，${[...v].length} / ${MAX_NOTE} 字。` : '這個瀏覽器不讓網頁存檔。');
  drawResults(); drawSwap(); // 不重畫評分按鈕，否則從備註直接點分數會落空
});
$('wipe').addEventListener('click', () => {
  if (!confirm(`清除「${label(me)}」給「${NAME.get(shop)}」的分數？備註會保留。清除後，貼回舊代碼也不會還原。`)) return;
  const r = people.get(me).r; r.set(shop, [EMPTY, after(r.get(shop)[1])]); save(); draw(); $('shop').focus();
});
const wrap = code => `牛肉湯評比代碼（整段複製，貼到評比頁合併）\n${code}`;
function message() { // LINE 一則最多 1 萬字：太長時只附自己的備註
  const t = wrap(encode()); if (t.length <= LINE_MAX || !notes.get(me)?.size) return t;
  return wrap(encode(new Map([[me, notes.get(me)]])));
}
const lengthNote = t => (t === wrap(encode()) ? '' : '內容較長，這次只附上你自己的備註。') + (t.length > LINE_MAX ? '代碼超過 LINE 一則的長度，請改存成文字檔或用電子郵件傳。' : '');
$('copy').addEventListener('click', async () => {
  const t = message();
  try { await navigator.clipboard.writeText(t); $('out').hidden = true; say('swapmsg', '已複製，貼到 LINE 群組就可以。' + lengthNote(t)); }
  catch { $('out').hidden = false; $('out').value = t; $('out').focus(); $('out').select(); say('swapmsg', '請長按下面的文字，全選後複製。' + lengthNote(t)); }
});
$('share').hidden = !navigator.share;
$('share').addEventListener('click', async () => { const t = message(); say('swapmsg', lengthNote(t)); try { await navigator.share({ text: t }); } catch { /* 使用者取消 */ } });
$('join').addEventListener('click', () => {
  let got, n;
  try { ({ got, n } = decode($('in').value)); } catch { say('swapmsg', '貼上的內容裡有代碼不完整或格式不對，所以全部都沒有合併。請對方重新複製整段再試。'); return; }
  const next = merge(people, got);
  if (next.size > MAX_PEOPLE) { say('swapmsg', `合併後會超過 ${MAX_PEOPLE} 人，沒有合併。`); return; }
  let nextNotes;
  try { if ([...next.values()].some(p => p.r.size > 200)) throw 0; parse(dump(next)); const m = mergeNotes(notes, n); if ([...m.values()].some(r => r.size > 200)) throw 0; parseNotes(dumpNotes(m)); nextNotes = m; } catch { // 200 家以下，之後再評也不會超過讀取上限
    say('swapmsg', '合併後的資料超過上限，沒有合併。'); return; }
  const other = new Set([...[...got.values()].flatMap(p => [...p.r.keys()]), ...[...n.values()].flatMap(x => [...x.keys()])].filter(id => !NAME.has(id))).size;
  people = next; notes = nextNotes; save(); draw(); $('in').value = '';
  const names = [...people.values()].map(p => p.n), twin = names.find((n, i) => names.indexOf(n) !== i);
  say('swapmsg', `已合併 ${got.size} 人：${[...got.keys()].map(label).join('、')}，備註 ${[...n.values()].flatMap(x => [...x.values()]).filter(x => x[0]).length} 則。${twin ? `有兩位都叫「${twin}」，已分開計算：不同人請其中一位改名，同一人請刪掉其中一個。` : ''}${other ? `有 ${other} 家不在目前名單，先保留但不列入排名。` : ''}`);
});
window.addEventListener('storage', e => { if (e.key === KEY || e.key === KEY_NOTE || e.key === null) reload(); });
window.addEventListener('pageshow', e => { if (e.persisted) reload(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) reload(); });
people = load(); notes = loadNotes(); me = loadMe(); draw();
})();
