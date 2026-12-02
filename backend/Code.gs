/**
 * مصاريف البيت — Backend (Google Apps Script + Google Sheets)
 *
 * الإعداد مرة واحدة:
 *   1) افتح Google Sheet جديد ← Extensions ← Apps Script ← الصق الملف ده كله.
 *   2) شغّل الدالة setup() مرة واحدة (هتطلب صلاحيات — وافق).
 *   3) املأ تبويب Config في الشيت (الإيميلات + CLIENT_ID).
 *   4) Deploy ← New deployment ← Web app
 *        Execute as: Me      |      Who has access: Anyone
 *   5) انسخ رابط الـ Web app وحطه في app/config.js
 *
 * الأمان: كل طلب لازم يكون معاه session token صادر بعد التحقق من تسجيل دخول جوجل،
 * والإيميل لازم يكون واحد من الإيميلين المكتوبين في Config.
 */

const SHEET_TX = 'Transactions';
const SHEET_MAIDS = 'Maids';
const SHEET_CONFIG = 'Config';

const TX_COLS = ['id', 'type', 'date', 'amount', 'category', 'method', 'note', 'by', 'maidId', 'period', 'createdAt', 'updatedAt'];
const MAID_COLS = ['id', 'name', 'mode', 'salary', 'cycleDays', 'payDay', 'lastPaid', 'firstPeriod'];

const SESSION_DAYS = 180;

// مين يقدر يسجل إيه
const ALLOWED_TYPES = {
  husband: ['handover', 'mine', 'maid'],
  wife: ['wife']
};
const METHODS = {
  handover: ['cash', 'bank', 'instapay'],
  wife: ['cash', 'fromHusband'],
  mine: ['cash', 'visa', 'bank', 'instapay'],
  maid: ['bank', 'cash', 'instapay']
};

const DEFAULT_CATEGORIES = 'سوبر ماركت,خضار وفاكهة,لحوم وفراخ,فواتير,أطفال,صيدلية,صيانة,أخرى';

/* ------------------------------------------------------------------ */
/* Setup                                                               */
/* ------------------------------------------------------------------ */

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  const tx = ensureSheet_(ss, SHEET_TX, TX_COLS);
  // نخلي الأعمدة النصية نص صريح عشان الشيت ميحوّلش التواريخ لأرقام
  ['A', 'B', 'C', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'].forEach(function (c) {
    tx.getRange(c + ':' + c).setNumberFormat('@');
  });

  const maids = ensureSheet_(ss, SHEET_MAIDS, MAID_COLS);
  ['A', 'B', 'C', 'G', 'H'].forEach(function (c) { maids.getRange(c + ':' + c).setNumberFormat('@'); });
  if (maids.getLastRow() < 2) {
    const thisMonth = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM');
    maids.getRange(2, 1, 2, MAID_COLS.length).setValues([
      ['m1', 'الشغالة الأولى', 'cycle', 9500, 26, '', '', ''],
      ['m2', 'الشغالة الثانية', 'monthly', 2000, '', 10, '', thisMonth]
    ]);
  }

  const cfg = ensureSheet_(ss, SHEET_CONFIG, ['key', 'value']);
  cfg.getRange('A:B').setNumberFormat('@');
  const existing = readConfig_();
  const defaults = [
    ['HUSBAND_EMAIL', ''],
    ['HUSBAND_NAME', 'الزوج'],
    ['WIFE_EMAIL', ''],
    ['WIFE_NAME', 'الزوجة'],
    ['CLIENT_ID', ''],
    ['CATEGORIES', DEFAULT_CATEGORIES]
  ];
  defaults.forEach(function (kv) {
    if (!(kv[0] in existing)) cfg.appendRow(kv);
  });

  const s1 = ss.getSheetByName('Sheet1') || ss.getSheetByName('ورقة1');
  if (s1 && s1.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s1);
}

function ensureSheet_(ss, name, cols) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

/* ------------------------------------------------------------------ */
/* HTTP                                                                */
/* ------------------------------------------------------------------ */

function doGet() {
  return json_({ ok: true, app: 'household-expenses' });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'bad_request' });
  }
  try {
    const res = route_(req);
    res.ok = true;
    return json_(res);
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function route_(req) {
  if (req.action === 'login') return login_(req.idToken);

  const user = auth_(req.token);
  switch (req.action) {
    case 'data': return getData_(user);
    case 'save': return withLock_(function () { saveTx_(user, req.tx); return getData_(user); });
    case 'delete': return withLock_(function () { deleteTx_(user, req.id); return getData_(user); });
    case 'saveMaid': return withLock_(function () { saveMaid_(user, req.maid); return getData_(user); });
    case 'saveCategories': return withLock_(function () { saveCategories_(user, req.categories); return getData_(user); });
    case 'logout':
      PropertiesService.getScriptProperties().deleteProperty('S_' + req.token);
      return {};
    default: throw new Error('unknown_action');
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

function login_(idToken) {
  if (!idToken) throw new Error('auth');
  const cfg = readConfig_();
  const resp = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) throw new Error('auth');
  const info = JSON.parse(resp.getContentText());
  if (info.aud !== cfg.CLIENT_ID) throw new Error('auth');
  if (String(info.email_verified) !== 'true') throw new Error('auth');

  const email = String(info.email || '').toLowerCase();
  const role = roleForEmail_(email, cfg);
  if (!role) throw new Error('not_allowed');

  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  const exp = Date.now() + SESSION_DAYS * 86400000;
  const props = PropertiesService.getScriptProperties();
  props.setProperty('S_' + token, JSON.stringify({ email: email, exp: exp }));
  cleanupSessions_(props);

  return { token: token };
}

function auth_(token) {
  if (!token) throw new Error('auth');
  const raw = PropertiesService.getScriptProperties().getProperty('S_' + token);
  if (!raw) throw new Error('auth');
  const s = JSON.parse(raw);
  if (s.exp < Date.now()) throw new Error('auth');
  const cfg = readConfig_();
  const role = roleForEmail_(s.email, cfg);
  if (!role) throw new Error('not_allowed');
  return { email: s.email, role: role };
}

function roleForEmail_(email, cfg) {
  if (email && email === String(cfg.HUSBAND_EMAIL || '').trim().toLowerCase()) return 'husband';
  if (email && email === String(cfg.WIFE_EMAIL || '').trim().toLowerCase()) return 'wife';
  return null;
}

function cleanupSessions_(props) {
  const all = props.getProperties();
  const now = Date.now();
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('S_') !== 0) return;
    try { if (JSON.parse(all[k]).exp < now) props.deleteProperty(k); } catch (e) { props.deleteProperty(k); }
  });
}

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

function getData_(user) {
  const cfg = readConfig_();
  return {
    me: user.role,
    names: { husband: cfg.HUSBAND_NAME || 'الزوج', wife: cfg.WIFE_NAME || 'الزوجة' },
    categories: String(cfg.CATEGORIES || DEFAULT_CATEGORIES).split(',').map(function (s) { return s.trim(); }).filter(String),
    tx: readRows_(SHEET_TX, TX_COLS).map(function (r) { r.amount = Number(r.amount) || 0; return r; }),
    maids: readRows_(SHEET_MAIDS, MAID_COLS).map(function (m) {
      m.salary = Number(m.salary) || 0;
      m.cycleDays = Number(m.cycleDays) || 26;
      m.payDay = Number(m.payDay) || 10;
      return m;
    })
  };
}

function saveTx_(user, t) {
  if (!t) throw new Error('bad_request');
  const sh = sheet_(SHEET_TX);
  const now = new Date().toISOString();

  const clean = {
    date: String(t.date || ''),
    amount: Number(t.amount),
    category: String(t.category || '').slice(0, 60),
    method: String(t.method || ''),
    note: String(t.note || '').slice(0, 300),
    maidId: String(t.maidId || ''),
    period: String(t.period || '')
  };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean.date)) throw new Error('invalid_date');
  if (!(clean.amount > 0) || clean.amount > 10000000) throw new Error('invalid_amount');
  if (clean.period && !/^\d{4}-\d{2}$/.test(clean.period)) throw new Error('invalid_period');

  if (t.id) {
    const rowIdx = findRow_(sh, t.id);
    if (rowIdx < 0) throw new Error('not_found');
    const row = sh.getRange(rowIdx, 1, 1, TX_COLS.length).getValues()[0];
    const existing = toObj_(row, TX_COLS);
    if (existing.by !== user.role) throw new Error('forbidden');
    validateMethod_(existing.type, clean.method);
    const updated = Object.assign(existing, clean, { updatedAt: now });
    sh.getRange(rowIdx, 1, 1, TX_COLS.length).setValues([toRow_(updated, TX_COLS)]);
  } else {
    const type = String(t.type || '');
    if ((ALLOWED_TYPES[user.role] || []).indexOf(type) < 0) throw new Error('forbidden');
    validateMethod_(type, clean.method);
    if (type === 'maid' && !clean.maidId) throw new Error('bad_request');
    const rec = Object.assign({
      id: Utilities.getUuid().slice(0, 12),
      type: type,
      by: user.role,
      createdAt: now,
      updatedAt: now
    }, clean);
    sh.appendRow(toRow_(rec, TX_COLS));
  }
}

function validateMethod_(type, method) {
  if ((METHODS[type] || []).indexOf(method) < 0) throw new Error('invalid_method');
}

function deleteTx_(user, id) {
  const sh = sheet_(SHEET_TX);
  const rowIdx = findRow_(sh, id);
  if (rowIdx < 0) return;
  const by = sh.getRange(rowIdx, TX_COLS.indexOf('by') + 1).getValue();
  if (by !== user.role) throw new Error('forbidden');
  sh.deleteRow(rowIdx);
}

function saveMaid_(user, m) {
  if (user.role !== 'husband') throw new Error('forbidden');
  const sh = sheet_(SHEET_MAIDS);
  const rowIdx = findRow_(sh, m && m.id);
  if (rowIdx < 0) throw new Error('not_found');
  const row = toObj_(sh.getRange(rowIdx, 1, 1, MAID_COLS.length).getValues()[0], MAID_COLS);
  if (m.name) row.name = String(m.name).slice(0, 40);
  if (Number(m.salary) > 0) row.salary = Number(m.salary);
  if (Number(m.cycleDays) > 0) row.cycleDays = Number(m.cycleDays);
  if (Number(m.payDay) >= 1 && Number(m.payDay) <= 31) row.payDay = Number(m.payDay);
  if (m.lastPaid === '' || /^\d{4}-\d{2}-\d{2}$/.test(m.lastPaid || '')) row.lastPaid = m.lastPaid;
  if (/^\d{4}-\d{2}$/.test(m.firstPeriod || '')) row.firstPeriod = m.firstPeriod;
  sh.getRange(rowIdx, 1, 1, MAID_COLS.length).setValues([toRow_(row, MAID_COLS)]);
}

function saveCategories_(user, cats) {
  if (user.role !== 'husband') throw new Error('forbidden');
  const list = (cats || []).map(function (s) { return String(s).replace(/,/g, ' ').trim(); }).filter(String).slice(0, 30);
  if (!list.length) throw new Error('bad_request');
  setConfig_('CATEGORIES', list.join(','));
}

/* ------------------------------------------------------------------ */
/* Sheet helpers                                                       */
/* ------------------------------------------------------------------ */

function sheet_(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('setup_required');
  return sh;
}

function tz_() {
  return SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone() || 'Africa/Cairo';
}

function readRows_(name, cols) {
  const sh = sheet_(name);
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, cols.length).getValues()
    .filter(function (r) { return r[0] !== ''; })
    .map(function (r) { return toObj_(r, cols); });
}

function toObj_(row, cols) {
  const o = {};
  cols.forEach(function (c, i) {
    let v = row[i];
    if (v instanceof Date) {
      v = Utilities.formatDate(v, tz_(), c === 'period' || c === 'firstPeriod' ? 'yyyy-MM' : 'yyyy-MM-dd');
    }
    o[c] = v;
  });
  return o;
}

function toRow_(obj, cols) {
  return cols.map(function (c) { return obj[c] === undefined || obj[c] === null ? '' : obj[c]; });
}

function findRow_(sh, id) {
  if (!id) return -1;
  const n = sh.getLastRow() - 1;
  if (n < 1) return -1;
  const ids = sh.getRange(2, 1, n, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return -1;
}

function readConfig_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_CONFIG);
  const out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) {
    if (r[0]) out[String(r[0]).trim()] = String(r[1]).trim();
  });
  return out;
}

function setConfig_(key, value) {
  const sh = sheet_(SHEET_CONFIG);
  const n = sh.getLastRow() - 1;
  const keys = n > 0 ? sh.getRange(2, 1, n, 1).getValues() : [];
  for (let i = 0; i < keys.length; i++) {
    if (String(keys[i][0]).trim() === key) { sh.getRange(i + 2, 2).setValue(value); return; }
  }
  sh.appendRow([key, value]);
}
