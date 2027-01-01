/* MY LIFE: منطق خالص (بدون DOM). تاریخ‌ها همه‌جا میلادی ISO ذخیره و شمسی نمایش داده می‌شوند. */
(function (root) {
'use strict';
const SCHEMA = 1;
const STATUS = ['done', 'partial', 'missed'];
const PRIORITY = ['urgent', 'high', 'medium', 'low'];
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
const parse = s => new Date(s + 'T12:00:00Z');
const add = (s, n) => { const d = parse(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const diff = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
const localISO = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dow = s => (parse(s).getUTCDay() + 1) % 7; // شنبه = 0
const weekStart = s => add(s, -dow(s));

const jf = new Intl.DateTimeFormat('en-US-u-ca-persian', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' });
const jcache = new Map();
function jal(s) {
  let v = jcache.get(s);
  if (!v) {
    const p = {};
    jf.formatToParts(parse(s)).forEach(x => { p[x.type] = parseInt(x.value, 10); });
    v = { y: p.year, m: p.month, d: p.day };
    jcache.set(s, v);
  }
  return v;
}
const ord = j => j.y * 10000 + j.m * 100 + j.d;
/* تبدیل شمسی به میلادی؛ برای روز ناموجود (مثل ۳۱ مهر) آخرین روز ماه را می‌دهد */
function fromJal(y, m, d) {
  const offset = (m <= 7 ? (m - 1) * 31 : 186 + (m - 7) * 30) + d - 1;
  let s = add((y + 621) + '-03-21', offset);
  const want = ord({ y, m, d });
  for (let i = 0; i < 40 && ord(jal(s)) > want; i++) s = add(s, -1);
  for (let i = 0; i < 40 && ord(jal(add(s, 1))) <= want; i++) s = add(s, 1);
  return s;
}
const monthStart = s => add(s, 1 - jal(s).d);
const nextMonth = s => monthStart(add(monthStart(s), 32));
const prevMonth = s => monthStart(add(monthStart(s), -1));

/* ---------- فعالیت‌ها ---------- */
const sched = (a, date) => {
  let r = a.schedules[0];
  for (const x of a.schedules) if (x.from <= date) r = x;
  return r;
};
const isPaused = (a, date) => a.pauses.some(p => date >= p.from && (!p.to || date < p.to));
const isLive = (a, date) => date >= a.start && (!a.end || date <= a.end) &&
  (!a.archivedOn || date < a.archivedOn) && !isPaused(a, date);
/* آیا این روز قابل ثبت است؟ */
function isScheduled(a, date) {
  if (!isLive(a, date)) return false;
  const s = sched(a, date);
  return s.type !== 'days' || s.days.includes(dow(date));
}
/* تغییر برنامه فقط از امروز (یا برای «چندبار در هفته» از شنبهٔ بعد) اثر دارد */
function changeSchedule(a, next, today) {
  const cur = sched(a, today);
  const same = cur.type === next.type && cur.n === next.n && String(cur.days) === String(next.days);
  const last = a.schedules[a.schedules.length - 1];
  const lastSame = last.type === next.type && last.n === next.n && String(last.days) === String(next.days);
  if (lastSame) return;
  if (a.start >= today) { a.schedules = [Object.assign({ from: a.start }, next)]; return; }
  const weekly = cur.type === 'weekly' || next.type === 'weekly';
  const from = weekly && dow(today) !== 0 ? add(weekStart(today), 7) : today;
  a.schedules = a.schedules.filter(x => x.from < from);
  if (!same) a.schedules.push(Object.assign({ from }, next));
}
/* جابه‌جایی تاریخ شروع، تا بتوان روزهای قبل از ساخت فعالیت را هم ثبت کرد */
function setStart(a, start) {
  while (a.schedules.length > 1 && a.schedules[1].from <= start) a.schedules.shift();
  a.schedules[0].from = a.start = start;
}
/* عدد تایپ‌شده با صفحه‌کلید فارسی یا عربی؛ خالی = null و نامعتبر = NaN */
function toNumber(v) {
  const s = String(v).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫\/]/g, '.').trim();
  return s === '' ? null : /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}
const logKey = (id, date) => id + '|' + date;
const getLog = (db, id, date) => db.logs[logKey(id, date)] || { status: null, minutes: 0 };
function setLog(db, id, date, patch) {
  const v = Object.assign({}, getLog(db, id, date), patch);
  if (!v.status && !v.minutes) delete db.logs[logKey(id, date)];
  else db.logs[logKey(id, date)] = v;
}
/* پیشرفت هفتگی برای فعالیت «چند بار در هفته» */
function weekProgress(db, a, date) {
  const ws = weekStart(date);
  const days = [0, 1, 2, 3, 4, 5, 6].map(i => add(ws, i))
    .filter(d => isLive(a, d) && sched(a, d).type === 'weekly');
  if (!days.length) return { quota: 0, items: [], end: add(ws, 6) };
  const quota = Math.min(sched(a, days[days.length - 1]).n, days.length);
  const rank = { done: 0, partial: 1, missed: 2 };
  const items = days.map(d => ({ date: d, status: getLog(db, a.id, d).status }))
    .filter(x => x.status).sort((x, y) => rank[x.status] - rank[y.status]).slice(0, quota);
  return { quota, items, end: add(ws, 6) };
}
/* شاخص‌ها در بازهٔ [from,to]. نرخ تکمیل = انجام‌شده از کل موارد. ثبت‌نشده جدا می‌ماند و «انجام نشد» ثبت نمی‌شود. */
function stats(db, from, to, today, filter = {}) {
  const r = { done: 0, partial: 0, missed: 0, due: 0, unrecorded: 0, minutes: 0, byActivity: [], items: [] };
  const acts = db.activities.filter(a => (!filter.areaId || a.areaId === filter.areaId) && (!filter.activityId || a.id === filter.activityId));
  for (const a of acts) {
    let minutes = 0;
    const weeks = new Set();
    let first = from > a.start ? from : a.start;
    const last = to < today ? to : today;
    for (let d = first; d <= last; d = add(d, 1)) {
      if (!isLive(a, d)) continue;
      const s = sched(a, d);
      if (filter.type && s.type !== filter.type) continue;
      if (s.type === 'weekly') continue;
      if (!isScheduled(a, d)) continue;
      const st = getLog(db, a.id, d).status;
      if (st) { r[st]++; r.due++; } else { r.due++; r.unrecorded++; }
      r.items.push({ id: a.id, date: d, status: st || 'unrecorded' });
    }
    /* همهٔ هفته‌های بازه، حتی اگر روز فعالی از آن‌ها داخل بازه نباشد (توقف یا پایان وسط هفته) تا جمع بخش‌ها با کل یکی بماند */
    for (let ws = weekStart(first); ws <= last; ws = add(ws, 7)) weeks.add(ws);
    for (const ws of weeks) {
      if (filter.type && sched(a, ws).type !== filter.type) continue;
      const w = weekProgress(db, a, ws);
      for (const it of w.items) if (it.date >= from && it.date <= to) { r[it.status]++; r.due++; r.items.push({ id: a.id, date: it.date, status: it.status }); }
      /* امروز: اگر هدف این هفته هنوز کامل نشده و امروز ثبتی ندارد، امروز هم یک مورد باز حساب می‌شود */
      if (ws === weekStart(today) && today >= from && today <= to && isScheduled(a, today) && !getLog(db, a.id, today).status &&
          w.items.filter(x => x.status === 'done').length < w.quota) {
        r.due++; r.unrecorded++; r.items.push({ id: a.id, date: today, status: 'unrecorded' });
      }
      if (w.end < today && w.end >= from && w.end <= to) {
        const miss = w.quota - w.items.length;
        r.due += miss; r.unrecorded += miss;
        for (let i = 0; i < miss; i++) r.items.push({ id: a.id, date: w.end, status: 'unrecorded', weekly: true });
      }
    }
    for (const k in db.logs) {
      const [id, d] = k.split('|');
      if (id === a.id && d >= from && d <= to) minutes += db.logs[k].minutes || 0;
    }
    r.minutes += minutes;
    if (minutes) r.byActivity.push({ id: a.id, name: a.name, areaId: a.areaId, minutes });
  }
  r.recorded = r.done + r.partial + r.missed;
  const pct = (x, y) => y ? Math.round(x * 100 / y) : null;
  r.completion = pct(r.done, r.due);
  r.partialRate = pct(r.partial, r.recorded);
  r.coverage = pct(r.recorded, r.due);
  r.byActivity.sort((a, b) => b.minutes - a.minutes);
  return r;
}

/* زنجیرهٔ تداوم فعلی: روزهای برنامه‌ریزی‌شدهٔ پشت سر هم با «انجام شد»؛ برای فعالیت هفتگی، هفته‌هایی که هدفشان کامل شده.
   امروز (یا هفتهٔ جاری) تا وقتی تمام نشده زنجیره را قطع نمی‌کند */
function streak(db, a, today) {
  let n = 0;
  if (a.archivedOn || (a.end && a.end < today) || isPaused(a, today)) return { n, unit: 'day' };
  if (sched(a, today).type === 'weekly') {
    for (let ws = weekStart(today); add(ws, 6) >= a.start; ws = add(ws, -7)) {
      let live = false;
      for (let i = 0; i < 7; i++) if (isLive(a, add(ws, i))) live = true;
      if (!live) continue;
      if (sched(a, ws < a.start ? a.start : ws).type !== 'weekly') break;
      const w = weekProgress(db, a, ws);
      if (w.items.filter(x => x.status === 'done').length >= w.quota) n++; else if (ws !== weekStart(today)) break;
    }
    return { n, unit: 'week' };
  }
  for (let d = today; d >= a.start; d = add(d, -1)) {
    if (!isScheduled(a, d)) continue;
    if (sched(a, d).type === 'weekly') break;
    if (getLog(db, a.id, d).status === 'done') n++; else if (d !== today) break;
  }
  return { n, unit: 'day' };
}

/* «کل کارهای یک روز»: فعالیت‌های برنامه‌ریزی‌شده و وظایف با مهلت همان روز.
   فعالیت «چند بار در هفته» روز ثابت ندارد: در روزهای گذشته فقط اگر ثبت شده باشد، و امروز اگر هدف هفته هنوز کامل نشده باشد */
function dayWork(db, date, today, filter = {}) {
  const activities = db.activities.filter(a => {
    if (filter.areaId && a.areaId !== filter.areaId) return false;
    if (!isScheduled(a, date)) return false;
    const type = sched(a, date).type;
    if (filter.type && type !== filter.type) return false;
    if (type !== 'weekly' || getLog(db, a.id, date).status) return true;
    if (date !== today) return false;
    const w = weekProgress(db, a, date);
    return w.items.filter(x => x.status === 'done').length < w.quota;
  });
  const tasks = filter.type ? [] : db.tasks.filter(t => t.date === date && (!filter.areaId || t.areaId === filter.areaId));
  const actsDone = activities.filter(a => getLog(db, a.id, date).status === 'done').length;
  const tasksDone = tasks.filter(t => t.doneAt).length;
  return { activities, tasks, actsDone, tasksDone, done: actsDone + tasksDone, total: activities.length + tasks.length };
}


/* تحلیل عملکرد شخصی در بازه؛ ثبت‌نشده‌ها هرگز انجام‌شده فرض نمی‌شوند. */
function performance(db, from, to, today) {
  const areas = db.areas.filter(a => !a.archived).map(area => {
    const s = stats(db, from, to, today, { areaId: area.id });
    const tasks = db.tasks.filter(t => t.areaId === area.id && t.date >= from && t.date <= to && t.date <= today);
    const taskDone = tasks.filter(t => !!t.doneAt).length;
    const total = s.due + tasks.length, done = s.done + taskDone, recorded = s.recorded + tasks.length;
    const coverage = total ? Math.round(recorded * 100 / total) : null;
    const completion = total ? Math.round(done * 100 / total) : null;
    const score = total ? Math.round(completion * .7 + coverage * .3) : null;
    return { id: area.id, name: area.name, due: total, done, recorded, minutes: s.minutes + tasks.reduce((n,t)=>n+(t.minutes||0),0), coverage, completion, score };
  }).filter(a => a.due || a.minutes);
  const allStats = stats(db, from, to, today);
  const allTasks = db.tasks.filter(t => t.date >= from && t.date <= to && t.date <= today);
  const totalDue = allStats.due + allTasks.length;
  const totalDone = allStats.done + allTasks.filter(t => !!t.doneAt).length;
  const totalRecorded = allStats.recorded + allTasks.length;
  const totalMinutes = allStats.minutes + allTasks.reduce((n,t)=>n+(t.minutes||0),0);
  const coverage = totalDue ? Math.round(totalRecorded*100/totalDue) : null;
  const completion = totalDue ? Math.round(totalDone*100/totalDue) : null;
  const score = totalDue ? Math.round(completion*.7 + coverage*.3) : null;
  const goals = db.goals.filter(g => !g.archived).map(g => ({id:g.id,name:g.name,areaId:g.areaId,target:g.target,progress:percent(db,g)}));
  const overdueGoals = goals.filter(g => g.target && g.target < today && g.progress < 100);
  const overdueTasks = db.tasks.filter(t => !t.doneAt && (t.date < today || t.date === today));
  const weakest = areas.filter(a => a.due).slice().sort((a,b)=>(a.score??101)-(b.score??101))[0] || null;
  return { areas, totalDue, totalDone, totalRecorded, totalMinutes, coverage, completion, score, goals, overdueGoals, overdueTasks: overdueTasks.length, weakest };
}

/* ---------- خواب ----------
   رکورد هر روز: ساعت خوابیدنِ شب قبل و ساعت بیدار شدنِ صبح همان روز */
const mins = t => +t.slice(0, 2) * 60 + +t.slice(3);
const clockText = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
const sleepMins = x => x && x.bed && x.wake ? (mins(x.wake) - mins(x.bed) + 1440) % 1440 || null : null;
function setSleep(db, date, patch) {
  const v = Object.assign({ bed: null, wake: null }, db.sleep[date], patch);
  if (!v.bed && !v.wake) delete db.sleep[date]; else db.sleep[date] = v;
}
function sleepStats(db, from, to) {
  const nights = Object.keys(db.sleep).filter(d => d >= from && d <= to).sort().map(d => Object.assign({ date: d, mins: sleepMins(db.sleep[d]) }, db.sleep[d]));
  const avg = l => l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : null;
  /* ساعت خواب دو طرف نیمه‌شب است؛ میانگین را از ظهر به بعد می‌شماریم */
  const bed = avg(nights.filter(n => n.bed).map(n => (mins(n.bed) + 720) % 1440)), wake = avg(nights.filter(n => n.wake).map(n => mins(n.wake)));
  return { nights, avg: avg(nights.filter(n => n.mins).map(n => n.mins)), bed: bed == null ? null : clockText((bed + 720) % 1440), wake: wake == null ? null : clockText(wake) };
}

/* ---------- اهداف ---------- */
const children = (db, id) => db.goals.filter(g => g.parentId === id && !g.archived);
function progress(db, g) {
  const c = children(db, g.id);
  if (!c.length) {
    const linkedTasks = db.tasks.filter(t => t.goalId === g.id);
    const linkedActs = db.activities.filter(a => a.goalId === g.id && !a.archivedOn);
    let due = linkedTasks.length, done = linkedTasks.filter(t => !!t.doneAt).length;
    const today = localISO();
    for (const a of linkedActs) {
      if (a.start > today) continue;
      const s = stats(db, a.start, today, today, { activityId: a.id });
      due += s.due; done += s.done;
    }
    return due ? done * 100 / due : g.manual;
  }
  let sum = 0, w = 0;
  for (const x of c) { const k = x.weight || 1; sum += k * progress(db, x); w += k; }
  return w ? sum / w : g.manual;
}
/* درصد گردشده؛ ۱۰۰ فقط وقتی همه‌چیز واقعاً کامل است */
const percent = (db, g) => { const p = progress(db, g); return p >= 100 ? 100 : Math.min(99, Math.round(p)); };
function subtree(db, id) {
  const out = [id];
  for (let i = 0; i < out.length; i++) for (const g of db.goals) if (g.parentId === out[i] && !out.includes(g.id)) out.push(g.id);
  return out;
}

const isOverdue = (t, today, time) => !t.doneAt && (t.date < today || (t.date === today && t.time < time));

/* ---------- داده و پشتیبان ---------- */
function empty() {
  const names = ['شغل و حرفه', 'آموزش و یادگیری', 'سلامتی و ورزش', 'امور مالی', 'روابط اجتماعی', 'تفریح و سرگرمی', 'پروژه‌های شخصی'];
  return { schemaVersion: SCHEMA, areas: names.map((name, i) => ({ id: 'area' + i, name, notes: '', archived: false })),
    activities: [], logs: {}, sleep: {}, goals: [], tasks: [], timer: null, settings: { theme: 'auto', lastBackupAt: null } };
}
const fail = m => { throw new Error(m); };
const isId = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(v);
const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(parse(v)) && iso(parse(v)) === v;
const need = (ok, what) => ok || fail('فایل خراب است: ' + what);
const str = (v, what) => (need(typeof v === 'string', what), v.slice(0, 5000));
const id = (v, what) => (need(isId(v), what), v);
const optId = v => v == null || v === '' ? null : id(v, 'شناسه');
const date = (v, what) => (need(isDate(v), what), v);
const optDate = v => v == null || v === '' ? null : date(v, 'تاریخ');
const num = (v, lo, hi, what) => (need(typeof v === 'number' && v >= lo && v <= hi, what), v);
const list = (v, what) => (need(Array.isArray(v), what), v);
/* کل داده را از نو می‌سازد تا فقط فیلدهای شناخته‌شده و معتبر وارد برنامه شوند */
function clean(d) {
  need(d && typeof d === 'object', 'داده');
  if (d.schemaVersion > SCHEMA) fail('این فایل با نسخهٔ جدیدتر برنامه ساخته شده است.');
  need(d.schemaVersion === SCHEMA, 'نسخهٔ داده');
  const out = {
    schemaVersion: SCHEMA,
    areas: list(d.areas, 'حوزه‌ها').map(a => ({ id: id(a.id, 'حوزه'), name: str(a.name, 'نام حوزه'), notes: str(a.notes || '', 'یادداشت'), archived: !!a.archived })),
    activities: list(d.activities, 'فعالیت‌ها').map(a => ({
      id: id(a.id, 'فعالیت'), name: str(a.name, 'نام فعالیت'), areaId: optId(a.areaId), goalId: optId(a.goalId), start: date(a.start, 'شروع'), end: optDate(a.end), archivedOn: optDate(a.archivedOn),
      pauses: list(a.pauses, 'توقف').map(p => ({ from: date(p.from, 'توقف'), to: optDate(p.to) })),
      schedules: (need(list(a.schedules, 'برنامه').length, 'برنامه'), a.schedules.map(s => {
        need(['daily', 'days', 'weekly'].includes(s.type), 'نوع برنامه');
        return { from: date(s.from, 'برنامه'), type: s.type, days: list(s.days, 'روزها').map(x => num(x, 0, 6, 'روز')), n: num(s.n, 1, 7, 'تعداد') };
      }))
    })),
    logs: {},
    sleep: {},
    goals: list(d.goals, 'اهداف').map(g => ({ id: id(g.id, 'هدف'), parentId: optId(g.parentId), areaId: optId(g.areaId), name: str(g.name, 'نام هدف'),
      weight: g.weight == null ? null : num(g.weight, 0.01, 1000, 'وزن'), manual: num(g.manual, 0, 100, 'پیشرفت'), target: optDate(g.target), archived: !!g.archived })),
    tasks: list(d.tasks, 'وظایف').map(t => {
      need(PRIORITY.includes(t.priority), 'اولویت');
      need(/^([01]\d|2[0-3]):[0-5]\d$/.test(t.time), 'ساعت');
      return { id: id(t.id, 'وظیفه'), title: str(t.title, 'عنوان'), priority: t.priority, date: date(t.date, 'مهلت'), time: t.time, areaId: optId(t.areaId), goalId: optId(t.goalId), doneAt: optDate(t.doneAt),
        once: !!t.once, minutes: t.minutes ? num(t.minutes, 0, 1440, 'زمان') : 0 };
    }),
    timer: null,
    settings: { theme: ['auto', 'light', 'dark'].includes(d.settings && d.settings.theme) ? d.settings.theme : 'auto', lastBackupAt: optDate(d.settings && d.settings.lastBackupAt) }
  };
  /* پشتیبان‌های قبلی بخش خواب ندارند */
  const sleep = d.sleep || {};
  need(typeof sleep === 'object' && !Array.isArray(sleep), 'خواب');
  const time = v => v == null || v === '' ? null : (need(typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v), 'ساعت خواب'), v);
  for (const k of Object.keys(sleep)) {
    need(isDate(k) && sleep[k], 'خواب');
    out.sleep[k] = { bed: time(sleep[k].bed), wake: time(sleep[k].wake) };
  }
  need(d.logs && typeof d.logs === 'object' && !Array.isArray(d.logs), 'سوابق');
  for (const k of Object.keys(d.logs)) {
    const [a, day] = k.split('|');
    const v = d.logs[k];
    need(isId(a) && isDate(day) && v, 'سوابق');
    need(v.status === null || STATUS.includes(v.status), 'وضعیت');
    out.logs[k] = { status: v.status, minutes: num(v.minutes, 0, 1e5, 'زمان') };
  }
  if (d.timer) out.timer = { actId: id(d.timer.actId, 'تایمر'), startedAt: num(d.timer.startedAt, 0, 1e14, 'تایمر') };
  const unique = (items, label) => { const ids = items.map(x => x.id); need(new Set(ids).size === ids.length, 'شناسهٔ تکراری در ' + label); return new Set(ids); };
  const areaIds = unique(out.areas, 'حوزه‌ها');
  const activityIds = unique(out.activities, 'فعالیت‌ها');
  const goalIds = unique(out.goals, 'اهداف');
  unique(out.tasks, 'وظایف');
  for (const a of out.activities) {
    need(!a.areaId || areaIds.has(a.areaId), 'حوزهٔ فعالیت');
    need(!a.goalId || goalIds.has(a.goalId), 'هدف فعالیت');
    for (let i = 1; i < a.schedules.length; i++) need(a.schedules[i - 1].from < a.schedules[i].from, 'ترتیب برنامهٔ فعالیت');
    for (const p of a.pauses) need(!p.to || p.to >= p.from, 'بازهٔ توقف');
  }
  for (const g of out.goals) {
    need(!g.areaId || areaIds.has(g.areaId), 'حوزهٔ هدف');
    need(!g.parentId || goalIds.has(g.parentId), 'هدف والد');
    const seen = new Set();
    for (let x = g; x; x = out.goals.find(y => y.id === x.parentId)) { need(!seen.has(x.id), 'حلقه در اهداف'); seen.add(x.id); }
  }
  for (const t of out.tasks) {
    need(!t.areaId || areaIds.has(t.areaId), 'حوزهٔ وظیفه');
    need(!t.goalId || goalIds.has(t.goalId), 'هدف وظیفه');
  }
  for (const k of Object.keys(out.logs)) need(activityIds.has(k.split('|')[0]), 'فعالیتِ سابقه');
  if (out.timer) need(activityIds.has(out.timer.actId), 'فعالیتِ تایمر');
  return out;
}
const makeBackup = (db, now = new Date()) => JSON.stringify({ app: 'MY LIFE', schemaVersion: SCHEMA, exportedAt: now.toISOString(), data: db }, null, 1);
function readBackup(text) {
  let j;
  try { j = JSON.parse(text); } catch (e) { fail('این فایل JSON معتبر نیست.'); }
  need(j && j.app === 'MY LIFE' && j.data, 'پشتیبان MY LIFE نیست');
  return { data: clean(j.data), exportedAt: String(j.exportedAt || '') };
}

const L = { SCHEMA, add, diff, localISO, dow, weekStart, jal, fromJal, monthStart, nextMonth, prevMonth, sched, isLive, isPaused, isScheduled,
  changeSchedule, dayWork, streak, sleepMins, setSleep, sleepStats, setStart, toNumber, getLog, setLog, weekProgress, stats, performance, children, progress, percent, subtree, isOverdue, empty, clean, makeBackup, readBackup };
if (typeof module !== 'undefined') module.exports = L; else root.L = L;
})(this);
