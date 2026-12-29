// The Path Tracker - backend (Apps Script). No IDs, PINs or personal text live in this file.
// Script Properties hold: SHEET_ID, APP_PIN, JOB_PIN (and SESSION_SECRET, made automatically).
var APP_VERSION = '2026-12-29 v1.2';

var TABS = {
  Log:      ['Saved at', 'Date', 'Kind', 'Key', 'Value', 'Extra', 'Cid'],
  Items:    ['Key', 'Name', 'Tier', 'Chain', 'Order', 'Active', 'Kind'],
  Library:  ['Key', 'Tab', 'Group', 'Order', 'Title', 'Body'],
  Levels:   ['Key', 'Name', 'Days', 'Mandala', 'Order', 'Note'],
  Schedule: ['Minute', 'ItemKey', 'Label'],
  Job:      ['Saved at', 'Date', 'Type', 'A', 'B', 'C']
};
var TEXT_TABS = { Log: 1, Job: 1 };   // columns kept as plain text so dates and times stay as typed

function props_() { return PropertiesService.getScriptProperties(); }

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) { return out_({ ok: true, version: APP_VERSION }); }

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var a = req.action;
    if (a === 'auth') return out_(auth_(req.pin, req.job ? 'job' : 'app'));
    if (!tokenOk_(req.token, 't')) return out_({ ok: false, error: 'auth' });
    if (a === 'bootstrap') return out_(bootstrap_());
    if (a === 'events') return out_(appendEvents_(req.events || []));
    if (a === 'additem') return out_(addItem_(req.name));
    if (a === 'jobadd' || a === 'joblist') {
      if (!tokenOk_(req.jtoken, 'j')) return out_({ ok: false, error: 'jobauth' });
      return out_(a === 'jobadd' ? jobAdd_(req) : jobList_());
    }
    return out_({ ok: false, error: 'unknown action' });
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err) });
  }
}

// ---------- sign-in: PIN checked here, wrong tries lock for 15 minutes ----------
function auth_(pin, which) {
  var cache = CacheService.getScriptCache();
  if (cache.get('lock')) return { ok: false, error: 'Too many wrong tries. Please wait 15 minutes.' };
  var real = props_().getProperty(which === 'job' ? 'JOB_PIN' : 'APP_PIN');
  if (!real) return { ok: false, error: 'PIN is not set in Script Properties.' };
  if (String(pin).trim() === String(real).trim()) {
    cache.remove('fails');
    return { ok: true, token: makeToken_(which === 'job' ? 'j' : 't', which === 'job' ? 60 : 720) };
  }
  var f = Number(cache.get('fails') || 0) + 1;
  if (f >= 5) { cache.put('lock', '1', 900); cache.remove('fails'); }
  else cache.put('fails', String(f), 900);
  Utilities.sleep(700);
  return { ok: false, error: 'Wrong PIN.' };
}

function secret_() {
  var p = props_(), s = p.getProperty('SESSION_SECRET');
  if (s) return s;
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    s = p.getProperty('SESSION_SECRET');
    if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('SESSION_SECRET', s); }
  } finally { lock.releaseLock(); }
  return s;
}
function sign_(payload) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret_()));
}
function makeToken_(kind, minutes) {
  var payload = kind + '.' + (Date.now() + minutes * 60000);
  return payload + '.' + sign_(payload);
}
function tokenOk_(tok, kind) {
  if (!tok) return false;
  var p = String(tok).split('.');
  if (p.length !== 3 || p[0] !== kind) return false;
  if (Number(p[1]) < Date.now()) return false;
  return sign_(p[0] + '.' + p[1]) === p[2];
}

// ---------- sheet helpers ----------
function ss_() {
  var id = props_().getProperty('SHEET_ID');
  if (!id) throw new Error('SHEET_ID is missing in Script Properties');
  return SpreadsheetApp.openById(id);
}
// The raw record tab is called 'Log (raw)'. An older sheet that still says 'Log' keeps working.
function logSheet_(ss) {
  return ss.getSheetByName('Log (raw)') || tab_(ss, 'Log');
}
function tab_(ss, name) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    var h = TABS[name];
    if (TEXT_TABS[name]) sh.getRange(1, 1, sh.getMaxRows(), h.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function rows_(sh) {
  var n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, sh.getLastColumn()).getValues();
}
function today_() { return Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd'); }
function now_() { return Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss'); }

// ---------- read everything the page needs ----------
function bootstrap_() {
  var ss = ss_();
  Object.keys(TABS).forEach(function (n) { if (n === 'Log') logSheet_(ss); else tab_(ss, n); });
  var items = rows_(ss.getSheetByName('Items')).filter(function (r) { return r[0] !== ''; }).map(function (r) {
    return { key: String(r[0]), name: String(r[1]), tier: String(r[2]), chain: String(r[3]).toUpperCase() === 'Y',
             order: Number(r[4]) || 0, active: String(r[5]).toUpperCase() !== 'N', kind: String(r[6] || 'tick') };
  });
  var lib = rows_(ss.getSheetByName('Library')).filter(function (r) { return r[0] !== ''; }).map(function (r) {
    return { key: String(r[0]), tab: String(r[1]), group: String(r[2]), order: Number(r[3]) || 0, title: String(r[4]), body: String(r[5]) };
  });
  var levels = rows_(ss.getSheetByName('Levels')).filter(function (r) { return r[0] !== ''; }).map(function (r) {
    return { key: String(r[0]), name: String(r[1]), days: Number(r[2]) || 0, mandala: String(r[3]).toUpperCase() === 'Y', order: Number(r[4]) || 0, note: String(r[5]) };
  });
  var schedule = rows_(ss.getSheetByName('Schedule')).filter(function (r) { return r[0] !== ''; }).map(function (r) {
    return { minute: Number(r[0]), item: String(r[1]), label: String(r[2]) };
  });
  var cutoff = Utilities.formatDate(new Date(Date.now() - 400 * 86400000), 'Asia/Kolkata', 'yyyy-MM-dd');
  var log = [];
  rows_(logSheet_(ss)).forEach(function (r) {
    var d = String(r[1]);
    if (d >= cutoff) log.push([String(r[0]), d, String(r[2]), String(r[3]), String(r[4]), String(r[5])]);
  });
  return { ok: true, version: APP_VERSION, today: today_(), items: items, lib: lib, levels: levels, schedule: schedule, log: log };
}

// ---------- save entries (each tick, note, remark, number, Mandala step is one row) ----------
function appendEvents_(events) {
  if (!events.length) return { ok: true, saved: 0 };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = logSheet_(ss_());
    var last = sh.getLastRow();
    var seen = {};
    if (last >= 2) {
      var from = Math.max(2, last - 3000);
      sh.getRange(from, 7, last - from + 1, 1).getValues().forEach(function (r) { if (r[0]) seen[String(r[0])] = 1; });
    }
    var rows = [];
    events.forEach(function (e) {
      var cid = String(e.cid || '');
      if (cid && seen[cid]) return;
      seen[cid] = 1;
      rows.push([String(e.at || now_()), String(e.date || today_()), String(e.kind || ''), String(e.key || ''),
                 String(e.value == null ? '' : e.value), String(e.extra || ''), cid]);
    });
    if (rows.length) sh.getRange(last + 1, 1, rows.length, 7).setValues(rows);
    return { ok: true, saved: rows.length };
  } finally { lock.releaseLock(); }
}

function addItem_(name) {
  name = String(name || '').trim();
  if (!name) return { ok: false, error: 'No name' };
  var sh = tab_(ss_(), 'Items');
  var rows = rows_(sh), max = 0;
  rows.forEach(function (r) { max = Math.max(max, Number(r[4]) || 0); });
  var key = 'x' + Date.now().toString(36);
  sh.appendRow([key, name, 'Others', 'N', max + 1, 'Y', 'tick']);
  return { ok: true, item: { key: key, name: name, tier: 'Others', chain: false, order: max + 1, active: true, kind: 'tick' } };
}

// ---------- job notes (second PIN) ----------
function jobAdd_(req) {
  var sh = tab_(ss_(), 'Job');
  sh.appendRow([now_(), String(req.date || today_()), String(req.type || ''), String(req.a || ''), String(req.b || ''), String(req.c || '')]);
  return { ok: true };
}
function jobList_() {
  var list = rows_(tab_(ss_(), 'Job')).map(function (r) {
    return { at: String(r[0]), date: String(r[1]), type: String(r[2]), a: String(r[3]), b: String(r[4]), c: String(r[5]) };
  });
  return { ok: true, notes: list.reverse().slice(0, 300) };
}

// Run once by hand in the editor after SHEET_ID is set, to approve permissions.
function authorizeOnce() { ss_().getName(); }
