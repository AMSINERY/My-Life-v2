'use strict';
const assert = require('node:assert/strict');
const L = require('./logic.js');

// Historical report filters must use the schedule active on each historical date.
const db = L.empty();
const activity = { id: 'a1', name: 'تست', areaId: null, start: '2026-01-01', end: null, archivedOn: null,
  pauses: [], schedules: [
    { from: '2026-01-01', type: 'daily', days: [], n: 1 },
    { from: '2026-01-10', type: 'weekly', days: [], n: 3 }
  ] };
db.activities.push(activity);
L.setLog(db, 'a1', '2026-01-05', { status: 'done' });
L.setLog(db, 'a1', '2026-01-12', { status: 'done' });
assert.equal(L.stats(db, '2026-01-01', '2026-01-09', '2026-01-20', { type: 'daily' }).done, 1);
assert.equal(L.stats(db, '2026-01-01', '2026-01-09', '2026-01-20', { type: 'weekly' }).due, 0);
assert.equal(L.dayWork(db, '2026-01-05', '2026-01-20', { type: 'daily' }).activities.length, 1);
assert.equal(L.dayWork(db, '2026-01-05', '2026-01-20', { type: 'weekly' }).activities.length, 0);

// Backup round-trip and relational validation.
const backup = L.makeBackup(db);
assert.equal(L.readBackup(backup).data.activities.length, 1);
const broken = JSON.parse(backup);
broken.data.logs['missing|2026-01-05'] = { status: 'done', minutes: 0 };
assert.throws(() => L.readBackup(JSON.stringify(broken)), /فعالیتِ سابقه/);
const duplicate = JSON.parse(backup);
duplicate.data.activities.push({ ...duplicate.data.activities[0] });
assert.throws(() => L.readBackup(JSON.stringify(duplicate)), /شناسهٔ تکراری/);

// Jalali/Gregorian round trips over representative leap and month-boundary dates.
for (const date of ['2024-03-20', '2024-03-21', '2025-03-20', '2025-03-21', '2026-09-22', '2027-01-01']) {
  const j = L.jal(date);
  assert.equal(L.fromJal(j.y, j.m, j.d), date);
}
console.log('All MY LIFE logic tests passed.');
