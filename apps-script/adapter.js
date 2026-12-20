/* ===================== Google Apps Script adapter =====================
   วิธีติดตั้งอยู่ใน README.md — หลังวางโค้ดนี้ ให้รันฟังก์ชัน setup() หนึ่งครั้ง */

var WRITE_ACTIONS = { submit: 1, startExam: 1, examEvent: 1, setStatus: 1, setScore: 1, setClasses: 1, syncClassroom: 1, setNumber: 1, setPref: 1, nbSave: 1, nbShare: 1, nbDelete: 1, lessonSave: 1 };
// Actions that need no lock: they only add rows with appendRow (atomic) or rewrite one existing row
// in place (rows never move or get deleted). Without a lock, 60 students can submit at the same second;
// with one, Apps Script serves them one by one and most time out (seen in a load test: 55 of 60 failed).
// nbSave with an id is the same; nbSave without an id appends a new notebook under the spreadsheet lock.
var LOCK_FREE = { submit: 1, startExam: 1, examEvent: 1, nbShare: 1, nbDelete: 1 };
var OWN_SHEET_ACTIONS = { nbSave: 1, setPref: 1 };

function doGet() {
  return json_({ ok: true, data: 'PyClass API พร้อมใช้งาน' });
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'คำขอไม่ถูกต้อง' });
  }
  var lock = null;
  if (WRITE_ACTIONS[req.action] && !LOCK_FREE[req.action] && !(req.action === 'nbSave' && req.id)) {
    // Notebook/pref writes touch only their own sheets, so they use the spreadsheet's lock and never
    // queue behind exercise submissions (which use the script lock).
    lock = OWN_SHEET_ACTIONS[req.action] ? (LockService.getDocumentLock() || LockService.getScriptLock()) : LockService.getScriptLock();
    if (!lock.tryLock(20000)) return json_({ ok: false, error: 'ระบบกำลังยุ่ง กำลังลองใหม่…', code: 'busy' });
  }
  try {
    return json_(core_().handle(req));
  } finally {
    if (lock) lock.releaseLock();
  }
}

/* รันครั้งแรกครั้งเดียว: สร้างชีตทั้งหมด ใส่หัวตาราง และใส่งานตัวอย่าง */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(PyClassCore.HEADERS).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    var head = PyClassCore.HEADERS[name];
    if (sh && sh.getLastColumn() > 0) {
      sheetDb_(ss).columns(name); // existing sheet: only add the new columns at the end
      return;
    }
    sh = sh || ss.insertSheet(name);
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#e8f0fe');
    sh.setFrozenRows(1);
    head.forEach(function (col, j) {
      if (PyClassCore.TEXT_COLUMNS.indexOf(col) >= 0) {
        sh.getRange(2, j + 1, sh.getMaxRows() - 1, 1).setNumberFormat('@').setWrap(true);
      }
    });
  });
  var blank = ss.getSheetByName('Sheet1') || ss.getSheetByName('ชีต1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
  PyClassCore.seed(sheetDb_(ss), { TEACHERS: Session.getActiveUser().getEmail() });
  getSecret_();
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function core_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return PyClassCore.create({
    db: sheetDb_(ss),
    now: function () { return Date.now(); },
    stamp: function (ms) { return new Date(ms); },
    uuid: function () { return Utilities.getUuid(); },
    signToken: signToken_,
    verifyToken: verifyToken_,
    verifyGoogle: verifyGoogle_,
    sheetUrl: ss.getUrl(),
    classroom: classroom_(),
  });
}

/* Google Classroom (Advanced Service "Classroom"). Returns null until the service is turned on,
   so the rest of PyClass keeps working without it. */
function classroom_() {
  if (typeof Classroom === 'undefined') return null;
  return {
    courses: function () {
      var out = [];
      var token;
      do {
        var r = Classroom.Courses.list({ teacherId: 'me', courseStates: ['ACTIVE'], pageSize: 100, pageToken: token });
        (r.courses || []).forEach(function (c) { out.push({ id: c.id, name: c.name, section: c.section || '' }); });
        token = r.nextPageToken;
      } while (token);
      return out;
    },
    students: function (courseId) {
      var out = [];
      var token;
      do {
        var r = Classroom.Courses.Students.list(courseId, { pageSize: 100, pageToken: token });
        (r.students || []).forEach(function (s) {
          var p = s.profile || {};
          out.push({ email: p.emailAddress || '', name: (p.name && p.name.fullName) || '' });
        });
        token = r.nextPageToken;
      } while (token);
      return out;
    },
  };
}

/* Each sheet: header in row 1, one object per row. Rows are read once per request. */
function sheetDb_(ss) {
  var cache = {}; // rows per sheet, kept up to date by every write in this request
  var heads = {}; // header per sheet
  // Sheets added in newer versions (Prefs, Notebooks) are created on first use.
  function sheet(name) {
    var sh = ss.getSheetByName(name);
    if (sh) return sh;
    var head = PyClassCore.HEADERS[name];
    if (!head) throw new Error('ไม่พบชีต ' + name + ' — ให้รันฟังก์ชัน setup() ก่อน');
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#e8f0fe');
    sh.setFrozenRows(1);
    head.forEach(function (c, j) {
      if (PyClassCore.TEXT_COLUMNS.indexOf(c) >= 0) sh.getRange(2, j + 1, sh.getMaxRows() - 1, 1).setNumberFormat('@');
    });
    return sh;
  }
  // Header of a sheet; columns added in newer versions are appended on first write, so old data stays.
  function header(sh, name) {
    if (heads[name]) return heads[name];
    var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
    var want = PyClassCore.HEADERS[name] || [];
    var missing = want.filter(function (c) { return head.indexOf(c) < 0; });
    if (missing.length) {
      var start = head.length + 1;
      sh.getRange(1, start, 1, missing.length).setValues([missing]).setFontWeight('bold').setBackground('#e8f0fe');
      missing.forEach(function (c, j) {
        if (PyClassCore.TEXT_COLUMNS.indexOf(c) >= 0) sh.getRange(2, start + j, sh.getMaxRows() - 1, 1).setNumberFormat('@');
      });
      head = head.concat(missing);
    }
    heads[name] = head;
    return head;
  }
  // Keep text that looks like a formula (=, +, -, @) as plain text
  function cell(v) {
    if (v === undefined || v === null) return '';
    if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
    return v;
  }
  return {
    columns: function (name) { return header(sheet(name), name); },
    // Rows whose column `col` equals `value` (case-insensitive), without reading the whole sheet.
    find: function (name, col, value) {
      var want = String(value).toLowerCase();
      if (cache[name]) return cache[name].filter(function (r) { return String(r[col]).toLowerCase() === want; });
      var sh = ss.getSheetByName(name);
      if (!sh) return [];
      var last = sh.getLastRow();
      if (last < 2 || !want) return [];
      var head = header(sh, name);
      var c = head.indexOf(col);
      if (c < 0) return [];
      var hits = sh.getRange(2, c + 1, last - 1, 1).createTextFinder(String(value)).matchEntireCell(true).matchCase(false).findAll();
      return hits.map(function (h) {
        var row = h.getRow();
        var vals = sh.getRange(row, 1, 1, head.length).getValues()[0];
        var obj = { _row: row };
        head.forEach(function (k, j) { if (k) obj[k] = vals[j]; });
        return obj;
      });
    },
    all: function (name) {
      if (cache[name]) return cache[name];
      // a sheet that is made on first write reads as empty until then (no sheet is made on a read)
      if ((name === 'Prefs' || name === 'Notebooks') && !ss.getSheetByName(name)) return (cache[name] = []);
      var sh = sheet(name);
      var values = sh.getDataRange().getValues();
      var head = values[0].map(function (h) { return String(h).trim(); });
      var rows = [];
      for (var i = 1; i < values.length; i++) {
        var row = values[i];
        if (row.every(function (v) { return v === ''; })) continue;
        var obj = { _row: i + 1 };
        head.forEach(function (h, j) { if (h) obj[h] = row[j]; });
        rows.push(obj);
      }
      cache[name] = rows;
      return rows;
    },
    // One row: appendRow is atomic, so concurrent requests never write over each other's row.
    append: function (name, obj) {
      var sh = sheet(name);
      var head = header(sh, name);
      sh.appendRow(head.map(function (h) { return cell(obj[h]); }));
      if (cache[name]) {
        var r = { _row: sh.getLastRow() };
        head.forEach(function (h) { r[h] = obj[h] === undefined || obj[h] === null ? '' : obj[h]; });
        cache[name].push(r);
      }
    },
    // Many rows in one write (much faster than one appendRow per row).
    appendMany: function (name, objs) {
      if (!objs.length) return;
      var sh = sheet(name);
      var head = header(sh, name);
      var start = sh.getLastRow() + 1;
      sh.getRange(start, 1, objs.length, head.length)
        .setValues(objs.map(function (o) { return head.map(function (h) { return cell(o[h]); }); }));
      if (cache[name]) {
        objs.forEach(function (o, i) {
          var r = { _row: start + i };
          head.forEach(function (h) { r[h] = o[h] === undefined || o[h] === null ? '' : o[h]; });
          cache[name].push(r);
        });
      }
    },
    update: function (name, row, patch) {
      var sh = sheet(name);
      var head = header(sh, name);
      var cols = Object.keys(patch).map(function (k) { return [head.indexOf(k), k]; }).filter(function (x) { return x[0] >= 0; });
      if (!cols.length) return;
      cols.sort(function (a, b) { return a[0] - b[0]; });
      var lo = cols[0][0];
      var hi = cols[cols.length - 1][0];
      if (hi - lo + 1 === cols.length) {
        // neighbouring columns: one write
        sh.getRange(row, lo + 1, 1, cols.length).setValues([cols.map(function (x) { return cell(patch[x[1]]); })]);
      } else {
        cols.forEach(function (x) { sh.getRange(row, x[0] + 1).setValue(cell(patch[x[1]])); });
      }
      if (cache[name]) {
        cache[name].forEach(function (r) {
          if (r._row === row) cols.forEach(function (x) { r[x[1]] = patch[x[1]]; });
        });
      }
    },
  };
}

function getSecret_() {
  var props = PropertiesService.getScriptProperties();
  var s = props.getProperty('TOKEN_SECRET');
  if (!s) {
    s = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('TOKEN_SECRET', s);
  }
  return s;
}

function signToken_(payload) {
  var body = Utilities.base64EncodeWebSafe(JSON.stringify(payload), Utilities.Charset.UTF_8);
  var sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(body, getSecret_()));
  return body + '.' + sig;
}

function verifyToken_(token) {
  var parts = String(token).split('.');
  if (parts.length !== 2) return null;
  var sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0], getSecret_()));
  if (sig !== parts[1]) return null;
  return JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString('UTF-8'));
}

function verifyGoogle_(idToken) {
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), {
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) return null;
  return JSON.parse(res.getContentText());
}
