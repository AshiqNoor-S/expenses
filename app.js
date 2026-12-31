import * as L from './logic.js';
import { icon } from './icons.js';

const KEY = 'expenses.v1', $ = s => document.querySelector(s);
// Inside the iPhone app, data lives in a file the app owns, not in browser storage.
const native = window.webkit?.messageHandlers?.native;
const store = native ? {
  get: () => window.__NATIVE_DATA__ ?? null,
  set: (k, v) => { if (k === KEY) native.postMessage({ type: 'save', data: v }); else native.postMessage({ type: 'keep', data: v }); }
} : { get: () => localStorage.getItem(KEY), set: (k, v) => localStorage.setItem(k, v) };
const CATS = {
  food: ['Food', 'utensils'], groceries: ['Groceries', 'shopping-basket'], transport: ['Transport', 'car'],
  rent: ['Rent', 'house'], bills: ['Bills', 'receipt'], shopping: ['Shopping', 'shopping-bag'],
  health: ['Health', 'heart-pulse'], fun: ['Fun', 'film'], personal: ['Personal', 'user'], other: ['Other', 'circle-ellipsis']
};
const POTS = { trip: ['Trip', 'plane'], home: ['Home', 'house'], education: ['Study', 'graduation-cap'], event: ['Event', 'gift'], misc: ['Other', 'star'] };
const own = (o, k, d) => Object.hasOwn(o, k) ? o[k] : o[d];
const cat = k => own(CATS, k, 'other'), potKind = k => own(POTS, k, 'misc');

const today = () => L.iso(new Date());
const THEMES = { midnight: ['Midnight', '#0A0B14'], gold: ['Taurus Gold', '#0D0C0A'], forest: ['Forest', '#08110D'], ocean: ['Ocean', '#06101C'] };
const applyTheme = k => { if (!Object.hasOwn(THEMES, k)) k = 'midnight'; document.documentElement.dataset.theme = k; document.querySelector('meta[name=theme-color]').content = THEMES[k][1]; };
const newId = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const nf0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }), nf2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rs = n => (n < 0 ? '−' : '') + '₹' + (Math.abs(n % 1) < .005 ? nf0 : nf2).format(Math.abs(n));
const rs0 = n => rs(Math.round(n));
const plain = n => n == null ? '' : String(Math.round(n * 100) / 100);
const dt = (s, o) => new Date(s + 'T12:00').toLocaleDateString('en-IN', o);
const shortDate = s => dt(s, { day: 'numeric', month: 'short', ...(s.slice(0, 4) !== today().slice(0, 4) && { year: 'numeric' }) });
const dayName = s => { const d = L.daysBetween(s, today()); return d === 0 ? 'Today' : d === 1 ? 'Yesterday' : dt(s, { weekday: 'short' }) + ', ' + shortDate(s); };
const big = (n, key) => { const t = rs0(n); return `<div class="big ${t.length > 11 ? 'long' : ''}" data-n="${Math.round(n)}" data-key="${key}">${t}</div>`; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------- storage ---------- */
let st, tab = 'home', month = null, potId = null, invId = null, months = false, toastTimer;
function load() {
  const raw = store.get();
  if (!raw) return L.emptyState();
  try { return L.readBackup(raw); }
  catch { // never overwrite data we could not read
    store.set(KEY + '.unreadable.' + Date.now(), raw);
    return L.emptyState();
  }
}
function save() {
  try { store.set(KEY, JSON.stringify(st)); syncSoon(); return true; }
  catch { toast('Could not save. Your phone may be out of space.'); return false; }
}
// Every change goes through here: save, redraw, and offer undo.
function change(fn, msg) {
  const before = JSON.stringify(st);
  $('#toast').classList.remove('on'); // an older undo would also revert this change
  fn();
  st.since ??= today();
  if (!save()) { st = JSON.parse(before); render(); return; }
  render();
  if (msg) toast(msg, () => { st = JSON.parse(before); save(); render(); });
}
function toast(msg, undo) {
  const t = $('#toast'); clearTimeout(toastTimer);
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>Undo</button>' : ''}`;
  if (undo) t.querySelector('button').onclick = () => { t.classList.remove('on'); undo(); };
  t.classList.add('on');
  toastTimer = setTimeout(() => t.classList.remove('on'), 5000);
}

/* ---------- shared pieces ---------- */
const row = ({ act, id, ic, tint = '', title, sub, right, rsub, bar, over }) => `<button class="row" data-act="${act}" data-id="${esc(id)}">
  <span class="dot ${tint}">${icon(ic)}</span><span class="grow"><span>${esc(title)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}
  ${bar != null ? `<span class="bar ${over ? 'over' : ''}"><i style="width:${Math.min(100, bar)}%"></i></span>` : ''}</span>
  <span class="r"><b>${right}</b>${rsub ? `<small>${esc(rsub)}</small>` : ''}</span></button>`;
const swipe = (act, id, html) => `<div class="sw"><button class="del" tabindex="-1" aria-hidden="true" data-act="${act}" data-id="${esc(id)}">Delete</button>${html}</div>`;
const tint = k => 'c-' + (Object.hasOwn(CATS, k) ? k : 'other');
const txRow = (t, inPot) => {
  const p = t.pot && st.pots.find(x => x.id === t.pot), name = cat(t.cat)[0];
  const sub = [t.note ? name : '', p && !inPot ? p.name : '', inPot ? shortDate(t.date) : '', t.rid ? 'Monthly' : ''].filter(Boolean).join(' · ');
  return swipe('del-tx', t.id, row({ act: 'tx', id: t.id, ic: cat(t.cat)[1], tint: tint(t.cat), title: t.note || name, sub, right: rs(t.amt) }));
};
const incRow = t => swipe('del-inc', t.id, row({ act: 'inc', id: t.id, ic: t.sal ? 'banknote' : 'arrow-down-left', title: t.note || 'Money in', sub: shortDate(t.date), right: '+' + rs(t.amt) }));
const empty = (t, s) => `<div class="card empty"><strong>${t}</strong>${s}</div>`;
const recent = a => a.map((t, i) => [t, i]).sort((x, y) => y[0].date.localeCompare(x[0].date) || y[1] - x[1]).map(x => x[0]);
const curMonth = () => month || today().slice(0, 7);
const monthNav = () => `<div class="month"><button class="ib" data-act="prev" aria-label="Previous month">${icon('chevron-left')}</button>
  <strong>${dt(curMonth() + '-01', { month: 'long', year: 'numeric' })}</strong>
  <button class="ib" data-act="next" aria-label="Next month" ${month ? '' : 'disabled'}>${icon('chevron-right')}</button></div>`;
const back = label => `<button class="month ib" style="width:auto;display:flex;margin-left:-8px" data-act="back">${icon('chevron-left')}${label}</button>`;
const gain = (inv, val) => {
  const g = Math.round(val - inv);
  return g === 0 || !inv ? '' : `${g > 0 ? 'Up' : 'Down'} ${rs0(Math.abs(g))} (${Math.abs(g / inv * 100).toFixed(1)}%)`;
};

/* ---------- screens ---------- */
function wallet(link) {
  const b = L.balance(st, today()), nx = L.nextSalary(st);
  if (b == null) return `<button class="wallet" data-act="balance"><span class="wl">${icon('wallet')}Account balance</span><strong>Set up your balance</strong><span>Add what’s in your account and your monthly salary. The app keeps it up to date.</span></button>`;
  const days = nx && L.daysBetween(today(), nx), safe = days > 0 && b > 0 ? `<span class="safe">${icon('sparkles')}${rs0(b / days)} a day for ${plural(days, 'day')} until payday</span>` : '';
  return `<button class="wallet" data-act="${link ? 'tab' : 'balance'}" data-id="account"><span class="wl">${icon('wallet')}Account balance</span>${big(b, 'bal')}<span>${nx ? `${rs(st.salary.amt)} salary on ${dt(nx, { day: 'numeric', month: 'short' })}` : link ? 'No salary set' : 'Tap to update'}</span>${safe}</button>`;
}
// Daily bars. Drag or tap to read a day; arrow keys work too.
function chart(m, ym) {
  const max = Math.max(...m.days), n = m.days.length, now = today();
  return `<div class="chart" id="chart" tabindex="0" role="slider" aria-label="Spending by day" aria-valuemin="1" aria-valuemax="${n}" aria-valuenow="${m.current ? +now.slice(8) : 1}">
    ${m.days.map((v, i) => `<i class="${v ? '' : 'z'}" style="--h:${v ? Math.max(3, v / max * 100) : 0}%;--i:${i}"></i>`).join('')}</div>
    <div class="axis">${[1, 8, 15, 22, n].map(d => `<span style="left:${(d - .5) / n * 100}%">${d}</span>`).join('')}</div>`;
}
let cmpText = '', dayData = null;
function pickDay(i) {
  const c = $('#chart'), read = $('#read'); if (!c) return;
  c.classList.toggle('on', i != null);
  [...c.children].forEach((b, k) => b.classList.toggle('sel', k === i));
  read.textContent = i == null ? cmpText : `${dt(`${dayData.ym}-${String(i + 1).padStart(2, '0')}`, { weekday: 'short', day: 'numeric', month: 'short' })}: ${dayData.days[i] ? rs(dayData.days[i]) : 'nothing spent'}`;
  if (i != null) { c.setAttribute('aria-valuenow', i + 1); c.setAttribute('aria-valuetext', read.textContent); }
}
function home() {
  const ym = curMonth(), m = L.monthSummary(st, ym, today()), diff = Math.round(m.total - m.prev);
  const when = m.current ? 'at this point last month' : 'the month before';
  cmpText = !m.hasPrev ? (m.count ? plural(m.count, 'expense') : 'Nothing spent yet')
    : diff === 0 ? `Same as ${when}` : `${rs0(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${when}`;
  dayData = { ym, days: m.days };
  const inv = L.investedIn(st, ym, today()), inn = L.sum(st.income.filter(t => t.date.startsWith(ym)));
  const parts = [...m.cats.map(([k, v]) => ({ act: 'cat', id: k, ic: cat(k)[1], tint: tint(k), title: cat(k)[0], v })),
    ...m.pots.map(([k, v]) => { const p = find('pots', k); return { act: 'pot', id: k, ic: potKind(p?.kind)[1], title: p?.name || 'Trip', v }; })].sort((a, b) => b.v - a.v);
  const list = recent(st.tx.filter(t => t.date.startsWith(ym))).slice(0, 5);
  const h = new Date().getHours(), name = st.prefs.name;
  const hello = `<div class="hello"><div><p>Good ${h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'}</p><h1>${name ? esc(name) : 'Your money'}</h1></div>
    <button class="ava" data-act="prefs" aria-label="Personalise">${name ? esc([...name][0].toUpperCase()) : icon('user')}</button></div>`;
  return `${hello}<div class="top">${monthNav()}</div>${notice()}${m.current ? wallet(true) : ''}
  <section class="card spent"><p class="mute">Spent</p>${big(m.total, 'spent')}<p class="mute" id="read" aria-live="polite">${cmpText}</p>${m.count ? chart(m, ym) : ''}</section>
  ${inn || inv ? `<div class="tiles">${inn ? `<div class="card"><small>Money in</small><b class="num">${rs0(inn)}</b></div>` : ''}${inv ? `<div class="card"><small>Invested</small><b class="num">${rs0(inv)}</b></div>` : ''}</div>` : ''}
  ${parts.length ? `<h2>Where it went</h2><div class="card">${parts.map(x => row({ ...x, right: rs(x.v), rsub: Math.round(x.v / m.total * 100) + '%', bar: x.v / parts[0].v * 100 })).join('')}</div>` : ''}
  ${list.length ? `<h2>Recent</h2><div class="card">${list.map(t => txRow(t)).join('')}</div>`
    : empty('No expenses this month', 'Tap + to add one.')}`;
}
let catFilter = null;
const potOrder = () => { const last = {}; for (const t of st.tx) if (t.pot && t.date > (last[t.pot] || '')) last[t.pot] = t.date; return [...st.pots].sort((a, b) => (last[b.id] || '9').localeCompare(last[a.id] || '9')); };
const chipBar = () => `<div class="chipbar" id="chips"><button data-act="all" ${potId || months ? '' : 'aria-current="true"'}>All</button><button data-act="months" ${months ? 'aria-current="true"' : ''}>${icon('calendar')}Months</button>${potOrder().map(p =>
  `<button data-act="pot" data-id="${esc(p.id)}" ${p.id === potId ? 'aria-current="true"' : ''}>${icon(potKind(p.kind)[1])}${esc(p.name)}</button>`).join('')}<button class="new" data-act="new-pot">${icon('plus')}New trip</button></div>`;
function expenses() {
  if (potId && !find('pots', potId)) potId = null;
  const top = `<div class="top"><h1>Expenses</h1>${potId ? '<button class="link" data-act="edit-pot">Edit trip</button>' : ''}</div>${chipBar()}`;
  if (potId) return top + potDetail();
  if (months) return top + monthsView();
  const ym = curMonth(), all = st.tx.filter(t => t.date.startsWith(ym) && (!catFilter || (!t.pot && t.cat === catFilter))), days = {};
  for (const t of recent(all)) (days[t.date] ??= []).push(t);
  return `${top}<div class="top" style="margin:4px 0 0">${monthNav()}<b class="num">${rs(L.sum(all))}</b></div>
  ${catFilter ? `<div class="note" style="margin:8px 0 0"><span>Showing ${cat(catFilter)[0]} only</span><button class="link" data-act="clear">Show all</button></div>` : ''}
  ${Object.entries(days).map(([d, a]) => `<h2>${dayName(d)}<span>${rs(L.sum(a))}</span></h2><div class="card">${a.map(t => txRow(t)).join('')}</div>`).join('')
    || empty('No expenses here', 'Tap + to add one.')}`;
}
function monthsView() {
  const tiles = L.monthTiles(st, today()); if (!tiles.length) return empty('No months yet', 'Tap + to add your first expense.');
  const max = Math.max(...tiles.map(t => t.spent), 1), years = {};
  for (const t of tiles) (years[t.ym.slice(0, 4)] ??= []).push(t);
  return Object.entries(years).sort((a, b) => b[0].localeCompare(a[0])).map(([y, a]) => `<h2>${y}<span>${rs0(L.sum(a.map(t => ({ amt: t.spent }))))}</span></h2><div class="mgrid">${a.map(t => `
    <button class="card mtile" data-act="month" data-id="${t.ym}"><small>${dt(t.ym + '-01', { month: 'long' })}</small><b class="num">${rs0(t.spent)}</b>
    <span class="bar"><i style="width:${t.spent / max * 100}%"></i></span>
    <span class="mute">${t.count ? plural(t.count, 'expense') : 'Nothing spent'}</span>
    <span class="mute">${t.top ? esc(cat(t.top[0])[0]) + ' most' : t.trips ? 'All on trips' : ''}${t.got ? `${t.top || t.trips ? ' · ' : ''}+${rs0(t.got)} in` : ''}</span></button>`).join('')}</div>`).join('');
}
function invest() {
  if (invId) return otherDetail();
  const now = today(), p = L.portfolio(st, now), g = gain(p.inv, p.val);
  const sec = (t, key, rows, hint, more) => `<h2>${t}<span>${rows.length ? rs0(p[key].val) : ''}</span></h2><div class="card">${rows.join('')}
    <button class="row add" data-act="new-${key}"><span class="dot">${icon('plus')}</span><span class="grow"><span>${rows.length ? 'Add another ' + more : 'Add ' + hint}</span></span></button></div>`;
  const on = a => a.filter(x => !x.closed), fds = on(st.fds).sort((a, b) => a.end.localeCompare(b.end)).map(f => {
    const d = L.daysBetween(now, f.end);
    return row({ act: 'fd', id: f.id, ic: 'landmark', title: f.name, sub: `${f.rate}% · ${d > 0 ? plural(d, 'day') + ' left' : 'Matured ' + shortDate(f.end)}`, right: rs0(L.fdValue(f, now)), rsub: `${rs0(L.fdMaturity(f))} at end` });
  });
  const sips = on(st.sips).map(s => {
    const inv = L.sipInvested(s, now), nx = L.sipNext(s, now);
    return row({ act: 'sip', id: s.id, ic: 'repeat', title: s.name, sub: `${rs(L.sipAmount(s))}/month · ${nx ? 'next ' + dt(nx, { day: 'numeric', month: 'short' }) : 'stopped'}`, right: rs0(L.currentValue(s, inv)), rsub: `${rs0(inv)} in` });
  });
  const others = on(st.others).map(o => {
    const inv = L.otherInvested(o);
    return row({ act: 'other', id: o.id, ic: 'coins', title: o.name, sub: plural(o.adds.length, 'addition'), right: rs0(L.currentValue(o, inv)), rsub: `${rs0(inv)} in` });
  });
  return `<div class="top"><h1>Investments</h1></div><section class="hero"><p style="margin:0">Current value</p>${big(p.val, 'inv')}<p>${rs0(p.inv)} invested${g ? ' · ' + g : ''}</p></section>
  ${sec('Fixed deposits', 'fd', fds, 'a fixed deposit', 'FD')}${sec('SIPs', 'sip', sips, 'a SIP', 'SIP')}${sec('Other', 'other', others, 'gold, stocks, PPF or anything else', 'investment')}`;
}
function otherDetail() {
  const o = st.others.find(x => x.id === invId && !x.closed); if (!o) { invId = null; return invest(); }
  const inv = L.otherInvested(o), val = L.currentValue(o, inv), g = gain(inv, val);
  return `<div class="top">${back('Investments')}<button class="link" data-act="edit-other">Edit</button></div><h1>${esc(o.name)}</h1>
  <section class="hero">${big(val, o.id)}<p>${rs0(inv)} invested${g ? ' · ' + g : ''}</p></section>
  <h2>Additions</h2>${o.adds.length ? `<div class="card">${recent(o.adds).map(a => row({ act: 'addition', id: a.id, ic: 'plus', title: shortDate(a.date), right: rs(a.amt) })).join('')}</div>` : empty('Nothing added yet', 'Tap + to add money to this.')}`;
}
function potDetail() {
  const p = find('pots', potId), tx = st.tx.filter(t => t.pot === p.id), s = L.sum(tx), left = p.budget - s;
  return `<section class="card spent"><p class="mute">${esc(p.name)}, total so far</p>${big(s, p.id)}${p.budget ? `<div class="bar ${left < 0 ? 'over' : ''}" style="margin-top:14px"><i style="width:${Math.min(100, s / p.budget * 100)}%"></i></div><p class="${left < 0 ? 'bad' : 'mute'}">${left < 0 ? `${rs(-left)} over the ${rs(p.budget)} budget` : `${rs(left)} left of ${rs(p.budget)}`}</p>` : `<p class="mute">${plural(tx.length, 'expense')}</p>`}</section>
  ${tx.length ? `<div class="card">${recent(tx).map(t => txRow(t, true)).join('')}</div>` : empty('No expenses yet', 'Tap + to add the first one, like tickets or a hotel.')}`;
}
function account() {
  const inc = recent(st.income), nx = L.nextSalary(st);
  return `<div class="top"><h1>Account</h1></div>${wallet()}
  ${st.acct ? `<p class="hint" style="padding:0 4px 14px">Goes up with salary and money in, and down with expenses${st.acct.invest ? ' and investments' : ''}. Entries dated before ${shortDate(st.acct.at)} don’t change it.</p>` : ''}
  <div class="card">${row({ act: 'salary', id: '', ic: 'banknote', title: 'Monthly salary', sub: nx ? 'Next on ' + shortDate(nx) : 'Added to your balance every payday', right: st.salary ? rs(st.salary.amt) : 'Set' })}
  ${row({ act: 'prefs', id: '', ic: 'sparkles', title: 'Name and theme', sub: THEMES[st.prefs.theme]?.[0] || '', right: '' })}
  ${row({ act: 'backup-sheet', id: '', ic: 'settings', title: 'Backup and restore', sub: st.backupAt ? 'Last backup ' + shortDate(st.backupAt) : 'No backup yet', right: '' })}
  ${row({ act: 'sync-sheet', id: '', ic: 'sheet', title: 'Google Sheet sync', sub: syncText(), right: '' })}</div>
  <h2>Money in</h2>${inc.length ? `<div class="card">${inc.slice(0, 24).map(incRow).join('')}</div>` : empty('Nothing yet', 'Salary appears here on payday. Tap + for a bonus, refund or anything else.')}`;
}
const isIOS = /iPhone|iPad/.test(navigator.userAgent), installed = !!native || navigator.standalone || matchMedia('(display-mode:standalone)').matches;
function notice() {
  if (isIOS && !installed) return `<div class="note"><span><strong>Add this to your Home Screen first.</strong> Tap Share, then Add to Home Screen. Entries made here in Safari won’t carry over.</span></div>`;
  const from = st.backupAt || st.since;
  if (from && L.daysBetween(from, today()) >= 30) return `<div class="note"><span>${st.backupAt ? `Last backup was ${shortDate(st.backupAt)}.` : 'You haven’t made a backup yet.'}</span><button class="link" data-act="backup">Back up</button></div>`;
  return '';
}
const TABS = { home: ['Home', 'chart-pie', home], expenses: ['Expenses', 'list', expenses], invest: ['Investments', 'trending-up', invest], account: ['Account', 'wallet', account] };
const calm = matchMedia('(prefers-reduced-motion:reduce)'), shown = {};
function render(enter) {
  applyTheme(st.prefs.theme);
  const v = $('#view');
  v.innerHTML = TABS[tab][2]();
  v.classList.remove('enter'); if (enter) { void v.offsetWidth; v.classList.add('enter'); }
  const btn = ([k, [n, i]]) => `<button data-act="tab" data-id="${k}" ${k === tab ? 'aria-current="page"' : ''}>${icon(i)}${n}</button>`, t = Object.entries(TABS);
  $('#tabs').innerHTML = t.slice(0, 2).map(btn).join('') + `<button id="fab" data-act="add" aria-label="Add">${icon('plus')}</button>` + t.slice(2).map(btn).join('');
  const bar = $('#chips'), sel = bar?.querySelector('[aria-current]'); if (sel) bar.scrollLeft = sel.offsetLeft - 60;
  v.querySelectorAll('[data-n]').forEach(roll);
}
// Big numbers roll from their previous value to the new one.
function roll(el) {
  const to = +el.dataset.n, from = shown[el.dataset.key] ?? 0, t0 = performance.now(); shown[el.dataset.key] = to;
  if (from === to || calm.matches) return;
  const step = t => { if (!el.isConnected) return; const k = Math.min(1, Math.max(0, (t - t0) / 500)); el.textContent = rs0(from + (to - from) * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

/* ---------- sheets ---------- */
const sheet = $('#sheet');
const f = (label, name, o = {}) => `<label class="f"><span>${label}</span><input name="${name}" type="${o.type || 'text'}" value="${o.type === 'checkbox' ? 1 : esc(o.value)}" placeholder="${esc(o.ph || '')}" ${o.num ? 'inputmode="decimal"' : ''} ${o.checked ? 'checked' : ''} maxlength="${o.max || 60}" autocomplete="off" ${o.type === 'url' ? 'autocapitalize="off" spellcheck="false"' : ''}></label>`;
const amtField = (v, name = 'amt') => `<div class="amt"><span>₹</span><input name="${name}" class="amtin" inputmode="decimal" placeholder="0" value="${plain(v)}" aria-label="Amount in rupees" autocomplete="off" maxlength="14"></div>`;
const picker = (opts, name, sel, tinted) => `<div class="pick">${Object.entries(opts).map(([k, [n, i]]) => `<label><input type="radio" name="${name}" value="${k}" ${k === sel ? 'checked' : ''}><span class="dot ${tinted ? tint(k) : ''}">${icon(i)}</span>${n}</label>`).join('')}</div>`;
function openSheet({ title, body, save: onSave, actions = {}, focus, ready }) {
  sheet.innerHTML = `<form novalidate><div class="bar-top"><button type="button" data-x>${onSave ? 'Cancel' : 'Close'}</button><strong>${title}</strong>${onSave ? '<button type="submit">Save</button>' : '<span></span>'}</div>
  <div class="body"><p class="err" role="alert"></p>${body}${Object.entries(actions).map(([k, a]) => `<button type="button" class="act ${a.bad ? 'bad' : ''}" data-k="${k}">${a.label}</button>`).join('')}</div></form>`;
  const form = sheet.querySelector('form');
  form.onsubmit = e => {
    e.preventDefault(); if (!onSave) return;
    try { const commit = onSave(Object.fromEntries(new FormData(form))); sheet.close(); commit(); }
    catch (x) { if (!(x instanceof Bad)) throw x; sheet.querySelector('.err').textContent = x.message; sheet.scrollTop = 0; }
  };
  const amt = form.querySelector('.amtin'), fit = () => { if (amt) amt.style.width = Math.max(1, amt.value.length) * .63 + .12 + 'em'; };
  form.oninput = () => { fit(); sheet.querySelector('.err').textContent = ''; };
  fit(); ready?.(form);
  sheet.querySelector('[data-x]').onclick = () => sheet.close();
  sheet.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { sheet.close(); actions[b.dataset.k].run(); });
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
  const el = focus && form.elements[focus]; if (el) el.focus(); else document.activeElement?.blur();
}
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
class Bad extends Error { }
const need = (ok, msg) => { if (!ok) throw new Bad(msg); };
const getAmt = (v, what = 'an amount') => { const n = L.parseAmount(v); need(n > 0, `Enter ${what} above zero.`); return n; };
const getOpt = (v, what) => { if (!v.trim()) return null; const n = L.parseAmount(v); need(n >= 0, `${what} should be a number.`); return n; };
const getDate = (v, what = 'a date', future) => { need(L.validDate(v) && v >= '1990-01-01' && v <= '2100-01-01', `Choose ${what}.`); need(future || v <= today(), 'The date can’t be in the future.'); return v; };
const getName = v => { need(v.trim(), 'Enter a name.'); return v.trim(); };
const del = (run, label = 'Delete') => ({ label, bad: true, run });
const drop = (key, id) => { st[key] = st[key].filter(x => x.id !== id); };

const seg = v => `<div class="seg"><label><input type="radio" name="type" value="out" ${v === 'out' ? 'checked' : ''}>Expense</label><label><input type="radio" name="type" value="in" ${v === 'in' ? 'checked' : ''}>Money in</label></div>`;
const potPick = sel => `<p class="lab">Part of</p><div class="chipbar pickbar">${[['', 'Everyday', ''], ...potOrder().map(p => [p.id, p.name, potKind(p.kind)[1]]), ['new', 'New trip', 'plus']].map(([v, n, i]) =>
  `<label><input type="radio" name="pot" value="${esc(v)}" ${v === (sel || '') ? 'checked' : ''}>${i ? icon(i) : ''}${esc(n)}</label>`).join('')}</div><div class="card newpot">${f('Trip name', 'potName', { ph: 'Vietnam, tickets home…' })}</div>`;
function txSheet(t, pot = t?.pot || null, type = 'out') {
  const r = t?.rid && find('rec', t.rid), often = t ? [] : L.frequent(st, today());
  const last = month && !t ? month + '-01' : today();
  openSheet({
    title: t ? 'Edit expense' : 'Add', focus: t ? '' : 'amt',
    body: (t ? '' : seg(type)) + amtField(t?.amt) + `<div class="exp">${often.length ? `<div class="chipbar often">${often.map((o, i) => `<button type="button" data-often="${i}">${icon(cat(o.cat)[1])}${esc(o.note)} ${rs(o.amt)}</button>`).join('')}</div>` : ''}${picker(CATS, 'cat', t?.cat || 'food', true)}${potPick(pot)}</div>
      <div class="card">${f('Note', 'note', { value: t?.note, ph: 'Optional' })}${f('Date', 'date', { type: 'date', value: t?.date || last })}<div class="exp">${f('Repeat every month', 'rep', { type: 'checkbox', checked: r })}</div></div>
      ${r ? '<p class="hint">A new amount, category or note also applies to future months.</p>' : ''}`,
    ready: form => {
      sheet.querySelectorAll('[data-often]').forEach(b => b.onclick = () => { const o = often[b.dataset.often]; form.elements.amt.value = plain(o.amt); form.elements.note.value = o.note; form.elements.cat.value = o.cat; form.oninput(); });
      form.addEventListener('change', e => { if (e.target.name === 'pot' && e.target.value === 'new') form.elements.potName.focus(); });
    },
    save: d => {
      const amt = getAmt(d.amt), date = getDate(d.date), note = d.note.trim();
      if (d.type === 'in') return () => change(() => st.income.push({ id: newId(), amt, date, note }), `Added ${rs(amt)}`);
      if (d.pot === 'new') need(d.potName.trim(), 'Name the trip.');
      const n = { amt, date, note, cat: d.cat || 'other' };
      return () => change(() => {
        n.pot = d.pot || null;
        if (d.pot === 'new') st.pots.push({ id: n.pot = newId(), name: d.potName.trim(), kind: 'trip', budget: null });
        let x = t && find('tx', t.id);
        if (x) Object.assign(x, n); else st.tx.push(x = { id: newId(), rid: null, ...n });
        const rec = find('rec', x.rid), keep = { amt, cat: n.cat, note, pot: n.pot };
        if (d.rep && rec) Object.assign(rec, keep);
        else if (d.rep) { x.rid = newId(); st.rec.push({ id: x.rid, ...keep, day: +date.slice(8), last: date.slice(0, 7) }); L.runRepeats(st, today(), newId); }
        else if (rec) stopRepeat(rec.id);
      }, t ? 'Saved' : `Added ${rs(amt)}`);
    },
    actions: t ? {
      one: del(() => ACTS['del-tx'](t.id), r ? 'Delete this month only' : 'Delete'),
      ...(r && { all: del(() => change(() => { drop('tx', t.id); stopRepeat(r.id); }, 'Deleted and stopped repeating'), 'Delete and stop repeating') })
    } : {}
  });
}
function incSheet(t) {
  openSheet({
    title: 'Money in', body: amtField(t.amt) + `<div class="card">${f('Note', 'note', { value: t.note, ph: 'Optional' })}${f('Date', 'date', { type: 'date', value: t.date })}</div>${t.sal ? '<p class="hint">This changes one month only.</p>' : ''}`,
    save: d => { const n = { amt: getAmt(d.amt), date: getDate(d.date), note: d.note.trim() }; return () => change(() => Object.assign(find('income', t.id), n), 'Saved'); },
    actions: { d: del(() => ACTS['del-inc'](t.id)) }
  });
}
function balanceSheet() {
  const b = L.balance(st, today()), was = plain(b);
  openSheet({
    title: 'Account balance', focus: 'amt',
    body: amtField(b) + `<p class="hint" style="text-align:center;padding:0 0 16px">What your bank app shows right now</p>
      <div class="card">${st.acct ? '' : f('Monthly salary', 'sal', { num: 1, ph: 'Optional', value: plain(st.salary?.amt) }) + f('Payday (day of month)', 'day', { num: 1, value: st.salary?.day || 1 })}${f('Take investments out of balance', 'invest', { type: 'checkbox', checked: st.acct ? st.acct.invest : true })}</div>
      ${st.acct ? '' : '<p class="hint">If this month’s payday has passed, the app assumes your salary is already in the balance.</p>'}`,
    save: d => {
      const neg = /^\s*[-−]/.test(d.amt), n = L.parseAmount(d.amt.replace(/[-−]/, '')); need(n >= 0, 'Enter your balance.');
      const typed = neg ? -n : n, inv = !!d.invest, sal = st.acct ? null : getSal(d);
      return () => change(() => {
        if (!st.acct || d.amt !== was || inv !== st.acct.invest) L.setBalance(st, d.amt === was ? b : typed, inv, today());
        if (sal) L.setSalary(st, sal.amt, sal.day, today());
      }, 'Balance updated');
    }
  });
}
const getSal = d => { const amt = getOpt(d.sal, 'Salary'), day = Number(d.day); if (amt) need(Number.isInteger(day) && day >= 1 && day <= 31, 'Payday should be a day from 1 to 31.'); return { amt, day }; };
function prefsSheet() {
  openSheet({
    title: 'Make it yours', focus: st.prefs.name ? '' : 'name',
    body: `<div class="card" style="margin-bottom:18px">${f('Your name', 'name', { value: st.prefs.name, ph: 'For the greeting' })}</div><p class="lab">Theme</p>
      <div class="themes">${Object.entries(THEMES).map(([k, [n]]) => `<label><input type="radio" name="theme" value="${k}" ${k === st.prefs.theme ? 'checked' : ''}><i class="t-${k}"></i>${n}</label>`).join('')}</div>`,
    ready: form => form.addEventListener('change', e => { if (e.target.name === 'theme') applyTheme(e.target.value); }),
    save: d => () => change(() => { st.prefs = { name: d.name.trim().slice(0, 30), theme: d.theme }; }, 'Saved')
  });
}
sheet.addEventListener('close', () => applyTheme(st.prefs.theme)); // cancelling undoes a theme preview
function salarySheet() {
  openSheet({
    title: 'Monthly salary', focus: st.salary ? '' : 'sal', body: amtField(st.salary?.amt, 'sal') + `<div class="card">${f('Payday (day of month)', 'day', { num: 1, value: st.salary?.day || 1 })}</div><p class="hint">Added to your balance automatically on payday. Changes apply from the next one.</p>`,
    save: d => { need(d.sal.trim(), 'Enter your salary.'); const n = getSal(d); need(n.amt, 'Enter an amount above zero.'); return () => change(() => L.setSalary(st, n.amt, n.day, today()), 'Salary saved'); },
    actions: st.salary ? { d: del(() => change(() => { st.salary = null; }, 'Salary stopped'), 'Stop adding salary') } : {}
  });
}
function stopRepeat(id) { drop('rec', id); for (const t of st.tx) if (t.rid === id) t.rid = null; }

const unpot = id => { drop('pots', id); for (const r of st.rec) if (r.pot === id) r.pot = null; };
function potSheet(p) {
  openSheet({
    title: p ? 'Edit trip' : 'New trip', focus: p ? '' : 'name',
    body: picker(POTS, 'kind', p?.kind || 'trip') + `<div class="card">${f('Name', 'name', { value: p?.name, ph: 'Vietnam, tickets home…' })}${f('Budget', 'budget', { value: plain(p?.budget), ph: 'Optional', num: 1 })}</div>`,
    save: d => {
      const n = { name: getName(d.name), kind: d.kind, budget: getOpt(d.budget, 'Budget') || null };
      return () => change(() => { if (p) Object.assign(st.pots.find(x => x.id === p.id), n); else { const id = newId(); st.pots.push({ id, ...n }); potId = id; months = false; } });
    },
    actions: p ? {
      k: del(() => change(() => { unpot(p.id); for (const t of st.tx) if (t.pot === p.id) t.pot = null; }, 'Moved to everyday expenses'), 'Delete trip, keep its expenses'),
      d: del(() => change(() => { unpot(p.id); st.tx = st.tx.filter(t => t.pot !== p.id); }, 'Trip and expenses deleted'), 'Delete trip and its expenses')
    } : {}
  });
}
// Sold or withdrawn: it leaves Investments and, if a balance is set, the money goes back to it.
const closeInv = (key, id, value) => ({ label: `Withdrawn${st.acct ? `: add ${rs0(value)} to balance` : ' or sold'}`, run: () => change(() => {
  const x = find(key, id); x.closed = today(); if (key === 'sips' && !(x.end && x.end < today())) x.end = today();
  if (st.acct && value > 0) st.income.push({ id: newId(), amt: Math.round(value * 100) / 100, date: today(), note: `${x.name} withdrawn` });
}, 'Moved out of investments') });
function fdSheet(x) {
  openSheet({
    title: x ? 'Fixed deposit' : 'New fixed deposit', focus: x ? '' : 'amt',
    body: amtField(x?.amt) + `<div class="card">${f('Bank', 'name', { value: x?.name, ph: 'Bank name' })}${f('Interest rate, % a year', 'rate', { value: x?.rate, ph: '7.1', num: 1 })}${f('Start date', 'start', { type: 'date', value: x?.start || today() })}${f('Maturity date', 'end', { type: 'date', value: x?.end || L.addMonths(today(), 12) })}</div>
      <p class="hint">${x ? `Pays about ${rs0(L.fdMaturity(x))} on ${shortDate(x.end)}. ` : ''}Interest is compounded every quarter. Your bank’s figure may differ slightly.</p>`,
    save: d => {
      const n = { amt: getAmt(d.amt), name: getName(d.name), rate: getAmt(d.rate, 'a rate'), start: getDate(d.start, 'a start date'), end: getDate(d.end, 'a maturity date', true) };
      need(n.rate <= 30, 'Check the rate. It should be a yearly percentage.'); need(n.end > n.start, 'Maturity has to be after the start date.');
      return () => change(() => { if (x) Object.assign(st.fds.find(y => y.id === x.id), n); else st.fds.push({ id: newId(), ...n }); }, 'Saved');
    },
    actions: x ? { c: closeInv('fds', x.id, L.fdValue(x, today())), d: del(() => change(() => drop('fds', x.id), 'Fixed deposit deleted')) } : {}
  });
}
// Keeps the typed value unless it was edited. An unchanged field must not freeze growth.
const setValue = (obj, typed, shown, inv) => { if (typed == null) { obj.value = null; obj.base = null; } else if (plain(typed) !== shown) { obj.value = typed; obj.base = inv; } };
function sipSheet(s) {
  const shown = s && s.value != null ? plain(L.currentValue(s, L.sipInvested(s, today()))) : '';
  openSheet({
    title: s ? 'SIP' : 'New SIP', focus: s ? '' : 'amt',
    body: amtField(s && L.sipAmount(s)) + `<div class="card">${f('Fund', 'name', { value: s?.name, ph: 'Fund name' })}${f('First instalment', 'start', { type: 'date', value: s?.start || today() })}${s?.end ? f('Stopped on', 'end', { type: 'date', value: s.end }) : ''}${f('Current value', 'value', { value: shown, ph: 'Optional', num: 1 })}${s ? f('Keep past instalments as they were', 'next', { type: 'checkbox', checked: true }) : ''}</div>
      <p class="hint">The amount is per month. Instalments are added on the same day each month, starting from the first one. Update the current value from your fund app whenever you like.</p>`,
    save: d => {
      const amt = getAmt(d.amt), name = getName(d.name), start = getDate(d.start, 'the first instalment date', true), end = d.end ? getDate(d.end, 'a stop date', true) : null, value = getOpt(d.value, 'Current value');
      need(!end || end >= start, 'The stop date has to be after the first instalment.');
      return () => change(() => {
        let x = s && st.sips.find(y => y.id === s.id);
        if (!x) st.sips.push(x = { id: newId(), steps: [{ from: start, amt }], value: null, base: null });
        const before = s ? L.sipInvested(x, today()) : 0;
        Object.assign(x, { name, start, end });
        if (s && amt !== L.sipAmount(x)) {
          const t = new Date(); t.setDate(t.getDate() + 1); const from = L.iso(t);
          if (d.next && start <= today()) x.steps = [...x.steps.filter(p => p.from < from), { from, amt }]; else x.steps = [{ from: start, amt }];
        }
        const inv = L.sipInvested(x, today());
        if (x.value != null) x.base += inv - before; // correcting history should not move the value
        setValue(x, value, shown, inv);
      }, 'Saved');
    },
    actions: s ? { ...(!s.end && s.start <= today() && { stop: { label: 'Mark as stopped', run: () => change(() => { find('sips', s.id).end = today(); }, 'SIP stopped') } }), c: closeInv('sips', s.id, L.currentValue(s, L.sipInvested(s, today()))), d: del(() => change(() => drop('sips', s.id), 'SIP deleted')) } : {}
  });
}
function otherSheet(o) {
  const inv = o ? L.otherInvested(o) : 0, shown = o && o.value != null ? plain(L.currentValue(o, inv)) : '';
  openSheet({
    title: o ? 'Edit investment' : 'New investment', focus: o ? '' : 'amt',
    body: (o ? '' : amtField()) + `<div class="card">${f('Name', 'name', { value: o?.name, ph: 'Gold, stocks, PPF…' })}${o ? '' : f('Date', 'date', { type: 'date', value: today() })}${o ? f('Current value', 'value', { value: shown, ph: plain(inv), num: 1 }) : ''}</div>${o ? '' : '<p class="hint">You can add more money to this later and update what it’s worth.</p>'}`,
    save: d => {
      const name = getName(d.name), value = o ? getOpt(d.value, 'Current value') : null, first = o ? null : { id: newId(), amt: getAmt(d.amt), date: getDate(d.date) };
      return () => change(() => {
        if (o) { const x = st.others.find(y => y.id === o.id); x.name = name; setValue(x, value, shown, inv); }
        else st.others.push({ id: newId(), name, value: null, base: null, adds: [first] });
      }, 'Saved');
    },
    actions: o ? { c: closeInv('others', o.id, L.currentValue(o, inv)), d: del(() => change(() => drop('others', o.id), 'Investment deleted')) } : {}
  });
}
function additionSheet(a) {
  const o = st.others.find(x => x.id === invId);
  openSheet({
    title: a ? 'Edit addition' : 'Add money', focus: a ? '' : 'amt',
    body: amtField(a?.amt) + `<div class="card">${f('Date', 'date', { type: 'date', value: a?.date || today() })}</div>`,
    save: d => {
      const n = { amt: getAmt(d.amt), date: getDate(d.date) };
      return () => change(() => { const x = st.others.find(y => y.id === o.id); if (a) Object.assign(x.adds.find(y => y.id === a.id), n); else x.adds.push({ id: newId(), ...n }); }, 'Saved');
    },
    actions: a ? { d: del(() => change(() => { const x = st.others.find(y => y.id === o.id); x.adds = x.adds.filter(y => y.id !== a.id); }, 'Addition deleted')) } : {}
  });
}
function investMenu() {
  openSheet({ title: 'Add investment', body: '', actions: { fd: { label: 'Fixed deposit', run: () => fdSheet() }, sip: { label: 'SIP', run: () => sipSheet() }, other: { label: 'Other investment', run: () => otherSheet() } } });
}

/* ---------- backup ---------- */
async function backup() {
  const name = `expenses-backup-${today()}.json`, file = new File([JSON.stringify({ ...st, backupAt: today() })], name, { type: 'application/json' });
  if (native) native.postMessage({ type: 'share', name, data: await file.text() });
  else if (isIOS && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') toast('Backup didn’t work. Please try again.'); return; }
  } else {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
  }
  st.backupAt = today(); save(); render(); toast('Backup created');
}
function restore() {
  const i = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
  i.onchange = async () => {
    try {
      const next = L.readBackup(await i.files[0].text());
      if (!confirm(`Replace everything in the app with this backup (${plural(next.tx.length, 'expense')})?`)) return;
      potId = invId = null;
      change(() => { st = next; L.runRepeats(st, today(), newId); L.runSalary(st, today(), newId); }, 'Backup restored');
    } catch (e) { toast(e.message); }
  };
  i.click();
}
function settings() {
  openSheet({
    title: 'Backup', body: `<p class="hint" style="padding:0 4px 8px">Your entries are stored only on this phone. Save a backup to Files or iCloud Drive now and then. If you delete the app or lose the phone, the backup is the only copy. ${st.backupAt ? `<br><br>Last backup: ${shortDate(st.backupAt)}.` : ''}</p>`,
    actions: { b: { label: 'Back up now', run: backup }, r: { label: 'Restore from a backup', run: restore } }
  });
}

/* ---------- Google Sheet sync ---------- */
// The phone stays the main copy. After each change the whole state goes to the user's own Apps Script,
// which rewrites the tabs. Settings stay out of the data, so backups and undo never touch them.
const SYNC_KEY = 'expenses.sync';
let sync = (() => { try { return JSON.parse(localStorage.getItem(SYNC_KEY)) || {}; } catch { return {}; } })(), syncing = false, syncTimer;
const keepSync = () => { try { localStorage.setItem(SYNC_KEY, JSON.stringify(sync)); } catch { } };
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), b => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'[b % 56]).join('');
const goodUrl = u => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u);
function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : shortDate(L.iso(new Date(ms)));
}
function syncText() {
  if (!sync.url) return 'Not set up';
  if (syncing) return 'Syncing…';
  if (sync.dirty && !navigator.onLine) return 'Waiting for internet';
  if (sync.err) return 'Didn’t sync: ' + sync.err;
  return sync.at ? 'Synced ' + ago(sync.at) : 'Not synced yet';
}
const showSync = () => document.querySelectorAll('[data-act=sync-sheet] small, .syncst').forEach(e => e.textContent = syncText());
// iPhones don't always fire 'online', so retry a waiting change now and then (not after the script refused it).
setInterval(() => { if (document.hidden) return; if (sync.dirty && navigator.onLine && (!sync.err || sync.net)) syncNow(); else showSync(); }, 30000);

async function callSheet(body) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 25000);
  let r;
  try {
    r = await fetch(sync.url, { method: 'POST', body: JSON.stringify({ secret: sync.code, ...body }), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: ctl.signal });
  } catch { throw Object.assign(new Error(navigator.onLine ? 'Couldn’t reach your script. Check the link.' : 'No internet'), { net: true }); }
  finally { clearTimeout(t); }
  let j; try { j = await r.json(); } catch { throw new Error('Couldn’t read the reply. Check the link and that access is set to Anyone.'); }
  if (!j.ok) throw new Error(j.error || 'Your script refused it');
  return j;
}
function syncSoon() {
  if (!sync.url) return;
  sync.dirty = 1; keepSync();
  clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 1500);
}
async function syncNow() {
  if (!sync.url || syncing) return;
  if (!navigator.onLine) return showSync();
  syncing = true; sync.dirty = 0; showSync();
  try {
    const at = Date.now();
    await callSheet({ action: 'push', at, data: st, tabs: L.sheetTabs(st, today(), { cat: k => cat(k)[0], kind: k => potKind(k)[0] }) });
    sync.at = at; sync.err = null; sync.net = false;
  } catch (e) { sync.err = e.message; sync.net = !!e.net; sync.dirty = 1; }
  syncing = false; keepSync(); showSync();
  if (sync.dirty && !sync.err) syncSoon(); // something changed while sending
}
const hasData = d => !!(d.acct || ['tx', 'income', 'fds', 'sips', 'others', 'pots'].some(k => d[k]?.length));
function useSheetData(data) {
  const next = L.readBackup(JSON.stringify(data));
  potId = invId = null;
  change(() => { st = next; L.runRepeats(st, today(), newId); L.runSalary(st, today(), newId); }, 'Restored from Google Sheet');
}
async function sheetRestore() {
  try {
    const r = await callSheet({ action: 'get' });
    if (!r.data) return toast('Your Google Sheet has no data yet.');
    if (!confirm(`Replace everything in the app with your Google Sheet copy (${plural(r.data.tx?.length || 0, 'expense')}, synced ${ago(r.at)})?`)) return;
    useSheetData(r.data);
  } catch (e) { toast(e.message); }
}
// First connection: check the link and code, and never let an empty phone wipe a Sheet that has data.
async function connect(url, code) {
  const was = { ...sync };
  sync = { url, code }; showSync();
  try {
    const r = await callSheet({ action: 'get' });
    if (r.data && hasData(r.data)) {
      if (!hasData(st)) {
        if (confirm(`Your Google Sheet has ${plural(r.data.tx?.length || 0, 'expense')}. Put them on this phone?`)) { keepSync(); useSheetData(r.data); return; }
      } else if (!confirm('Your Google Sheet already has data. Replace it with what’s on this phone?')) throw new Error('Sync not turned on');
    }
    keepSync(); toast('Sync turned on'); syncNow();
  } catch (e) { sync = was.url ? was : { code }; keepSync(); showSync(); toast(e.message); }
}
function syncSheet() {
  sync.code ||= newCode(); keepSync();
  const on = !!sync.url;
  openSheet({
    title: 'Google Sheet sync',
    body: `<p class="hint" style="padding:0 4px 12px">After each change, everything is copied to your own Google Sheet. This phone stays the main copy and works offline. <strong class="syncst">${esc(syncText())}</strong></p>
      <div class="card">${f('Secret code', 'code', { value: sync.code, max: 64 })}${f('Web app link', 'url', { type: 'url', value: sync.url, ph: 'https://script.google.com/…/exec', max: 300 })}</div>
      <p class="hint" style="padding:8px 4px 16px">Put this code in the script first, then paste the script’s web app link here. <button type="button" class="link" data-copy>Copy code</button></p>`,
    ready: form => {
      const b = sheet.querySelector('[data-copy]');
      b.onclick = async () => { try { await navigator.clipboard.writeText(form.elements.code.value.trim()); b.textContent = 'Copied'; } catch { form.elements.code.select(); } };
    },
    save: d => {
      const url = d.url.trim(), code = d.code.trim();
      need(/^[A-Za-z0-9]{16,64}$/.test(code), 'The secret code should be 16 or more letters and numbers.');
      need(goodUrl(url), 'Paste the web app link that ends in /exec.');
      return () => connect(url, code);
    },
    actions: on ? {
      now: { label: 'Sync now', run: syncNow },
      get: { label: 'Restore from Google Sheet', run: sheetRestore },
      off: { label: 'Turn off sync', bad: true, run: () => { sync = { code: sync.code }; keepSync(); render(); toast('Sync turned off. Your Sheet keeps its copy.'); } }
    } : {}
  });
}
addEventListener('online', () => { if (sync.dirty) syncNow(); else showSync(); });
addEventListener('offline', showSync);

/* ---------- events ---------- */
const find = (k, id) => st[k].find(x => x.id === id);
const go = fn => { fn(); render(true); scrollTo(0, 0); };
const ACTS = {
  tab: id => go(() => { tab = id; potId = invId = catFilter = null; months = false; if (id === 'home' || id === 'expenses') month = null; }),
  prev: () => go(() => { month = L.shiftMonth(curMonth(), -1); }),
  next: () => go(() => { month = L.shiftMonth(curMonth(), 1); if (month >= today().slice(0, 7)) month = null; }),
  all: () => go(() => { potId = null; months = false; }),
  months: () => go(() => { potId = catFilter = null; months = true; }),
  month: ym => go(() => { months = false; month = ym >= today().slice(0, 7) ? null : ym; }),
  back: () => go(() => { potId = invId = null; }),
  cat: id => go(() => { tab = 'expenses'; potId = null; months = false; catFilter = id; }), clear: () => go(() => { catFilter = null; }),
  add: () => tab === 'invest' ? (invId ? additionSheet() : investMenu()) : txSheet(null, potId, tab === 'account' ? 'in' : 'out'),
  'del-tx': id => change(() => drop('tx', id), 'Expense deleted'), 'del-inc': id => change(() => drop('income', id), 'Deleted'),
  inc: id => incSheet(find('income', id)), balance: balanceSheet, salary: salarySheet, prefs: prefsSheet, 'new-pot': () => potSheet(),
  tx: id => txSheet(find('tx', id)), fd: id => fdSheet(find('fds', id)), sip: id => sipSheet(find('sips', id)),
  other: id => go(() => { invId = id; }), pot: id => go(() => { tab = 'expenses'; catFilter = null; months = false; potId = id; }),
  addition: id => additionSheet(find('others', invId).adds.find(a => a.id === id)),
  'edit-other': () => otherSheet(find('others', invId)), 'edit-pot': () => potSheet(find('pots', potId)),
  'new-fd': () => fdSheet(), 'new-sip': () => sipSheet(), 'new-other': () => otherSheet(), 'backup-sheet': settings, backup, 'sync-sheet': syncSheet
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) ACTS[b.dataset.act]?.(b.dataset.id); });

// Drag across the daily chart.
const dayAt = (c, x) => { const b = c.getBoundingClientRect(), n = c.children.length; return Math.max(0, Math.min(n - 1, Math.floor((x - b.left) / b.width * n))); };
let scrub = null;
document.addEventListener('pointerdown', e => { const c = e.target.closest('#chart'); if (c) { scrub = c; pickDay(dayAt(c, e.clientX)); } else if (!e.target.closest('dialog')) pickDay(null); });
document.addEventListener('pointermove', e => { const c = scrub || (e.pointerType === 'mouse' && e.target.closest?.('#chart')); if (c) pickDay(dayAt(c, e.clientX)); });
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => { scrub = null; });
document.addEventListener('keydown', e => {
  const c = e.target.closest?.('#chart'), d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!c || !d) return;
  e.preventDefault(); pickDay(Math.max(0, Math.min(c.children.length - 1, +c.getAttribute('aria-valuenow') - 1 + (c.classList.contains('on') ? d : 0))));
});

// Swipe a row left to delete it.
let sw = null, openRow = null, swallow = false;
const slide = (el, x) => { el.style.transform = x ? `translateX(${x}px)` : ''; };
document.addEventListener('pointerdown', e => {
  swallow = false;
  const el = e.target.closest('.sw .row');
  if (openRow && el !== openRow && !e.target.closest('.del')) { slide(openRow, 0); openRow = null; swallow = !!el; }
  sw = el && { el, x: e.clientX, y: e.clientY, from: el === openRow ? -92 : 0, on: false };
});
document.addEventListener('pointermove', e => {
  if (!sw) return;
  const dx = e.clientX - sw.x;
  if (!sw.on && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - sw.y)) { sw.on = true; sw.el.style.transition = 'none'; }
  if (sw.on) { sw.at = Math.min(0, sw.from + dx); slide(sw.el, sw.at); }
});
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => {
  if (sw?.on) { swallow = true; sw.el.style.transition = ''; openRow = sw.at < -46 ? sw.el : null; slide(sw.el, openRow ? -92 : 0); }
  else if (sw && sw.el === openRow) { slide(openRow, 0); openRow = null; swallow = true; }
  sw = null;
});
document.addEventListener('click', e => { if (swallow && e.target.closest('.sw .row')) { e.stopPropagation(); e.preventDefault(); } swallow = false; }, true);

// Keep the sheet above the iOS keyboard.
const vv = window.visualViewport;
vv?.addEventListener('resize', () => { const kb = Math.max(0, innerHeight - vv.height); sheet.style.marginBottom = kb > 80 ? kb + 'px' : ''; sheet.style.maxHeight = kb > 80 ? vv.height - 24 + 'px' : ''; });

function wake() { if (L.runRepeats(st, today(), newId) + L.runSalary(st, today(), newId)) save(); if (!sheet.open) render(); }
document.addEventListener('visibilitychange', () => { if (!document.hidden) { wake(); if (sync.dirty) syncNow(); } });
// Quick add from a Shortcut: #add?amt=250&cat=food&note=Lunch opens a filled-in Add sheet, saved with one tap.
function quickAdd() {
  if (!location.hash.startsWith('#add')) return;
  const p = new URLSearchParams(location.hash.slice(location.hash.indexOf('?') + 1 || location.hash.length));
  history.replaceState(null, '', location.pathname + location.search);
  txSheet(null);
  const form = sheet.querySelector('form'), amt = L.parseAmount(p.get('amt') || ''), c = (p.get('cat') || '').trim().toLowerCase();
  const key = Object.keys(CATS).find(k => k === c || CATS[k][0].toLowerCase() === c);
  if (amt > 0) form.elements.amt.value = plain(amt);
  if (key) form.elements.cat.value = key;
  if (p.get('note')) form.elements.note.value = p.get('note').slice(0, 80);
  form.oninput();
  if (navigator.standalone === false) sheet.querySelector('.err').textContent = 'This opened in Safari, not your Expenses app, so it won’t show up there.';
}
addEventListener('hashchange', quickAdd);
st = load(); wake(); quickAdd();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const had = navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js');
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !sheet.open) location.reload(); }); // new version
}
