// Household expenses - Google Apps Script backend. See apps-script/SETUP.md

// The Google Sheet that holds the data (works even if this script is not bound to it).
const SPREADSHEET_ID = '180RXP8Y2ecl7pk1H3ijZuQVfqFlbOojGg0Q-ck7gnos';

function ss_() {
  return SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}

const SHEET_TX = 'Transactions';
const SHEET_MAIDS = 'Maids';
const SHEET_CONFIG = 'Config';

const TX_COLS = ['id', 'type', 'date', 'amount', 'category', 'method', 'note', 'by', 'maidId', 'period', 'createdAt', 'updatedAt', 'receipt'];
const MAID_COLS = ['id', 'name', 'mode', 'salary', 'cycleDays', 'payDay', 'lastPaid', 'firstPeriod'];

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

const DEFAULT_CATEGORIES = '\u0633\u0648\u0628\u0631 \u0645\u0627\u0631\u0643\u062a,\u062e\u0636\u0627\u0631 \u0648\u0641\u0627\u0643\u0647\u0629,\u0644\u062d\u0648\u0645 \u0648\u0641\u0631\u0627\u062e,\u0641\u0648\u0627\u062a\u064a\u0631,\u0623\u0637\u0641\u0627\u0644,\u0635\u064a\u062f\u0644\u064a\u0629,\u0635\u064a\u0627\u0646\u0629,\u0623\u062e\u0631\u0649';

// Setup

function setup() {
  const ss = ss_();

  const tx = ensureSheet_(ss, SHEET_TX, TX_COLS);
  if (tx.getRange(1, TX_COLS.length).getValue() !== 'receipt') tx.getRange(1, TX_COLS.length).setValue('receipt').setFontWeight('bold');
  ['A', 'B', 'C', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M'].forEach(function (c) {
    tx.getRange(c + ':' + c).setNumberFormat('@');
  });

  const maids = ensureSheet_(ss, SHEET_MAIDS, MAID_COLS);
  ['A', 'B', 'C', 'G', 'H'].forEach(function (c) { maids.getRange(c + ':' + c).setNumberFormat('@'); });
  if (maids.getLastRow() < 2) {
    const thisMonth = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM');
    maids.getRange(2, 1, 2, MAID_COLS.length).setValues([
      ['m1', '\u0627\u0644\u0634\u063a\u0627\u0644\u0629 \u0627\u0644\u0623\u0648\u0644\u0649', 'cycle', 9500, 26, '', '', ''],
      ['m2', '\u0627\u0644\u0634\u063a\u0627\u0644\u0629 \u0627\u0644\u062b\u0627\u0646\u064a\u0629', 'monthly', 2000, '', 10, '', thisMonth]
    ]);
  }

  const cfg = ensureSheet_(ss, SHEET_CONFIG, ['key', 'value']);
  cfg.getRange('A:B').setNumberFormat('@');
  const existing = readConfig_();
  const defaults = [
    ['HUSBAND_EMAIL', Session.getEffectiveUser().getEmail()],
    ['HUSBAND_NAME', '\u0627\u0644\u0632\u0648\u062c'],
    ['WIFE_EMAIL', ''],
    ['WIFE_NAME', '\u0627\u0644\u0632\u0648\u062c\u0629'],
    ['CATEGORIES', DEFAULT_CATEGORIES],
    ['HUSBAND_KEY', newKey_()],
    ['WIFE_KEY', newKey_()]
  ];
  defaults.forEach(function (kv) {
    if (!(kv[0] in existing)) cfg.appendRow(kv);
  });

  [cfg, maids].forEach(function (sh) {
    if (!sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) {
      const p = sh.protect().setDescription('owner only');
      p.removeEditors(p.getEditors());
      if (p.canDomainEdit()) p.setDomainEdit(false);
    }
  });

  receiptsFolder_();

  const s1 = ss.getSheetByName('Sheet1') || ss.getSheetByName('\u0648\u0631\u0642\u06291');
  if (s1 && s1.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s1);
}

function newKey_() {
  return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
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

// Web app

function doGet(e) {
  const key = String((e && e.parameter && e.parameter.k) || '');
  const t = HtmlService.createTemplateFromFile('Index');
  let boot;
  try {
    boot = getData_(currentUser_(key));
    boot.ok = true;
  } catch (err) {
    boot = { ok: false, error: String(err && err.message || err) };
  }
  t.boot = JSON.stringify(boot).replace(/</g, '\\u003c');
  t.key = JSON.stringify(key).replace(/</g, '\\u003c');
  return t.evaluate()
    .setTitle('\u0645\u0635\u0627\u0631\u064a\u0641 \u0627\u0644\u0628\u064a\u062a')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .addMetaTag('mobile-web-app-capable', 'yes')
    .addMetaTag('apple-mobile-web-app-capable', 'yes');
}

function api(reqText) {
  try {
    const req = JSON.parse(reqText);
    const res = route_(req);
    res.ok = true;
    return JSON.stringify(res);
  } catch (err) {
    return JSON.stringify({ ok: false, error: String(err && err.message || err) });
  }
}

function route_(req) {
  const user = currentUser_(String(req.key || ''));
  switch (req.action) {
    case 'data': return getData_(user);
    case 'save': return withLock_(function () { saveTx_(user, req.tx); return getData_(user); });
    case 'delete': return withLock_(function () { deleteTx_(user, req.id); return getData_(user); });
    case 'saveMaid': return withLock_(function () { saveMaid_(user, req.maid); return getData_(user); });
    case 'scan': return scanReceipt_(user, req);
    case 'receipt': return getReceipt_(String(req.id || ''));
    case 'saveCategories': return withLock_(function () { saveCategories_(user, req.categories); return getData_(user); });
    default: throw new Error('unknown_action');
  }
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}

// Auth

// Each person opens a personal link ending in ?k=KEY (keys live in the Config tab).
// If there is no key, fall back to the signed-in Google account.
function currentUser_(key) {
  const cfg = readConfig_();
  if (key && key.length >= 16) {
    if (key === String(cfg.HUSBAND_KEY || '').trim()) return { email: '', role: 'husband' };
    if (key === String(cfg.WIFE_KEY || '').trim()) return { email: '', role: 'wife' };
    throw new Error('bad_key');
  }
  let email = '';
  try { email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase(); } catch (err) { email = ''; }
  if (!email) throw new Error('no_email');
  let role = null;
  if (email === String(cfg.HUSBAND_EMAIL || '').trim().toLowerCase()) role = 'husband';
  else if (email === String(cfg.WIFE_EMAIL || '').trim().toLowerCase()) role = 'wife';
  if (!role) throw new Error('not_allowed');
  return { email: email, role: role };
}

// Data

function getData_(user) {
  const cfg = readConfig_();
  return {
    me: user.role,
    sheetUrl: ss_().getUrl(),
    names: { husband: cfg.HUSBAND_NAME || '\u0627\u0644\u0632\u0648\u062c', wife: cfg.WIFE_NAME || '\u0627\u0644\u0632\u0648\u062c\u0629' },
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
    period: String(t.period || ''),
    receipt: String(t.receipt || '')
  };
  if (clean.receipt && !/^[\w-]{10,80}$/.test(clean.receipt)) throw new Error('bad_request');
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

// Sheet helpers

function sheet_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('setup_required');
  return sh;
}

function tz_() {
  return ss_().getSpreadsheetTimeZone() || 'Africa/Cairo';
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
  const sh = ss_().getSheetByName(SHEET_CONFIG);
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

// Receipts: the photo is kept in a Drive folder and read by Gemini to suggest amount / category.
// One-time setup: Project Settings > Script Properties > add GEMINI_API_KEY (from aistudio.google.com).

function receiptsFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('RECEIPTS_FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (err) { props.deleteProperty('RECEIPTS_FOLDER_ID'); }
  }
  const folder = DriveApp.createFolder('\u0645\u0635\u0627\u0631\u064a\u0641 \u0627\u0644\u0628\u064a\u062a - \u0641\u0648\u0627\u062a\u064a\u0631');
  props.setProperty('RECEIPTS_FOLDER_ID', folder.getId());
  return folder;
}

function scanReceipt_(user, req) {
  const mime = String(req.mime || 'image/jpeg');
  const data = String(req.image || '');
  if (!/^image\/(jpeg|png|webp)$/.test(mime) || !data || data.length > 8000000) throw new Error('bad_image');

  const name = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd_HH-mm-ss') + '_' + user.role + '.jpg';
  const file = receiptsFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(data), mime, name));
  const out = { receipt: file.getId(), guess: null, aiError: '' };

  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!key) { out.aiError = 'no_ai_key'; return out; }
  try {
    out.guess = askGemini_(key, mime, data);
  } catch (err) {
    out.aiError = String(err && err.message || err).slice(0, 200);
  }
  return out;
}

function askGemini_(key, mime, data) {
  const cats = String(readConfig_().CATEGORIES || DEFAULT_CATEGORIES).split(',').map(function (c) { return c.trim(); }).filter(String);
  const today = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  const prompt = [
    'You read a photo of a purchase receipt / invoice from Egypt (usually Arabic, prices in EGP).',
    'Return ONLY a JSON object with these keys:',
    '"amount": the final total actually paid (number, no currency, use the grand total after discounts/VAT; convert Arabic-Indic digits),',
    '"date": the receipt date as YYYY-MM-DD, or "" if not visible (today is ' + today + '),',
    '"category": exactly one item copied from this list that best fits the purchase: ' + JSON.stringify(cats) + ',',
    '"note": a very short Arabic description, e.g. the store name and main items (max 60 characters).',
    'If the image is not a receipt, return {"amount":0,"date":"","category":"","note":""}.'
  ].join('\n');
  const model = PropertiesService.getScriptProperties().getProperty('GEMINI_MODEL') || 'gemini-flash-latest';
  const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-goog-api-key': key },
    muteHttpExceptions: true,
    payload: JSON.stringify({
      contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: data } }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json' }
    })
  });
  if (res.getResponseCode() !== 200) throw new Error('ai_http_' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 150));
  const body = JSON.parse(res.getContentText());
  const parts = (((body.candidates || [])[0] || {}).content || {}).parts || [];
  const text = parts.map(function (p) { return p.text || ''; }).join('').replace(/^```(json)?|```$/g, '').trim();
  const g = JSON.parse(text);
  const amount = Number(String(g.amount || 0).replace(/[^\d.]/g, ''));
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(g.date || '')) ? String(g.date) : '';
  const category = cats.indexOf(String(g.category || '').trim()) >= 0 ? String(g.category).trim() : '';
  return { amount: amount > 0 ? amount : 0, date: date, category: category, note: String(g.note || '').slice(0, 80) };
}

function getReceipt_(id) {
  if (!/^[\w-]{10,80}$/.test(id)) throw new Error('bad_request');
  const file = DriveApp.getFileById(id);
  const folderId = receiptsFolder_().getId();
  const parents = file.getParents();
  let inFolder = false;
  while (parents.hasNext()) if (parents.next().getId() === folderId) inFolder = true;
  if (!inFolder) throw new Error('forbidden');
  const blob = file.getBlob();
  return { mime: blob.getContentType(), image: Utilities.base64Encode(blob.getBytes()) };
}
