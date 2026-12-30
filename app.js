/* MY LIFE: رابط کاربری */
'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fa = v => String(v).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const DAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه'];
const SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
const ST = { none: ['ثبت‌نشده', '–'], done: ['انجام شد', '✓'], partial: ['نیمه‌کاره', '◐'], missed: ['انجام نشد', '✕'] };
const PR = { urgent: 'فوری', high: 'بالا', medium: 'متوسط', low: 'پایین' };
const today = () => L.localISO();
const clock = () => new Date().toTimeString().slice(0, 5);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const dLabel = s => { const j = L.jal(s); return fa(j.d) + ' ' + MONTHS[j.m - 1]; };
const dFull = s => DAYS[L.dow(s)] + ' ' + dLabel(s) + ' ' + fa(L.jal(s).y);
const hm = m => fa(Math.floor(m / 60) + ':' + String(Math.round(m % 60)).padStart(2, '0'));
const pctText = v => v == null ? '—' : fa(v) + '٪';
const by = (list, id) => list.find(x => x.id === id);
const areaName = id => (by(db.areas, id) || {}).name || 'بدون حوزه';

let db, view = 'home', sheet = null, restored = false;
const ui = { hist: 7, histFrom: null, histTo: null, showArchived: false, taskFilter: 'today', area: '', range: 'week', off: 0, rFrom: null, rTo: null, rArea: '', rType: '', rStatus: '', month: null, day: null, closed: new Set(), showFilters: false };

/* ---------- ذخیره‌سازی (IndexedDB) ---------- */
let idb;
const openDB = () => new Promise((ok, no) => {
  const q = indexedDB.open('mylife', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('kv');
  q.onsuccess = () => ok(q.result);
  q.onerror = () => no(q.error);
});
const kv = (mode, fn) => new Promise((ok, no) => {
  const tx = idb.transaction('kv', mode);
  const q = fn(tx.objectStore('kv'));
  tx.oncomplete = () => ok(q.result);
  tx.onerror = tx.onabort = () => no(tx.error);
});
let saveQueue = Promise.resolve();
const save = () => {
  const snapshot = structuredClone(db);
  saveQueue = saveQueue.catch(() => {}).then(() => kv('readwrite', s => s.put(snapshot, 'state')))
    .catch(() => { toast('ذخیره‌سازی ناموفق بود؛ فضای دستگاه و دسترسی برنامه را بررسی کن و پشتیبان بگیر.'); });
  return saveQueue;
};
const commit = () => { save().catch(() => {}); render(); };

function toast(msg, undoTaskId) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  if (undoTaskId) {
    const b = document.createElement('button');
    b.textContent = 'برگرداندن'; b.dataset.act = 'undoTask'; b.dataset.id = undoTaskId;
    t.append(' ', b);
  }
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, undoTaskId ? 6000 : 3500);
}
function applyTheme() {
  const t = db.settings.theme;
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
}

/* ---------- اجزای مشترک ---------- */
const opts = (pairs, sel) => pairs.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(sel == null ? '' : sel) ? ' selected' : ''}>${esc(t)}</option>`).join('');
const field = (label, html) => `<label class="field"><span>${label}</span>${html}</label>`;
const chips = (act, pairs, sel) => `<div class="chips">${pairs.map(([v, t]) => `<button type="button" class="chip${String(v) === String(sel) ? ' on' : ''}" data-act="${act}" data-v="${esc(v)}">${esc(t)}</button>`).join('')}</div>`;
const areaOpts = (sel, blank = 'بدون حوزه') => opts([['', blank], ...db.areas.filter(a => !a.archived || a.id === sel).map(a => [a.id, a.name])], sel);
const bar = p => `<div class="bar"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`;
/* انتخاب تاریخ شمسی با سه فهرست */
function jdate(name, value, optional) {
  const t = L.jal(today()), j = value ? L.jal(value) : null;
  const years = [];
  for (let y = t.y - 5; y <= t.y + 10; y++) years.push(y);
  if (j && !years.includes(j.y)) years.push(j.y);
  const blank = optional ? [['', '—']] : [];
  return `<div class="jdate">
<select name="${name}_d" aria-label="روز">${opts([...blank, ...Array.from({ length: 31 }, (_, i) => [i + 1, fa(i + 1)])], j && j.d)}</select>
<select name="${name}_m" aria-label="ماه">${opts([...blank, ...MONTHS.map((m, i) => [i + 1, m])], j && j.m)}</select>
<select name="${name}_y" aria-label="سال">${opts([...blank, ...years.map(y => [y, fa(y)])], j && j.y)}</select></div>`;
}
function readDate(f, name) {
  const y = +f[name + '_y'].value, m = +f[name + '_m'].value, d = +f[name + '_d'].value;
  return y && m && d ? L.fromJal(y, m, d) : null;
}
const statusBtn = (a, date, small) => {
  const s = L.getLog(db, a.id, date).status || 'none';
  return `<button class="st st-${s}${small ? ' small' : ''}" data-act="${small ? 'log' : 'quick'}" data-id="${a.id}" data-date="${date}" aria-label="${esc(a.name)}، ${dLabel(date)}: ${ST[s][0]}">${ST[s][1]}</button>`;
};
const describe = s => s.type === 'daily' ? 'هر روز' : s.type === 'days' ? s.days.map(d => DAYS[d]).join('، ') : fa(s.n) + ' بار در هفته';
const planText = a => {
  const now = L.sched(a, today()), last = a.schedules[a.schedules.length - 1];
  return describe(now) + (last !== now && last.from > today() ? ` (از ${dLabel(last.from)}: ${describe(last)})` : '');
};
/* ورودی عددی که رقم فارسی را هم قبول می‌کند */
const numInput = (name, value, decimal) => `<input name="${name}" type="text" inputmode="${decimal ? 'decimal' : 'numeric'}" autocomplete="off" value="${value == null ? '' : fa(value)}">`;
function readNum(el, lo, hi) {
  const v = L.toNumber(el.value);
  if (v === null) return null;
  if (!(v >= lo && v <= hi)) { toast(`عددی بین ${fa(lo)} و ${fa(hi)} بنویس.`); return undefined; }
  return v;
}
function actSub(a, date) {
  const log = L.getLog(db, a.id, date);
  let t = ST[log.status || 'none'][0];
  if (L.sched(a, date).type === 'weekly') { const w = L.weekProgress(db, a, date); t += ` · این هفته ${fa(w.items.filter(x => x.status === 'done').length)} از ${fa(w.quota)}`; }
  if (log.minutes) t += ' · ' + hm(log.minutes);
  return t;
}
const actRow = (a, date, timer) => `<div class="card row">${statusBtn(a, date)}
<button class="grow plain" data-act="log" data-id="${a.id}" data-date="${date}"><b>${esc(a.name)}</b><small>${actSub(a, date)}</small></button>
${timer && !db.timer ? `<button class="icon quiet" data-act="timer" data-id="${a.id}" aria-label="شروع تایمر ${esc(a.name)}">▶</button>` : ''}</div>`;
function taskRow(t) {
  const over = L.isOverdue(t, today(), clock());
  const rel = t.date === today() ? 'امروز' : t.date === L.add(today(), -1) ? 'دیروز' : dLabel(t.date);
  const g = by(db.goals, t.goalId);
  return `<div class="card row"><input type="checkbox" data-change="task" data-id="${t.id}"${t.doneAt ? ' checked' : ''} aria-label="انجام شد: ${esc(t.title)}">
<button class="grow plain" data-act="editTask" data-id="${t.id}"><b${t.doneAt ? ' class="struck"' : ''}>${esc(t.title)}</b><small${over ? ' class="red"' : ''}>${over ? 'عقب‌افتاده · ' : ''}${rel} ${fa(t.time)} · ${esc(g ? 'هدف: ' + g.name : areaName(t.areaId))}</small></button>
<span class="pri p-${t.priority}">${PR[t.priority]}</span></div>`;
}
const prRank = { urgent: 0, high: 1, medium: 2, low: 3 };
const sortTasks = l => l.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || prRank[a.priority] - prRank[b.priority]);
const emptyMsg = t => `<p class="muted center">${t}</p>`;

/* ---------- صفحه‌ها ---------- */
const views = {};
const PRESETS = ['مطالعه', 'ورزش', 'پیاده‌روی', 'یادگیری زبان'];
function welcome(d) {
  const step = (n, act, title, sub) => `<button class="card row plain step" data-act="${act}"><i>${fa(n)}</i><span class="grow"><b>${title}</b><small>${sub}</small></span><span aria-hidden="true">‹</span></button>`;
  return `<header><div class="grow"><small>${dFull(d)}</small><h1>خوش آمدی</h1></div><button class="round" data-act="go" data-v="settings" aria-label="تنظیمات">⚙</button></header>
<p>MY LIFE کمکت می‌کند عادت‌ها، کارها و هدف‌هایت را یک‌جا دنبال کنی. از یکی از این‌ها شروع کن:</p>
<div class="card"><h2>شروع سریع با یک لمس</h2><div class="chips">${PRESETS.map(n => `<button class="chip" data-act="preset" data-v="${n}">+ ${n}</button>`).join('')}</div><small>هر کدام به‌صورت «هر روز» اضافه می‌شود و بعداً قابل تغییر است.</small></div>
${step(1, 'addAct', 'اولین فعالیت تکراری', 'کاری که می‌خواهی عادت شود')}
${step(2, 'addTask', 'اولین وظیفه', 'کاری با مهلت مشخص')}
${step(3, 'addGoal', 'اولین هدف', 'مقصدی که به قدم‌های کوچک تقسیم می‌شود')}
<button class="link wide" data-act="go" data-v="settings">پشتیبان داری؟ بازیابی از فایل</button>`;
}
views.home = () => {
  const d = today(), acts = db.activities.filter(a => L.isScheduled(a, d));
  if (!db.activities.length && !db.tasks.length && !db.goals.length) return welcome(d);
  const closed_ = acts.filter(a => L.getLog(db, a.id, d).status);
  const met = acts.filter(a => { if (L.getLog(db, a.id, d).status || L.sched(a, d).type !== 'weekly') return false; const w = L.weekProgress(db, a, d); return w.items.filter(x => x.status === 'done').length >= w.quota; });
  const open_ = acts.filter(a => !closed_.includes(a) && !met.includes(a)), total = acts.length - met.length;
  const logged = acts.filter(a => L.getLog(db, a.id, d).status).length;
  const mins = db.activities.reduce((n, a) => n + (L.getLog(db, a.id, d).minutes || 0), 0);
  const week = L.stats(db, L.add(d, -6), d, d);
  const tasks = sortTasks(db.tasks.filter(t => !t.doneAt && (t.date <= d || t.priority === 'urgent')));
  const goals = db.goals.filter(g => !g.parentId && !g.archived && L.percent(db, g) < 100).slice(0, 3);
  const hot = tasks.filter(t => t.priority === 'urgent' || L.isOverdue(t, d, clock()));
  const rest = tasks.filter(t => !hot.includes(t));
  return `<header><div class="grow"><small>${dFull(d)}</small><h1>امروز</h1></div>
<button class="round" data-act="go" data-v="settings" aria-label="تنظیمات">⚙</button></header>
<div class="card"><div class="summary"><span><b>${fa(logged)} از ${fa(total)}</b> ثبت‌شده</span><span><b>${hm(mins)}</b> زمان</span><span><b>${pctText(week.completion)}</b> تکمیل ۷ روز</span></div>${total ? bar(logged * 100 / total) : ''}</div>
${hot.length ? '<h2>فوری و عقب‌افتاده</h2>' + hot.map(taskRow).join('') : ''}
<h2>فعالیت‌های امروز</h2>${open_.map(a => actRow(a, d, true)).join('') || emptyMsg(acts.length ? 'همهٔ فعالیت‌های امروز ثبت شدند.' : 'برای امروز فعالیتی در برنامه نیست.')}
${met.length ? '<h2 class="muted">هدف این هفته کامل شد</h2>' + met.map(a => actRow(a, d, true)).join('') : ''}
${closed_.length ? '<h2 class="muted">ثبت‌شده‌ها</h2>' + closed_.map(a => actRow(a, d, true)).join('') : ''}
<div class="between"><h2>وظایف امروز</h2><button class="link" data-act="go" data-v="tasks">همهٔ وظایف ‹</button></div>
${rest.map(taskRow).join('') || emptyMsg(hot.length ? 'وظیفهٔ دیگری برای امروز نداری.' : 'وظیفهٔ بازی برای امروز نداری.')}
${goals.length ? '<h2>اهداف در حال پیشرفت</h2>' + goals.map(g => `<button class="card plain block" data-act="go" data-v="goals"><span class="between"><span>${esc(g.name)}</span><b>${fa(L.percent(db, g))}٪</b></span>${bar(L.percent(db, g))}</button>`).join('') : ''}`;
};

views.tasks = () => {
  const d = today(), now = clock(), f = ui.taskFilter;
  const list = sortTasks(db.tasks.filter(t => f === 'done' ? t.doneAt : !t.doneAt && (
    f === 'overdue' ? L.isOverdue(t, d, now) : f === 'today' ? t.date === d && !L.isOverdue(t, d, now) : t.date > d)));
  return `<header><button class="link" data-act="go" data-v="home">› داشبورد</button><span class="grow"></span></header>
<h1>همهٔ وظایف</h1>${chips('taskFilter', [['today', 'امروز'], ['overdue', 'عقب‌افتاده'], ['future', 'آینده'], ['done', 'انجام‌شده']], f)}
${(f === 'done' ? list.reverse() : list).map(taskRow).join('') || emptyMsg('موردی در این دسته نیست.')}`;
};

views.acts = () => {
  const d = today();
  const from = ui.hist === 'custom' ? ui.histFrom : L.add(d, 1 - ui.hist);
  const to = ui.hist === 'custom' ? ui.histTo : d;
  const dates = [];
  for (let x = from; x <= to && dates.length < 92; x = L.add(x, 1)) dates.push(x);
  const list = db.activities.filter(a => ui.showArchived ? a.archivedOn : !a.archivedOn);
  return `<header><h1 class="grow">فعالیت‌ها</h1></header>
${chips('hist', [[7, '۷ روز'], [14, '۱۴ روز'], [30, '۳۰ روز'], ['custom', 'دلخواه']], ui.hist)}
${ui.hist === 'custom' ? `<form data-form="histRange" class="card">${field('از', jdate('from', from))}${field('تا', jdate('to', to))}<button class="btn">نمایش (حداکثر ۹۲ روز)</button></form>` : ''}
${list.map(a => `<div class="card acard"><div class="between"><div><b>${esc(a.name)}</b><small>${esc(planText(a))} · ${esc(areaName(a.areaId))}${L.isPaused(a, d) ? ' · متوقف' : ''}</small></div>
<button class="icon" data-act="editAct" data-id="${a.id}" aria-label="ویرایش ${esc(a.name)}">⋯</button></div>
<div class="hist">${dates.map(x => `<div class="cell${x === d ? ' now' : ''}"><small>${SHORT[L.dow(x)]}</small>${L.isScheduled(a, x) || L.getLog(db, a.id, x).status
    ? (L.sched(a, x).type === 'weekly' && !L.getLog(db, a.id, x).status ? `<button class="st small st-free" data-act="log" data-id="${a.id}" data-date="${x}" aria-label="${dLabel(x)}: روز آزاد"></button>` : statusBtn(a, x, true))
    : '<span class="st small st-off" title="خارج از برنامه"></span>'}<small>${fa(L.jal(x).d)}</small></div>`).join('')}</div></div>`).join('')
    || emptyMsg(ui.showArchived ? 'فعالیت بایگانی‌شده‌ای نیست.' : 'اولین فعالیت تکراری‌ات را اضافه کن.')}
${list.length ? '<p class="muted">✓ انجام شد · ✕ انجام نشد · ◐ نیمه‌کاره · – ثبت‌نشده · خط‌چین: خارج از برنامه · خالی: روز آزاد</p>' : ''}
<button class="link" data-act="archived">${ui.showArchived ? 'نمایش فعالیت‌های فعال' : 'نمایش بایگانی'}</button>`;
};

function due(g, p) {
  if (!g.target) return '';
  const n = L.diff(today(), g.target);
  const text = p >= 100 ? 'کامل شد' : n > 0 ? fa(n) + ' روز مانده' : n === 0 ? 'مهلت امروز است' : fa(-n) + ' روز از مهلت گذشته';
  return `<small${n < 0 && p < 100 ? ' class="red"' : ''}>${dLabel(g.target)} ${fa(L.jal(g.target).y)} · ${text}</small>`;
}
views.goals = () => {
  /* با فیلتر حوزه، زیرهدفی که حوزه‌اش با هدف بالادست فرق دارد هم دیده می‌شود */
  const roots = db.goals.filter(g => {
    const p = by(db.goals, g.parentId);
    return !g.archived && (ui.area ? g.areaId === ui.area && (!p || p.areaId !== ui.area) : !p);
  });
  const node = (g, level) => {
    const kids = L.children(db, g.id), closed = ui.closed.has(g.id), p = L.percent(db, g);
    return `<div class="goal" style="padding-inline-start:${Math.min(level, 5) * 16}px">
<button class="icon bare" data-act="toggleGoal" data-id="${g.id}" aria-label="${closed ? 'باز کردن' : 'بستن'}"${kids.length ? '' : ' disabled'}>${kids.length ? (closed ? '◂' : '▾') : '•'}</button>
<button class="grow plain" data-act="editGoal" data-id="${g.id}"><span class="between"><span>${esc(g.name)}${g.weight && g.weight !== 1 ? ` <small class="inline">(وزن ${fa(g.weight)})</small>` : ''}</span><b>${fa(p)}٪</b></span>${bar(p)}${due(g, p)}</button></div>`
      + (closed ? '' : kids.map(k => node(k, level + 1)).join(''));
  };
  const area = by(db.areas, ui.area);
  let inside = '';
  if (area) {
    const d = today();
    const own = db.activities.filter(a => a.areaId === area.id && !a.archivedOn);
    const open = sortTasks(db.tasks.filter(t => t.areaId === area.id && !t.doneAt));
    inside = `<h2>فعالیت‌های این حوزه</h2>${own.map(a => `<button class="card plain block" data-act="editAct" data-id="${a.id}"><b>${esc(a.name)}</b><small>${esc(planText(a))}${L.isPaused(a, d) ? ' · متوقف' : ''}</small></button>`).join('') || emptyMsg('فعالیتی ندارد.')}
<h2>وظایف باز این حوزه</h2>${open.map(taskRow).join('') || emptyMsg('وظیفهٔ بازی ندارد.')}`;
  }
  return `<header><h1 class="grow">اهداف و حوزه‌ها</h1></header>
${chips('area', [['', 'همه'], ...db.areas.filter(a => !a.archived).map(a => [a.id, a.name])], ui.area)}
<div class="between"><button class="link" data-act="areas">مدیریت حوزه‌ها</button>${area ? `<button class="link" data-act="areaReport">عملکرد این حوزه ‹</button>` : ''}</div>
${area && area.notes ? `<div class="card pre">${esc(area.notes)}</div>` : ''}
<div class="card">${roots.map(g => node(g, 0)).join('') || emptyMsg('هنوز هدفی ثبت نشده است.')}</div>
<p class="muted">برای ویرایش، ثبت پیشرفت دستی یا افزودن زیرهدف، روی نام هدف بزن. وزن‌ها برابرند مگر خودت تغییر دهی.</p>${inside}`;
};

function range(off = ui.off) {
  const d = today();
  if (ui.range === 'day') return [L.add(d, off), L.add(d, off)];
  if (ui.range === 'week') { const s = L.add(L.weekStart(d), 7 * off); return [s, L.add(s, 6)]; }
  if (ui.range === 'month') {
    let m = L.monthStart(d);
    for (let k = 0; k < -off; k++) m = L.prevMonth(m);
    return [m, L.add(L.nextMonth(m), -1)];
  }
  if (ui.range === 'year') { const y = L.jal(d).y + off; return [L.fromJal(y, 1, 1), L.fromJal(y, 12, 30)]; }
  return [ui.rFrom || L.add(d, -29), ui.rTo || d];
}
const STAT_NAMES = { done: 'انجام‌شده', partial: 'نیمه‌کاره', missed: 'انجام‌نشده', unrecorded: 'ثبت‌نشده' };
const rate = items => ({ n: items.length, v: items.length ? Math.round(items.filter(x => x.status === 'done').length * 100 / items.length) : null });
/* نوار سهم چهار وضعیت */
const stack = c => { const total = c.done + c.partial + c.missed + c.unrecorded; return `<span class="stack" aria-hidden="true">${Object.keys(STAT_NAMES).map(k => c[k] ? `<i class="s-${k}" style="width:${c[k] * 100 / total}%"></i>` : '').join('')}</span>`; };
const countText = c => Object.keys(STAT_NAMES).filter(k => c[k]).map(k => `${fa(c[k])} ${STAT_NAMES[k]}`).join(' · ');
const change = (now, before, unit) => now == null || before == null ? '' : now === before ? 'بدون تغییر' : `${now > before ? '▲' : '▼'} ${unit(Math.abs(now - before))}`;

function trend(to, d, filter) {
  const monthly = ui.range === 'month' || ui.range === 'year';
  const end = to < d ? to : d, bars = [];
  if (monthly) {
    let m = L.monthStart(end);
    for (let k = 0; k < 6; k++) { bars.unshift({ from: m, to: L.add(L.nextMonth(m), -1), label: MONTHS[L.jal(m).m - 1] }); m = L.prevMonth(m); }
  } else {
    for (let k = 7; k >= 0; k--) { const ws = L.add(L.weekStart(end), -7 * k); bars.push({ from: ws, to: L.add(ws, 6), label: fa(L.jal(ws).m) + '/' + fa(L.jal(ws).d) }); }
  }
  return `<div class="card"><h2>روند نرخ تکمیل، ${monthly ? '۶ ماه' : '۸ هفته'}</h2><div class="trend" style="grid-template-columns:repeat(${bars.length},minmax(0,1fr))">${bars.map(b => {
    const v = L.stats(db, b.from, b.to, d, filter).completion;
    return `<div aria-label="${b.label}: ${pctText(v)}"><small>${v == null ? '—' : fa(v)}</small><span><i style="height:${v || 0}%"></i></span><small>${b.label}</small></div>`;
  }).join('')}</div></div>`;
}

/* کارهای انجام‌شده از کل، برای دوره و برای هر روز */
function workCard(from, to, d, filter) {
  const last = to < d ? to : d, days = [];
  const sum = { actsDone: 0, acts: 0, tasksDone: 0, tasks: 0 };
  for (let x = last; x >= from; x = L.add(x, -1)) {
    const w = L.dayWork(db, x, d, filter);
    sum.actsDone += w.actsDone; sum.acts += w.activities.length; sum.tasksDone += w.tasksDone; sum.tasks += w.tasks.length;
    if (days.length < 31) days.push({ x, w });
  }
  const done = sum.actsDone + sum.tasksDone, total = sum.acts + sum.tasks;
  const head = `<div class="card work"><h2>${from === to ? 'کارهای این روز' : 'کارهای انجام‌شده'}</h2><b class="huge">${total ? fa(done) + ' از ' + fa(total) : '—'}</b>${total ? bar(done * 100 / total) : ''}
<div class="summary"><span>فعالیت: <b>${fa(sum.actsDone)} از ${fa(sum.acts)}</b></span><span>وظیفه: <b>${fa(sum.tasksDone)} از ${fa(sum.tasks)}</b></span></div>
<small>${total ? fa(total - done) + ' مورد انجام‌نشده، نیمه‌کاره یا ثبت‌نشده' : 'کاری برای این دوره نبوده است.'}</small></div>`;
  if (ui.range === 'year' || !days.length) return head;
  if (from === to) {
    const w = days[0].w;
    return head + w.activities.map(a => actRow(a, from, false)).join('') + w.tasks.map(taskRow).join('');
  }
  return head + `<div class="card"><h2>روز به روز</h2>${days.filter(r => r.w.total).map(r => `<button class="plain block perday" data-act="goDay" data-v="${r.x}"><span class="between"><span>${DAYS[L.dow(r.x)]} ${dLabel(r.x)}</span><b>${fa(r.w.done)} از ${fa(r.w.total)}</b></span>${bar(r.w.done * 100 / r.w.total)}</button>`).join('') || emptyMsg('کاری نبوده است.')}
<small>روی هر روز بزن تا در تقویم ببینی.${days.length === 31 && L.diff(from, last) > 30 ? ' ۳۱ روز آخر نشان داده شده است.' : ''} فعالیت «چند بار در هفته» روزی شمرده می‌شود که ثبتش کرده‌ای (امروز تا وقتی هدف هفته کامل نشده).</small></div>`;
}

function heatmap(endDate) {
  const start = L.add(endDate, -83), cells = [];
  for (let d = start; d <= endDate; d = L.add(d, 1)) {
    const s = L.stats(db, d, d, endDate);
    const v = s.completion;
    const level = v == null ? 0 : v === 0 ? 1 : v < 35 ? 2 : v < 70 ? 3 : 4;
    cells.push(`<span class="heat-cell h${level}" title="${dFull(d)} · ${v == null ? 'بدون داده' : fa(v) + '٪ تکمیل'}"></span>`);
  }
  return `<div class="card"><h2>نقشهٔ حرارتی ۱۲ هفتهٔ اخیر</h2><div class="heatmap" role="img" aria-label="نقشهٔ حرارتی عملکرد روزانه">${cells.join('')}</div><div class="heat-legend"><small>بدون داده</small><span class="heat-cell h1"></span><span class="heat-cell h2"></span><span class="heat-cell h3"></span><span class="heat-cell h4"></span><small>عملکرد بیشتر</small></div></div>`;
}
function weeklyReview(endDate) {
  const from = L.add(endDate, -6), s = L.stats(db, from, endDate, endDate);
  const completedTasks = db.tasks.filter(t => t.date >= from && t.date <= endDate && t.doneAt).length;
  const totalTasks = db.tasks.filter(t => t.date >= from && t.date <= endDate).length;
  const focus = s.byActivity.slice(0, 3);
  const open = s.unrecorded;
  return `<div class="card"><h2>مرور هفتگی</h2><p class="muted">${dLabel(from)} تا ${dLabel(endDate)}</p>
  <div class="summary"><span><b>${pctText(s.completion)}</b> نرخ تکمیل</span><span><b>${hm(s.minutes)}</b> زمان ثبت‌شده</span><span><b>${fa(completedTasks)} از ${fa(totalTasks)}</b> وظیفه</span></div>
  ${s.due ? bar(s.completion || 0) : ''}
  <h3>تمرکز زمانی</h3>${focus.length ? focus.map(x => `<div class="between"><span>${esc(x.name)}</span><b>${hm(x.minutes)}</b></div>`).join('') : '<small>هنوز زمان فعالیتی ثبت نشده است.</small>'}
  <p>${open ? ` ${fa(open)} مورد ثبت‌نشده برای بررسی داری.` : 'مورد ثبت‌نشده‌ای در این بازه وجود ندارد.'}</p>
  <small class="muted">این مرور بر اساس داده‌های ثبت‌شده است و توصیهٔ خودکار یا قضاوت دربارهٔ کیفیت زندگی نیست.</small></div>`;
}
views.reports = () => {
  const d = today(), [from, to] = range(), filter = { areaId: ui.rArea, type: ui.rType };
  const s = L.stats(db, from, to, d, filter);
  /* مقایسه با همان تعداد روزِ دورهٔ قبل، تا دورهٔ نیمه‌تمام ناعادلانه مقایسه نشود */
  let prev = null;
  if (ui.range !== 'custom' && from <= d) {
    const [pf, pt] = range(ui.off - 1);
    const same = L.add(pf, L.diff(from, to < d ? to : d));
    prev = L.stats(db, pf, to < d || same > pt ? pt : same, d, filter);
  }
  const acts = db.activities.map(a => {
    const items = s.items.filter(x => x.id === a.id), c = { done: 0, partial: 0, missed: 0, unrecorded: 0 };
    items.forEach(x => c[x.status]++);
    const mins = (s.byActivity.find(x => x.id === a.id) || {}).minutes || 0;
    return { a, c, r: rate(items), total: items.length, mins };
  }).filter(x => x.total || x.mins).sort((x, y) => (x.r.v == null ? 101 : x.r.v) - (y.r.v == null ? 101 : y.r.v) || y.c.unrecorded - x.c.unrecorded);
  const week = DAYS.map((name, i) => ({ name, ...rate(s.items.filter(x => !x.weekly && L.dow(x.date) === i)) }));
  /* نتیجه‌ها فقط وقتی داده کافی است گفته می‌شوند */
  const tips = [], ranked = acts.filter(x => x.r.n >= 3);
  if (ranked.length > 1 && ranked[0].r.v < ranked[ranked.length - 1].r.v) {
    const best = ranked[ranked.length - 1], worst = ranked[0];
    tips.push(`قوی‌ترین: <b>${esc(best.a.name)}</b> (${fa(best.r.v)}٪)`, `نیازمند توجه: <b>${esc(worst.a.name)}</b> (${fa(worst.r.v)}٪)`);
  }
  const days = week.filter(x => x.n >= 2).sort((a, b) => a.v - b.v);
  if (L.diff(from, to) >= 13 && days.length > 2 && days[0].v < days[days.length - 1].v) tips.push(`ضعیف‌ترین روز هفته: <b>${days[0].name}</b> (${fa(days[0].v)}٪)`);
  if (s.unrecorded) tips.push(`<button class="link" data-act="showStatus" data-v="unrecorded">${fa(s.unrecorded)} مورد ثبت‌نشده را ببین ‹</button>`);
  const active = [ui.rArea, ui.rType, ui.rStatus].filter(Boolean).length;
  const delta = prev ? change(s.completion, prev.completion, n => fa(n) + ' واحد') : '';
  const timeDelta = prev && (prev.due || prev.minutes) ? change(s.minutes, prev.minutes, hm) : '';
  const perArea = {};
  s.byActivity.forEach(x => { const k = areaName(x.areaId); perArea[k] = (perArea[k] || 0) + x.minutes; });
  const tasks = db.tasks.filter(t => t.date >= from && t.date <= to && (!ui.rArea || t.areaId === ui.rArea));
  const onTime = tasks.filter(t => t.doneAt && t.doneAt <= t.date).length, late = tasks.filter(t => t.doneAt && t.doneAt > t.date).length;
  const overdue = tasks.filter(t => L.isOverdue(t, d, clock())).length;
  const found = ui.rStatus ? s.items.filter(x => x.status === ui.rStatus).sort((a, b) => b.date.localeCompare(a.date)) : [];
  const period = ui.range === 'day' ? dFull(from) : ui.range === 'month' ? MONTHS[L.jal(from).m - 1] + ' ' + fa(L.jal(from).y) : ui.range === 'year' ? 'سال ' + fa(L.jal(from).y) : `${dLabel(from)} تا ${dLabel(to)} ${fa(L.jal(to).y)}`;
  return `<h1>گزارش‌ها</h1>${chips('range', [['day', 'روز'], ['week', 'هفته'], ['month', 'ماه'], ['year', 'سال'], ['custom', 'دلخواه']], ui.range)}
<div class="between">${ui.range === 'custom' ? '' : '<button class="icon" data-act="shift" data-v="-1" aria-label="دورهٔ قبل">›</button>'}<b class="grow center">${period}</b>${ui.range === 'custom' ? '' : `<button class="icon" data-act="shift" data-v="1" aria-label="دورهٔ بعد"${ui.off >= 0 ? ' disabled' : ''}>‹</button>`}</div>
${ui.range === 'custom' ? `<form data-form="repRange" class="card">${field('از', jdate('from', from))}${field('تا', jdate('to', to))}<button class="btn">نمایش</button></form>` : ''}
<button class="btn wide" data-act="filters" aria-expanded="${ui.showFilters}">فیلتر${active ? ` (${fa(active)} فعال)` : ''} ${ui.showFilters ? '▴' : '▾'}</button>
<div class="grid3"${ui.showFilters ? '' : ' hidden'}>${field('حوزه', `<select data-change="rArea">${areaOpts(ui.rArea, 'همه')}</select>`)}
${field('نوع برنامه', `<select data-change="rType">${opts([['', 'همه'], ['daily', 'هر روز'], ['days', 'روزهای مشخص'], ['weekly', 'چندبار در هفته']], ui.rType)}</select>`)}
${field('وضعیت', `<select data-change="rStatus">${opts([['', 'همه'], ...Object.entries(STAT_NAMES)], ui.rStatus)}</select>`)}</div>
${ui.rStatus ? `<div class="card" id="found"><div class="between"><h2>${STAT_NAMES[ui.rStatus]}: ${fa(found.length)} مورد</h2><button class="link" data-act="showStatus" data-v="">بستن</button></div>${found.slice(0, 30).map(x => {
    const name = esc(by(db.activities, x.id).name);
    return x.weekly ? `<div class="between"><span>${name}</span><small>کمبود هفتهٔ منتهی به ${dLabel(x.date)}</small></div>` : `<button class="plain block between" data-act="log" data-id="${x.id}" data-date="${x.date}"><span>${name}</span><small>${dFull(x.date)} ‹</small></button>`;
  }).join('') || emptyMsg('موردی نیست.')}${found.length > 30 ? '<small>۳۰ مورد آخر نشان داده شده است.</small>' : ''}</div>` : ''}
${workCard(from, to, d, filter)}
<div class="card"><div class="between"><div><b class="huge">${pctText(s.completion)}</b><small>نرخ تکمیل فعالیت‌ها · ${fa(s.done)} از ${fa(s.due)}</small></div>${delta ? `<small class="delta">${delta}<br>از دورهٔ قبل</small>` : ''}</div>
${s.due ? stack(s) + `<small>${countText(s)}</small>` : ''}
<div class="summary"><span><b>${pctText(s.partialRate)}</b> نیمه‌کاره</span><span><b>${pctText(s.coverage)}</b> پوشش ثبت</span><span><b>${hm(s.minutes)}</b> زمان</span></div>
${timeDelta ? `<small>زمان نسبت به دورهٔ قبل: ${timeDelta}</small>` : ''}</div>
${tips.length ? `<div class="card tips"><h2>نتیجه‌گیری</h2>${tips.map(t => `<div>${t}</div>`).join('')}</div>` : ''}
<div class="card"><h2>عملکرد هر فعالیت <small class="inline">(ضعیف‌ترین بالا)</small></h2>${acts.map(x => `<div class="perf"><div class="between"><span>${esc(x.a.name)}</span><b>${pctText(x.r.v)}</b></div>${x.total ? stack(x.c) : ''}<small>${countText(x.c)}${x.mins ? ' · زمان ' + hm(x.mins) : ''}</small></div>`).join('') || emptyMsg('در این دوره چیزی ثبت نشده است.')}</div>
${trend(to, d, filter)}
${heatmap(d)}
${weeklyReview(d)}
${L.diff(from, to) >= 13 && week.some(x => x.n) ? `<div class="card"><h2>تکمیل به تفکیک روز هفته</h2>${week.map(x => `<div class="between"><span>${x.name}</span><span>${pctText(x.v)}</span></div>${bar(x.v || 0)}`).join('')}</div>` : ''}
${s.minutes ? `<div class="card"><h2>زمان به تفکیک حوزه</h2>${Object.entries(perArea).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="between"><span>${esc(k)}</span><span>${hm(v)}</span></div>${bar(v * 100 / s.minutes)}`).join('')}</div>` : ''}
<div class="card"><h2>وظایف با مهلت در این دوره</h2>${tasks.length ? `<div class="summary"><span><b>${fa(onTime)}</b> به‌موقع</span><span><b>${fa(late)}</b> با تأخیر</span><span><b>${fa(overdue)}</b> عقب‌افتاده</span><span><b>${fa(tasks.length)}</b> کل</span></div>` : emptyMsg('وظیفه‌ای نیست.')}</div>`;
};

views.calendar = () => {
  const d = today(), month = ui.month || L.monthStart(d), sel = ui.day || d, j = L.jal(month);
  const days = [];
  for (let x = month; L.jal(x).m === j.m; x = L.add(x, 1)) days.push(x);
  const mark = x => {
    if (x <= d) {
      const st = db.activities.filter(a => L.isScheduled(a, x) && (L.sched(a, x).type !== 'weekly' || L.getLog(db, a.id, x).status)).map(a => L.getLog(db, a.id, x).status);
      const k = st.every(s => s === 'done') ? 'done' : st.some(s => !s) ? 'none' : st.every(s => s === 'missed') ? 'missed' : 'partial';
      if (st.length) return [ST[k][1], k];
    }
    return [db.tasks.some(t => t.date === x && !t.doneAt) ? '•' : '', ''];
  };
  const acts = db.activities.filter(a => L.isScheduled(a, sel));
  const tasks = sortTasks(db.tasks.filter(t => t.date === sel));
  return `<header><h1 class="grow">${MONTHS[j.m - 1]} ${fa(j.y)}</h1><button class="icon" data-act="month" data-v="-1" aria-label="ماه قبل">›</button><button class="btn" data-act="today">امروز</button><button class="icon" data-act="month" data-v="1" aria-label="ماه بعد">‹</button></header>
<div class="card cal">${SHORT.map(s => `<small>${s}</small>`).join('')}${'<span></span>'.repeat(L.dow(month))}${days.map(x => `<button class="day${x === sel ? ' on' : ''}${x === d ? ' today' : ''}${x > d ? ' future' : ''}${mark(x)[1] ? ' t-' + mark(x)[1] : ''}" data-act="day" data-v="${x}" aria-label="${dFull(x)}">${fa(L.jal(x).d)}<small>${mark(x)[0]}</small></button>`).join('')}</div>
<p class="muted">✓ همه انجام‌شده · ✕ همه انجام‌نشده · ◐ ترکیبی · – ثبت‌نشده دارد · • مهلت وظیفه</p>
<div class="between"><h2>${dFull(sel)}</h2><button class="link" data-act="addTask" data-date="${sel}">+ وظیفه برای این روز</button></div>
${sel > d ? '<p class="muted">این روز هنوز نرسیده است؛ فقط برنامه و مهلت‌ها نمایش داده می‌شود.</p>' + (acts.map(a => `<div class="card">${esc(a.name)}<small>${esc(planText(a))}</small></div>`).join('')) : acts.map(a => actRow(a, sel, false)).join('')}
${tasks.map(taskRow).join('')}${!acts.length && !tasks.length ? emptyMsg('موردی برای این روز نیست.') : ''}`;
};

views.settings = () => `<header><button class="link" data-act="go" data-v="home">› داشبورد</button></header><h1>تنظیمات</h1>
<div class="card">${field('تم', `<select data-change="theme">${opts([['auto', 'مطابق گوشی'], ['light', 'روشن'], ['dark', 'تاریک']], db.settings.theme)}</select>`)}</div>
<div class="card"><h2>پشتیبان‌گیری</h2><p class="muted">آخرین پشتیبان: ${db.settings.lastBackupAt ? dFull(db.settings.lastBackupAt) : 'هنوز گرفته نشده'}</p>
${!db.settings.lastBackupAt || L.diff(db.settings.lastBackupAt, today()) >= 7 ? '<p class="red">وقت پشتیبان‌گیری است (هفته‌ای یک بار).</p>' : ''}
<button class="btn primary wide" data-act="backup">ساخت فایل پشتیبان</button>
<label class="btn wide file">بازیابی از فایل<input type="file" accept=".json,application/json" data-change="restore"></label>
${restored ? '<button class="btn wide" data-act="undo">برگرداندن اطلاعاتِ قبل از آخرین بازیابی</button>' : ''}</div>
<div class="card muted">همهٔ اطلاعات فقط روی همین گوشی است. اگر برنامه یا دادهٔ مرورگر پاک شود، فقط فایل پشتیبان آن را برمی‌گرداند.</div>`;

/* ---------- پنل‌ها و فرم‌ها ---------- */
const sheets = {};
sheets.log = ({ id, date }) => {
  const a = by(db.activities, id), log = L.getLog(db, id, date);
  return `<h2>${esc(a.name)} · ${dLabel(date)}</h2>
<form data-form="minutes">${field('مجموع زمان این روز (دقیقه، اختیاری)', numInput('minutes', log.minutes ? fa(log.minutes) : ''))}
<div class="chips">${[15, 30, 60].map(n => `<button type="button" class="chip" data-act="plus" data-v="${n}">+${fa(n)}</button>`).join('')}</div>
<h2>ثبت وضعیت و بستن</h2>
<div class="grid3 status">${['done', 'partial', 'missed', 'none'].map(k => `<button type="button" class="btn st-${k}${k === 'done' ? ' main' : ''}${(log.status || 'none') === k ? ' picked' : ''}" data-act="setStatus" data-v="${k}">${ST[k][1]} ${ST[k][0]}</button>`).join('')}</div>
<button class="link">فقط ذخیرهٔ زمان</button></form>`;
};
sheets.add = () => `<h2>مورد جدید</h2><button class="btn wide" data-act="addAct">فعالیت تکراری</button><button class="btn wide" data-act="addTask">وظیفه</button><button class="btn wide" data-act="addGoal">هدف</button>`;
sheets.act = ({ id }) => {
  const a = id && by(db.activities, id), d = today();
  const s = a ? a.schedules[a.schedules.length - 1] : { type: 'daily', days: [], n: 3 };
  return `<h2>${a ? 'ویرایش فعالیت' : 'فعالیت جدید'}</h2><form data-form="act">
${field('عنوان', `<input name="name" required maxlength="100" value="${esc(a && a.name)}">`)}
${field('حوزه', `<select name="areaId">${areaOpts(a ? a.areaId : ui.area)}</select>`)}
<div class="field"><span>برنامه</span><div class="week seg">${[['daily', 'هر روز'], ['days', 'روزهای مشخص'], ['weekly', 'چند بار در هفته']].map(([v, n]) => `<label><input type="radio" name="type" value="${v}" data-change="actType"${s.type === v ? ' checked' : ''}><span>${n}</span></label>`).join('')}</div></div>
<div class="week" data-show="days"${s.type === 'days' ? '' : ' hidden'}>${DAYS.map((n, i) => `<label><input type="checkbox" name="day" value="${i}"${s.days.includes(i) ? ' checked' : ''}><span aria-label="${n}">${SHORT[i]}</span></label>`).join('')}</div>
<div data-show="weekly"${s.type === 'weekly' ? '' : ' hidden'}>${field('چند بار در هفته', numInput('n', s.type === 'weekly' ? s.n : 3))}</div>
${field('تاریخ شروع', jdate('start', a ? a.start : d))}
<p class="muted">برای ثبت روزهای گذشته، تاریخ شروع را عقب ببر.${a ? ' تغییر برنامه روی سوابق گذشته اثر ندارد؛ تغییرِ «چند بار در هفته» از شنبهٔ بعد اعمال می‌شود.' : ''}</p>
<details${a && a.end ? ' open' : ''}><summary>بیشتر: تاریخ پایان</summary>${field('تاریخ پایان (اختیاری)', jdate('end', a && a.end, true))}</details>
<button class="btn primary wide">ذخیره</button></form>
${a ? `<div class="grid2">${a.archivedOn ? '<button class="btn" data-act="unarchive">خروج از بایگانی</button>' : `<button class="btn" data-act="pause">${L.isPaused(a, d) ? 'ادامه' : 'توقف'}</button><button class="btn" data-act="archive">بایگانی</button>`}</div><button class="btn wide danger" data-act="deleteAct">حذف کامل (اشتباه ساخته‌ام)</button>` : ''}`;
};
sheets.task = ({ id, date, goalId }) => {
  const t = id && by(db.tasks, id);
  return `<h2>${t ? 'ویرایش وظیفه' : 'وظیفهٔ جدید'}</h2><form data-form="task">
${field('عنوان', `<input name="title" required maxlength="200" value="${esc(t && t.title)}">`)}
${field('اولویت', `<select name="priority">${opts(Object.entries(PR), t ? t.priority : 'medium')}</select>`)}
${field('تاریخ مهلت', jdate('date', t ? t.date : date || today()))}
<div class="chips">${[['امروز', 0], ['فردا', 1], ['پنج‌شنبه', (5 - L.dow(today()) + 7) % 7]].map(([n, k]) => `<button type="button" class="chip" data-act="due" data-v="${L.add(today(), k)}">${n}</button>`).join('')}</div>
${field('ساعت مهلت', `<input name="time" type="time" required value="${t ? t.time : '18:00'}">`)}
<details${t ? (t.areaId || t.goalId ? ' open' : '') : (ui.area || goalId ? ' open' : '')}><summary>بیشتر: حوزه و هدف</summary>
${field('حوزه', `<select name="areaId">${areaOpts(t ? t.areaId : goalId ? (by(db.goals, goalId) || {}).areaId : ui.area)}</select>`)}
${field('هدف مرتبط (اختیاری)', `<select name="goalId">${opts([['', 'بدون هدف'], ...db.goals.filter(g => !g.archived || (t && g.id === t.goalId)).map(g => [g.id, g.name])], t ? t.goalId : goalId)}</select>`)}</details>
<button class="btn primary wide">ذخیره</button></form>${t ? '<button class="btn wide danger" data-act="deleteTask">حذف وظیفه</button>' : ''}`;
};
sheets.goal = ({ id, parentId }) => {
  const g = id && by(db.goals, id), banned = g ? L.subtree(db, g.id) : [];
  const parent = g ? g.parentId : parentId;
  const kids = g ? L.children(db, g.id).length : 0;
  return `<h2>${g ? 'ویرایش هدف' : 'هدف جدید'}</h2><form data-form="goal">
${field('عنوان', `<input name="name" required maxlength="200" value="${esc(g && g.name)}">`)}
${field('زیرمجموعهٔ', `<select name="parentId">${opts([['', 'هدف اصلی است'], ...db.goals.filter(x => !x.archived && !banned.includes(x.id)).map(x => [x.id, x.name])], parent)}</select>`)}
${field('حوزه', `<select name="areaId">${areaOpts(g ? g.areaId : (by(db.goals, parentId) || {}).areaId || ui.area)}</select>`)}
${field('وزن (خالی یعنی برابر با بقیه، معادل ۱)', numInput('weight', g && g.weight || '', true))}
${kids ? `<p class="muted">پیشرفت این هدف از ${fa(kids)} زیرهدف حساب می‌شود: ${fa(L.percent(db, g))}٪</p>` : field('پیشرفت دستی (۰ تا ۱۰۰)', numInput('manual', g ? g.manual : 0))}
${field('تاریخ هدف (اختیاری)', jdate('target', g && g.target, true))}
<button class="btn primary wide">ذخیره</button></form>
${g ? `<h2>وظایف این هدف و زیرهدف‌ها</h2>${sortTasks(db.tasks.filter(t => banned.includes(t.goalId))).sort((x, y) => !!x.doneAt - !!y.doneAt).map(taskRow).join('') || emptyMsg('وظیفه‌ای وصل نیست.')}<button class="btn wide" data-act="addTask" data-goal="${g.id}">+ وظیفه برای این هدف</button>` : ''}
${g ? '<div class="grid2"><button class="btn" data-act="subGoal">+ زیرهدف</button><button class="btn" data-act="archiveGoal">بایگانی</button></div>' : ''}`;
};
sheets.areas = () => {
  const gone = db.goals.filter(g => g.archived && !(by(db.goals, g.parentId) || {}).archived);
  return `<h2>حوزه‌ها</h2>${db.areas.map(a => `<div class="between card"><span>${esc(a.name)}${a.archived ? ' (بایگانی)' : ''}</span><button class="link" data-act="editArea" data-id="${a.id}">ویرایش</button></div>`).join('')}
<button class="btn primary wide" data-act="editArea">+ حوزهٔ جدید</button>
${gone.length ? '<h2>اهداف بایگانی‌شده</h2>' + gone.map(g => `<div class="between card"><span>${esc(g.name)}</span><button class="link" data-act="restoreGoal" data-id="${g.id}">برگرداندن</button></div>`).join('') : ''}`;
};
sheets.area = ({ id }) => {
  const a = id && by(db.areas, id);
  return `<h2>${a ? 'ویرایش حوزه' : 'حوزهٔ جدید'}</h2><form data-form="area">
${field('نام', `<input name="name" required maxlength="60" value="${esc(a && a.name)}">`)}
${field('یادداشت‌ها', `<textarea name="notes" rows="5" maxlength="5000">${esc(a && a.notes)}</textarea>`)}
<button class="btn primary wide">ذخیره</button></form>${a ? `<button class="btn wide" data-act="archiveArea">${a.archived ? 'خروج از بایگانی' : 'بایگانی حوزه'}</button>` : ''}`;
};

/* ---------- نمایش ---------- */
function render() {
  if (db.timer && !by(db.activities, db.timer.actId)) db.timer = null;
  const main = $('#main'), y = main.dataset.view === view ? main.scrollTop : 0;
  main.innerHTML = views[view]();
  main.dataset.view = view; main.scrollTop = y;
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  const t = $('#timer');
  t.hidden = !db.timer;
  if (db.timer) { $('#timerName').textContent = 'تایمر ' + by(db.activities, db.timer.actId).name; tick(); }
}
function tick() {
  if (!db || !db.timer) return;
  const s = Math.max(0, Math.floor((Date.now() - db.timer.startedAt) / 1000));
  $('#timerTime').textContent = fa(Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'));
}
function open(name, args = {}) {
  sheet = { name, args, dirty: false };
  $('#sheetBody').innerHTML = sheets[name](args);
  $('#sheet').hidden = false;
  $('#sheetBody').scrollTop = 0;
}
function close() { sheet = null; $('#sheet').hidden = true; }
const done = () => { close(); commit(); };

/* ---------- پشتیبان ---------- */
async function backup() {
  const prev = db.settings.lastBackupAt;
  db.settings.lastBackupAt = today();
  const text = L.makeBackup(db), name = 'mylife-backup-' + today() + '.json';
  const file = new File([text], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] });
    else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }
    commit();
  } catch (e) {
    db.settings.lastBackupAt = prev;
    if (e.name !== 'AbortError') toast('ساخت پشتیبان ناموفق بود.');
  }
}
async function restore(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const { data, exportedAt } = L.readBackup(await file.text());
    const when = /^\d{4}-\d{2}-\d{2}/.test(exportedAt) ? dFull(L.localISO(new Date(exportedAt))) : 'نامشخص';
    const count = x => `${fa(x.activities.length)} فعالیت، ${fa(x.tasks.length)} وظیفه، ${fa(x.goals.length)} هدف`;
    if (!confirm(`فایل معتبر است (ساخته‌شده: ${when}).\nداخل فایل: ${count(data)}\nالان در برنامه: ${count(db)}\n\nاطلاعات فعلی با فایل جایگزین شود؟ (بعداً قابل برگرداندن است)`)) return;
    await kv('readwrite', s => s.put(db, 'prerestore'));
    await kv('readwrite', s => s.put(data, 'state'));
    db = data; restored = true; applyTheme(); render(); toast('بازیابی انجام شد.');
  } catch (e) { toast(e.message || 'بازیابی ناموفق بود.'); }
}

/* ---------- رویدادها ---------- */
const setStatus = (id, date, status) => L.setLog(db, id, date, { status });
function stopTimer() {
  const { actId, startedAt } = db.timer;
  const date = L.localISO(new Date(startedAt)), mins = Math.round((Date.now() - startedAt) / 60000);
  db.timer = null;
  if (mins < 1) toast('کمتر از یک دقیقه بود و ثبت نشد.');
  else {
    L.setLog(db, actId, date, { minutes: L.getLog(db, actId, date).minutes + Math.min(mins, 1440) });
    toast(fa(mins) + ' دقیقه ثبت شد. وضعیت را خودت تعیین کن.');
  }
  commit();
}
const acts = {
  go: b => { view = b.dataset.v; render(); },
  close,
  add: () => {
    if (view === 'acts') return open('act');
    if (view === 'goals') return open('goal');
    if (view === 'tasks') return open('task');
    if (view === 'calendar') return open('task', { date: ui.day || today() });
    open('add');
  },
  addAct: () => open('act'), addTask: b => open('task', { date: b.dataset.date, goalId: b.dataset.goal }), addGoal: () => open('goal'),
  editAct: b => open('act', { id: b.dataset.id }),
  editTask: b => open('task', { id: b.dataset.id }),
  editGoal: b => open('goal', { id: b.dataset.id }),
  log: b => open('log', { id: b.dataset.id, date: b.dataset.date }),
  quick: b => {
    const { id, date } = b.dataset;
    if (L.getLog(db, id, date).status) return open('log', { id, date });
    setStatus(id, date, 'done'); commit();
  },
  setStatus: b => { /* زمانِ تایپ‌شده با انتخاب وضعیت از بین نرود */
    const v = readNum($('#sheetBody [name=minutes]'), 0, 1440);
    if (v === undefined) return;
    L.setLog(db, sheet.args.id, sheet.args.date, { minutes: Math.round(v || 0) });
    setStatus(sheet.args.id, sheet.args.date, b.dataset.v === 'none' ? null : b.dataset.v); done();
  },
  plus: b => { const el = $('#sheetBody [name=minutes]'); el.value = fa(Math.min(1440, (L.toNumber(el.value) || 0) + +b.dataset.v)); },
  due: b => {
    const j = L.jal(b.dataset.v), f = $('#sheetBody form');
    f.date_y.value = j.y; f.date_m.value = j.m; f.date_d.value = j.d;
  },
  filters: () => { ui.showFilters = !ui.showFilters; render(); },
  preset: b => {
    const d = today();
    db.activities.push({ id: uid(), name: b.dataset.v, areaId: null, start: d, end: null, archivedOn: null, pauses: [], schedules: [{ from: d, type: 'daily', days: [], n: 1 }] });
    commit(); toast('«' + b.dataset.v + '» اضافه شد.');
  },
  undoTask: b => { const t = by(db.tasks, b.dataset.id); if (t) t.doneAt = null; $('#toast').hidden = true; commit(); },
  deleteAct: () => {
    const id = sheet.args.id;
    if (!confirm('این فعالیت و همهٔ سوابق و زمان‌هایش برای همیشه حذف شود؟ اگر می‌خواهی سوابق بماند، بایگانی کن.')) return;
    db.activities = db.activities.filter(a => a.id !== id);
    Object.keys(db.logs).forEach(k => { if (k.startsWith(id + '|')) delete db.logs[k]; });
    done();
  },
  timer: b => { db.timer = { actId: b.dataset.id, startedAt: Date.now() }; commit(); },
  stop: stopTimer,
  cancelTimer: () => { if (confirm('تایمر بدون ثبت زمان لغو شود؟')) { db.timer = null; commit(); } },
  taskFilter: b => { ui.taskFilter = b.dataset.v; render(); },
  hist: b => {
    const v = b.dataset.v;
    if (v === 'custom') { ui.histTo = today(); ui.histFrom = L.add(ui.histTo, -13); }
    ui.hist = v === 'custom' ? v : +v; render();
  },
  archived: () => { ui.showArchived = !ui.showArchived; render(); },
  area: b => { ui.area = b.dataset.v; render(); },
  areaReport: () => { ui.rArea = ui.area; view = 'reports'; render(); },
  toggleGoal: b => { const id = b.dataset.id; if (!ui.closed.delete(id)) ui.closed.add(id); render(); },
  range: b => { ui.range = b.dataset.v; ui.off = 0; render(); },
  shift: b => { ui.off = Math.min(0, ui.off + +b.dataset.v); render(); },
  goDay: b => { ui.day = b.dataset.v; ui.month = L.monthStart(b.dataset.v); view = 'calendar'; render(); },
  showStatus: b => { ui.rStatus = b.dataset.v; render(); if (ui.rStatus) $('#found').scrollIntoView({ block: 'start' }); },
  month: b => { const m = ui.month || L.monthStart(today()); ui.month = b.dataset.v === '1' ? L.nextMonth(m) : L.prevMonth(m); ui.day = ui.month; render(); },
  today: () => { ui.month = null; ui.day = null; render(); },
  day: b => { ui.day = b.dataset.v; render(); },
  pause: () => {
    const a = by(db.activities, sheet.args.id), d = today();
    if (L.isPaused(a, d)) a.pauses.forEach(p => { if (!p.to || p.to > d) p.to = d; });
    else a.pauses.push({ from: d, to: null });
    done();
  },
  archive: () => { by(db.activities, sheet.args.id).archivedOn = today(); done(); },
  unarchive: () => {
    const a = by(db.activities, sheet.args.id);
    a.pauses.push({ from: a.archivedOn, to: today() }); a.archivedOn = null; done();
  },
  deleteTask: () => { if (confirm('این وظیفه حذف شود؟')) { db.tasks = db.tasks.filter(t => t.id !== sheet.args.id); done(); } },
  subGoal: () => open('goal', { parentId: sheet.args.id }),
  archiveGoal: () => {
    if (!confirm('این هدف و همهٔ زیرهدف‌هایش بایگانی شوند؟')) return;
    L.subtree(db, sheet.args.id).forEach(id => { by(db.goals, id).archived = true; }); done();
  },
  restoreGoal: b => {
    const g = by(db.goals, b.dataset.id), p = by(db.goals, g.parentId);
    if (p && p.archived) g.parentId = null;
    L.subtree(db, g.id).forEach(id => { by(db.goals, id).archived = false; }); save(); render(); open('areas');
  },
  areas: () => open('areas'),
  editArea: b => open('area', { id: b.dataset.id }),
  archiveArea: () => { const a = by(db.areas, sheet.args.id); a.archived = !a.archived; if (ui.area === a.id) ui.area = ''; done(); },
  backup,
  undo: async () => {
    const old = await kv('readonly', s => s.get('prerestore'));
    if (!old || !confirm('اطلاعات قبل از آخرین بازیابی برگردد؟')) return;
    db = old; restored = false;
    await kv('readwrite', s => s.delete('prerestore'));
    applyTheme(); commit();
  }
};
const changes = {
  task: el => { by(db.tasks, el.dataset.id).doneAt = el.checked ? today() : null; commit(); if (el.checked) toast('وظیفه انجام شد.', el.dataset.id); },
  theme: el => { db.settings.theme = el.value; applyTheme(); commit(); },
  rArea: el => { ui.rArea = el.value; render(); },
  rType: el => { ui.rType = el.value; render(); },
  rStatus: el => { ui.rStatus = el.value; render(); },
  actType: el => el.form.querySelectorAll('[data-show]').forEach(x => { x.hidden = x.dataset.show !== el.value; }),
  restore
};
/* هر فرم داده را می‌خواند؛ اگر چیزی نادرست بود پیام می‌دهد و پنل باز می‌ماند */
const forms = {
  minutes: f => { const v = readNum(f.minutes, 0, 1440); if (v === undefined) return; L.setLog(db, sheet.args.id, sheet.args.date, { minutes: Math.round(v || 0) }); done(); },
  histRange: f => { const a = readDate(f, 'from'), b = readDate(f, 'to'); if (a > b) return toast('تاریخ شروع بعد از پایان است.'); if (L.diff(a, b) > 91) toast('فقط ۹۲ روز اول نمایش داده می‌شود.'); ui.histFrom = a; ui.histTo = b; render(); },
  repRange: f => { const a = readDate(f, 'from'), b = readDate(f, 'to'); if (a > b) return toast('تاریخ شروع بعد از پایان است.'); ui.rFrom = a; ui.rTo = b; render(); },
  act: f => {
    const old = sheet.args.id && by(db.activities, sheet.args.id);
    const name = f.elements.name.value.trim(), type = f.type.value;
    const days = type === 'days' ? [...f.querySelectorAll('[name=day]:checked')].map(x => +x.value) : [];
    const raw = type === 'weekly' ? readNum(f.n, 1, 7) : 1;
    if (raw === undefined) return;
    const n = Math.round(raw || 1);
    const start = readDate(f, 'start'), end = readDate(f, 'end');
    if (!name) return toast('عنوان را بنویس.');
    if (type === 'days' && !days.length) return toast('حداقل یک روز را انتخاب کن.');
    if (end && end < start) return toast('تاریخ پایان قبل از شروع است.');
    const next = { type, days, n };
    if (old) { if (start !== old.start) L.setStart(old, start); L.changeSchedule(old, next, today());Object.assign(old, { name, areaId: f.areaId.value || null, end }); }
    else db.activities.push({ id: uid(), name, areaId: f.areaId.value || null, start, end, archivedOn: null, pauses: [], schedules: [Object.assign({ from: start }, next)] });
    done();
  },
  task: f => {
    const old = sheet.args.id && by(db.tasks, sheet.args.id);
    const v = { title: f.elements.title.value.trim(), priority: f.priority.value, date: readDate(f, 'date'), time: f.time.value.slice(0, 5), areaId: f.areaId.value || null, goalId: f.goalId.value || null };
    if (!v.title || !v.date || !v.time) return toast('عنوان، تاریخ و ساعت لازم است.');
    if (old) Object.assign(old, v); else db.tasks.push(Object.assign({ id: uid(), doneAt: null }, v));
    done();
  },
  goal: f => {
    const old = sheet.args.id && by(db.goals, sheet.args.id);
    const weight = readNum(f.weight, 0.1, 1000);
    if (weight === undefined) return;
    const v = { name: f.elements.name.value.trim(), parentId: f.parentId.value || null, areaId: f.areaId.value || null,
      weight, target: readDate(f, 'target') };
    if (!v.name) return toast('عنوان را بنویس.');
    if (f.manual) {
      const m = readNum(f.manual, 0, 100);
      if (m === undefined) return;
      v.manual = m || 0;
    }
    if (old) Object.assign(old, v); else db.goals.push(Object.assign({ id: uid(), manual: 0, archived: false }, v));
    done();
  },
  area: f => {
    const old = sheet.args.id && by(db.areas, sheet.args.id);
    const v = { name: f.elements.name.value.trim(), notes: f.notes.value };
    if (!v.name) return toast('نام را بنویس.');
    if (old) Object.assign(old, v); else db.areas.push(Object.assign({ id: uid(), archived: false }, v));
    done();
  }
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) acts[b.dataset.act](b);
});
document.addEventListener('change', e => { const k = e.target.dataset.change; if (k) changes[k](e.target); });
document.addEventListener('input', e => { if (sheet && e.target.closest('#sheetBody')) sheet.dirty = true; });
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet' && (!sheet.dirty || confirm('بدون ذخیره بسته شود؟'))) close(); });
document.addEventListener('submit', e => { e.preventDefault(); forms[e.target.dataset.form](e.target); });

(async function start() {
  try {
    idb = await openDB();
    const stored = await kv('readonly', s => s.get('state'));
    db = stored || L.empty();
    restored = !!(await kv('readonly', s => s.get('prerestore')));
  } catch (e) {
    $('#main').innerHTML = '<p class="card">حافظهٔ مرورگر در دسترس نیست. حالت «مرور خصوصی» را ببند و دوباره باز کن.</p>';
    return;
  }
  applyTheme(); render();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  setInterval(tick, 1000);
  let shown = today();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && today() !== shown) { shown = today(); ui.day = ui.month = null; render(); } });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
