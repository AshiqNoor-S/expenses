// Pure money and date logic. Dates are 'YYYY-MM-DD' strings in local time.
const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parts = s => s.split('-').map(Number);
export const daysIn = (y, m) => new Date(y, m, 0).getDate();
export const daysBetween = (a, b) => {
  const [y, m, d] = parts(a), [Y, M, D] = parts(b);
  return Math.round((Date.UTC(Y, M - 1, D) - Date.UTC(y, m - 1, d)) / 864e5);
};
// Keeps the day where possible: 31 Jan + 1 month = 28/29 Feb, + 2 months = 31 Mar.
export function addMonths(s, n) {
  const [y, m, d] = parts(s), t = y * 12 + m - 1 + n;
  const Y = Math.floor(t / 12), M = (t % 12) + 1;
  return `${Y}-${pad(M)}-${pad(Math.min(d, daysIn(Y, M)))}`;
}
export const shiftMonth = (ym, n) => addMonths(ym + '-01', n).slice(0, 7);
export const validDate = s => /^\d{4}-\d\d-\d\d$/.test(s) && iso(new Date(s + 'T12:00')) === s;

export function parseAmount(s) {
  const t = String(s).replace(/[₹,\s]/g, '');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return NaN;
  return Math.round(Number(t) * 100) / 100;
}
export const sum = (a, f = x => x.amt) => Math.round(a.reduce((t, x) => t + f(x), 0) * 100) / 100;

export const emptyState = () => ({ v: 1, tx: [], rec: [], fds: [], sips: [], others: [], pots: [], income: [], salary: null, acct: null, prefs: { name: '', theme: 'midnight' }, backupAt: null, since: null });

// FD, compounded quarterly.
const years = (a, b) => {
  let m = 0;
  while (addMonths(a, m + 1) <= b) m++;
  return m / 12 + daysBetween(addMonths(a, m), b) / 365;
};
export const fdValue = (fd, on) =>
  on <= fd.start ? fd.amt : fd.amt * Math.pow(1 + fd.rate / 400, 4 * years(fd.start, on < fd.end ? on : fd.end));
export const fdMaturity = fd => fdValue(fd, fd.end);

// SIP: {start, end?, steps:[{from, amt}]}. steps[0] applies from the beginning.
export function sipPayments(s, today) {
  const out = [], last = s.end && s.end < today ? s.end : today;
  for (let k = 0, d; (d = addMonths(s.start, k)) <= last; k++) {
    let amt = s.steps[0].amt;
    for (const st of s.steps.slice(1)) if (st.from <= d) amt = st.amt;
    out.push({ date: d, amt });
  }
  return out;
}
export function sipNext(s, today) {
  let k = 0;
  while (addMonths(s.start, k) <= today) k++;
  const d = addMonths(s.start, k);
  return s.end && d > s.end ? null : d;
}
export const sipAmount = s => s.steps[s.steps.length - 1].amt;
export const sipInvested = (s, today) => sum(sipPayments(s, today));
export const otherInvested = o => sum(o.adds);
// value is what you last typed, base is what was invested at that moment.
// Money added since then is counted on top until you update the value again.
export const currentValue = (x, invested) => x.value == null ? invested : Math.max(0, x.value + invested - x.base);

export function portfolio(all, today) {
  const open = k => all[k].filter(x => !x.closed), st = { fds: open('fds'), sips: open('sips'), others: open('others') };
  const fd = { inv: sum(st.fds), val: sum(st.fds, f => fdValue(f, today)) };
  const sip = { inv: sum(st.sips, s => sipInvested(s, today)), val: sum(st.sips, s => currentValue(s, sipInvested(s, today))) };
  const other = { inv: sum(st.others, otherInvested), val: sum(st.others, o => currentValue(o, otherInvested(o))) };
  return { fd, sip, other, inv: fd.inv + sip.inv + other.inv, val: fd.val + sip.val + other.val };
}
const investFlows = (st, today) => [
  ...st.fds.map(f => ({ date: f.start, amt: f.amt })),
  ...st.sips.flatMap(s => sipPayments(s, today)),
  ...st.others.flatMap(o => o.adds)];
export const investedIn = (st, ym, today) => sum(investFlows(st, today).filter(f => f.date.startsWith(ym)));

// Account balance = base + everything dated on or after `at`.
// Older entries never move it: the balance you typed already included them.
const netSince = (st, at, invest, today) => {
  const t = a => sum(a.filter(x => x.date >= at && x.date <= today));
  return t(st.income) - t(st.tx) - (invest ? t(investFlows(st, today)) : 0);
};
export const balance = (st, today) => st.acct && Math.round((st.acct.base + netSince(st, st.acct.at, st.acct.invest, today)) * 100) / 100;
// base is adjusted for entries already made today, so the result is exactly what was typed.
export function setBalance(st, typed, invest, today) {
  st.acct = { at: today, invest, base: typed - netSince(st, today, invest, today) };
}

const dueDate = (ym, day) => { const [y, m] = ym.split('-').map(Number); return `${ym}-${pad(Math.min(day, daysIn(y, m)))}`; };
// A payday that has already passed this month is taken as received, so it is not added twice.
export function setSalary(st, amt, day, today) {
  if (!amt) { st.salary = null; return; }
  const ym = today.slice(0, 7), done = dueDate(ym, day) <= today ? ym : shiftMonth(ym, -1);
  const last = st.salary && st.salary.last > done ? st.salary.last : done;
  st.salary = { amt, day, last };
}
export const nextSalary = st => st.salary && dueDate(shiftMonth(st.salary.last, 1), st.salary.day);
export function runSalary(st, today, newId) {
  let made = 0;
  for (let d; st.salary && (d = nextSalary(st)) <= today; made++) {
    st.income.push({ id: newId(), amt: st.salary.amt, date: d, note: 'Salary', sal: true });
    st.salary.last = d.slice(0, 7);
  }
  return made;
}

// Expenses you enter often, to offer as one-tap suggestions.
export function frequent(st, today) {
  const from = addMonths(today, -3), m = new Map();
  for (const t of [...st.tx].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!t.note || t.rid || t.pot || t.date < from) continue;
    const k = t.cat + '|' + t.note.toLowerCase();
    m.set(k, { n: (m.get(k)?.n || 0) + 1, amt: t.amt, cat: t.cat, note: t.note });
  }
  return [...m.values()].filter(x => x.n > 1).sort((a, b) => b.n - a.n).slice(0, 4);
}

// Monthly repeats: create every entry that has come due. `last` is the last month created,
// so deleting one entry does not bring it back.
export function runRepeats(st, today, newId) {
  let made = 0;
  for (const r of st.rec) {
    for (;;) {
      const ym = shiftMonth(r.last, 1), date = dueDate(ym, r.day);
      if (date > today) break;
      st.tx.push({ id: newId(), amt: r.amt, cat: r.cat, note: r.note, date, pot: r.pot || null, rid: r.id });
      r.last = ym; made++;
    }
  }
  return made;
}

export function monthSummary(st, ym, today) {
  const inMonth = st.tx.filter(t => t.date.startsWith(ym));
  const everyday = inMonth.filter(t => !t.pot), special = inMonth.filter(t => t.pot);
  const prev = shiftMonth(ym, -1), current = today.startsWith(ym);
  // While the month is running, compare with the same day last month, not the full month.
  const prevTx = st.tx.filter(t => t.date.startsWith(prev) && (!current || t.date.slice(8) <= today.slice(8)));
  const cats = {}, pots = {}, days = Array(daysIn(...ym.split('-').map(Number))).fill(0);
  for (const t of inMonth) days[+t.date.slice(8) - 1] += t.amt;
  for (const t of special) pots[t.pot] = (pots[t.pot] || 0) + t.amt;
  for (const t of everyday) cats[t.cat] = (cats[t.cat] || 0) + t.amt;
  return {
    total: sum(inMonth), everyday: sum(everyday), special: sum(special), count: inMonth.length, days, pots: Object.entries(pots),
    prev: sum(prevTx), hasPrev: st.tx.some(t => t.date.startsWith(prev)), current,
    cats: Object.entries(cats).sort((a, b) => b[1] - a[1])
  };
}

// Rejects anything that is not one of our backups, so a wrong file cannot replace the data.
export function readBackup(text) {
  const bad = () => { throw new Error('That file is not a backup from this app.'); };
  let d; try { d = JSON.parse(text); } catch { bad(); }
  if (!d || d.v !== 1) bad();
  d.income ??= []; // added in version 2
  d.prefs = { name: typeof d.prefs?.name === 'string' ? d.prefs.name.slice(0, 30) : '', theme: ['midnight', 'gold', 'forest', 'ocean'].includes(d.prefs?.theme) ? d.prefs.theme : 'midnight' };
  const num = n => typeof n === 'number' && isFinite(n) && n >= 0;
  const day = s => typeof s === 'string' && validDate(s);
  const ok = (k, f) => Array.isArray(d[k]) && d[k].every(x => x && typeof x.id === 'string' && /^[\w-]+$/.test(x.id) && f(x));
  const sal = d.salary, ac = d.acct;
  if (sal && !(num(sal.amt) && sal.day >= 1 && sal.day <= 31 && /^\d{4}-\d\d$/.test(sal.last))) bad();
  if (ac && !(Number.isFinite(ac.base) && day(ac.at))) bad();
  const val = x => x.value == null || (num(x.value) && num(x.base));
  if (!(ok('tx', t => num(t.amt) && day(t.date)) && ok('income', t => num(t.amt) && day(t.date)) &&
    ok('rec', r => num(r.amt) && r.day >= 1 && r.day <= 31 && /^\d{4}-\d\d$/.test(r.last)) &&
    ok('fds', f => num(f.amt) && num(f.rate) && day(f.start) && day(f.end)) &&
    ok('sips', s => day(s.start) && (!s.end || day(s.end)) && val(s) && Array.isArray(s.steps) && s.steps.length && s.steps.every(p => num(p.amt) && day(p.from))) &&
    ok('others', o => val(o) && Array.isArray(o.adds) && o.adds.every(a => num(a.amt) && day(a.date))) &&
    ok('pots', p => typeof p.name === 'string' && (p.budget == null || num(p.budget))))) bad();
  return { ...emptyState(), ...d };
}

// Every month from the first entry up to this one, newest first.
export function activeMonths(st, today) {
  const first = [...st.tx, ...st.income].map(t => t.date).filter(d => d <= today).sort()[0], out = [];
  for (let m = today.slice(0, 7); first && m >= first.slice(0, 7); m = shiftMonth(m, -1)) out.push(m);
  return out;
}

// One tile per month for the Months view.
export function monthTiles(st, today) {
  return activeMonths(st, today).map(ym => {
    const s = monthSummary(st, ym, today);
    return { ym, spent: s.total, count: s.count, got: sum(st.income.filter(t => t.date.startsWith(ym))), top: s.cats[0] || null, trips: s.special };
  });
}

// Rows for the Google Sheet tabs. The app works the numbers out so the Sheet always matches it.
// names: { cat: key => label, kind: key => label }
export function sheetTabs(st, today, names) {
  const newest = (a, b) => b.date.localeCompare(a.date), pot = id => st.pots.find(p => p.id === id);
  const r2 = n => Math.round(n * 100) / 100;
  const expenses = [...st.tx].sort(newest).map(t => [t.date, t.amt, names.cat(t.cat), t.note || '', pot(t.pot)?.name || '', t.rid && st.rec.some(r => r.id === t.rid) ? 'Yes' : '']);
  const income = [...st.income].sort(newest).map(t => [t.date, t.amt, t.note || '', t.sal ? 'Salary' : 'Other']);
  const status = x => x.closed ? 'Withdrawn' : 'Open', inv = [];
  for (const f of st.fds) { const v = fdValue(f, f.closed && f.closed < today ? f.closed : today); inv.push(['FD', f.name, f.amt, r2(v), r2(v - f.amt), `${f.rate}% until ${f.end}, ${Math.round(fdMaturity(f))} at end`, f.start, f.closed ? 'Withdrawn' : f.end <= today ? 'Matured' : 'Open']); }
  for (const s of st.sips) { const i = sipInvested(s, today), v = currentValue(s, i); inv.push(['SIP', s.name, i, r2(v), r2(v - i), `${sipAmount(s)} a month`, s.start, s.closed ? 'Withdrawn' : s.end && s.end <= today ? 'Stopped' : 'Open']); }
  for (const o of st.others) { const i = otherInvested(o), v = currentValue(o, i), first = o.adds.map(a => a.date).sort()[0] || ''; inv.push(['Other', o.name, i, r2(v), r2(v - i), `${o.adds.length} additions`, first, status(o)]); }
  const trips = st.pots.map(p => {
    const tx = st.tx.filter(t => t.pot === p.id), spent = sum(tx), d = tx.map(t => t.date).sort();
    return [p.name, names.kind(p.kind), p.budget ?? '', spent, p.budget == null ? '' : r2(p.budget - spent), tx.length, d[0] || '', d[d.length - 1] || ''];
  });
  const monthly = activeMonths(st, today).map(m => {
    const s = monthSummary(st, m, today), got = sum(st.income.filter(t => t.date.startsWith(m)));
    return [m, s.total, s.everyday, s.special, got, investedIn(st, m, today), r2(got - s.total), s.count];
  });
  return [
    { name: 'Expenses', head: ['Date', 'Amount', 'Category', 'Note', 'Trip', 'Repeats monthly'], types: ['date', 'money', 'text', 'text', 'text', 'text'], rows: expenses },
    { name: 'Money in', head: ['Date', 'Amount', 'Note', 'Type'], types: ['date', 'money', 'text', 'text'], rows: income },
    { name: 'Investments', head: ['Type', 'Name', 'Invested', 'Value now', 'Gain', 'Details', 'Started', 'Status'], types: ['text', 'text', 'money', 'money', 'money', 'text', 'date', 'text'], rows: inv },
    { name: 'Trips', head: ['Name', 'Kind', 'Budget', 'Spent', 'Left', 'Expenses', 'First', 'Last'], types: ['text', 'text', 'money', 'money', 'money', 'int', 'date', 'date'], rows: trips },
    { name: 'Monthly summary', head: ['Month', 'Spent', 'Everyday', 'Trips', 'Money in', 'Invested', 'Money in − spent', 'Expenses'], types: ['month', 'money', 'money', 'money', 'money', 'money', 'money', 'int'], rows: monthly }
  ];
}
