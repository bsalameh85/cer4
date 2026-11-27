/*****************************************************************
 *  Code.gs — الواجهة الخلفية لنظام الشهادات (Google Apps Script)
 *  Script ID : 1QUXPcjLuVtpB8d9aHkBgue3pYjP8RNAiCjeiEui1ygNLwXbNTxTqVF7-
 *  الإعدادات أدناه هي الوحيدة التي تحتاج تعديلاً.
 *****************************************************************/
var VERSION = 'v3-diag';

var CONFIG = {
  ADMIN_TOKEN: 'Basem@madba85', // نفس الرمز موجود في index.html
  DRIVE_FOLDER_ID: '1abllryPMXzoMz21kR2lX5mOIe6Eaa_Wq', // مجلد الشهادات في Drive
  SPREADSHEET_ID: '1ym7iGiJqUFixI0XEDMeqUxlppRIhUXo9QKh5YCMS30M' // ملف Google Sheet: شهادات ادارة وت
};

var SHEETS = {
  Courses:      ['id', 'name', 'createdAt'],
  Trainees:     ['courseId', 'idNumber', 'traineeName'],
  Certificates: ['id', 'idNumber', 'traineeName', 'courseId', 'courseName', 'date', 'notes',
                 'fileName', 'fileType', 'driveFileId', 'fileUrl', 'uploadDate']
};

/* ---------- نقاط الدخول ---------- */
function doGet(e) {
  try {
    var a = e.parameter.action;
    var PUBLIC = (a === 'ping' || a === 'getCertificate');
    if (!PUBLIC && !tokenOk(e.parameter.token)) return out({ status: 'error', message: 'غير مصرح' });
    if (a === 'ping') return out({ status: 'success', message: 'pong', version: VERSION,
      tokenLength: String(CONFIG.ADMIN_TOKEN).length,
      isDefaultToken: String(CONFIG.ADMIN_TOKEN) === 'CHANGE-ME-2026',
      receivedLength: String(e.parameter.token || '').length });
    if (a === 'getCourses') return out({ status: 'success', courses: getCourses() });
    if (a === 'getAllCertificates') return out({ status: 'success', certificates: rows('Certificates') });
    if (a === 'getCertificate') {
      var id = String(e.parameter.id || '').trim();
      if (!id) return out({ status: 'success', certificates: [] });
      return out({ status: 'success', certificates: rows('Certificates').filter(function (c) { return String(c.idNumber) === id; })
        .map(function (c) { return { id: c.id, traineeName: c.traineeName, courseName: c.courseName, date: c.date, fileType: c.fileType, driveFileId: c.driveFileId, fileUrl: c.fileUrl }; }) });
    }
    return out({ status: 'error', message: 'إجراء غير معروف' });
  } catch (err) { return out({ status: 'error', message: String(err) }); }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var d = JSON.parse(e.postData.contents);
    if (!tokenOk(d.token)) return out({ status: 'error', message: 'غير مصرح' });
    switch (d.action) {
      case 'addCourse':     return out(addCourse(d));
      case 'updateCourse':  return out(updateCourse(d));
      case 'deleteCourse':  return out(deleteCourse(d));
      case 'saveCourses':   return out(saveCourses(d));
      case 'addTrainees':   return out(addTrainees(d));
      case 'removeTrainee': return out(removeTrainee(d));
      case 'startUpload':   return out(startUpload(d));
      case 'uploadChunk':   return out(uploadChunk(d));
      case 'finishUpload':  return out(finishUpload(d));
      case 'updateCert':    return out(updateCert(d));
      case 'deleteCert':    return out(deleteCert(d));
    }
    return out({ status: 'error', message: 'إجراء غير معروف' });
  } catch (err) {
    return out({ status: 'error', message: String(err) });
  } finally { lock.releaseLock(); }
}

function tokenOk(t) { return String(t || '').trim() === String(CONFIG.ADMIN_TOKEN).trim(); }

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Google Sheet ---------- */
function ss() {
  return CONFIG.SPREADSHEET_ID ? SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}
function sheet(name) {
  var book = ss(), sh = book.getSheetByName(name);
  if (!sh) {
    sh = book.insertSheet(name);
    sh.appendRow(SHEETS[name]);
    sh.setFrozenRows(1);
    sh.getRange('A:L').setNumberFormat('@'); // حفظ أرقام الهوية كنص
  }
  return sh;
}
function rows(name) {
  var v = sheet(name).getDataRange().getValues(), h = SHEETS[name], res = [];
  for (var i = 1; i < v.length; i++) {
    var o = {};
    h.forEach(function (k, j) { o[k] = v[i][j] === undefined ? '' : String(v[i][j]); });
    res.push(o);
  }
  return res;
}
function writeAll(name, list) {
  var sh = sheet(name), h = SHEETS[name];
  sh.clearContents();
  var data = [h].concat(list.map(function (o) { return h.map(function (k) { return o[k] === undefined ? '' : String(o[k]); }); }));
  sh.getRange(1, 1, data.length, h.length).setNumberFormat('@').setValues(data);
}
function appendRows(name, list) {
  if (!list.length) return;
  var sh = sheet(name), h = SHEETS[name];
  var data = list.map(function (o) { return h.map(function (k) { return o[k] === undefined ? '' : String(o[k]); }); });
  sh.getRange(sh.getLastRow() + 1, 1, data.length, h.length).setNumberFormat('@').setValues(data);
}

/* ---------- الدورات والمتدربون ---------- */
function getCourses() {
  var tr = rows('Trainees');
  return rows('Courses').map(function (c) {
    c.trainees = tr.filter(function (t) { return t.courseId === c.id; })
                   .map(function (t) { return { idNumber: t.idNumber, traineeName: t.traineeName }; });
    return c;
  });
}
function addCourse(d) {
  appendRows('Courses', [{ id: d.id, name: d.name, createdAt: d.createdAt }]);
  addTrainees({ courseId: d.id, trainees: d.trainees || [] });
  return { status: 'success' };
}
function updateCourse(d) {
  var list = rows('Courses');
  list.forEach(function (c) { if (c.id === d.id) c.name = d.name; });
  writeAll('Courses', list);
  var certs = rows('Certificates');
  certs.forEach(function (c) { if (c.courseId === d.id) c.courseName = d.name; });
  writeAll('Certificates', certs);
  return { status: 'success' };
}
function deleteCourse(d) {
  writeAll('Courses', rows('Courses').filter(function (c) { return c.id !== d.id; }));
  writeAll('Trainees', rows('Trainees').filter(function (t) { return t.courseId !== d.id; }));
  return { status: 'success' };
}
function saveCourses(d) {
  var cs = [], ts = [];
  (d.courses || []).forEach(function (c) {
    cs.push({ id: c.id, name: c.name, createdAt: c.createdAt });
    (c.trainees || []).forEach(function (t) { ts.push({ courseId: c.id, idNumber: t.idNumber, traineeName: t.traineeName }); });
  });
  writeAll('Courses', cs); writeAll('Trainees', ts);
  return { status: 'success' };
}
function addTrainees(d) {
  var ex = rows('Trainees').filter(function (t) { return t.courseId === d.courseId; })
                           .map(function (t) { return t.idNumber; });
  var add = (d.trainees || []).filter(function (t) { return ex.indexOf(String(t.idNumber)) === -1; })
                              .map(function (t) { return { courseId: d.courseId, idNumber: t.idNumber, traineeName: t.traineeName }; });
  appendRows('Trainees', add);
  return { status: 'success', added: add.length };
}
function removeTrainee(d) {
  writeAll('Trainees', rows('Trainees').filter(function (t) {
    return !(t.courseId === d.courseId && t.idNumber === String(d.idNumber));
  }));
  return { status: 'success' };
}

/* ---------- رفع الشهادات إلى Google Drive ---------- */
function folder() { return DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID); }
function props() { return PropertiesService.getScriptProperties(); }

function startUpload(d) {
  var uid = 'up_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
  props().setProperty(uid, JSON.stringify(d));
  return { status: 'success', uploadId: uid };
}
function uploadChunk(d) {
  var raw = props().getProperty(d.uploadId);
  if (!raw) return { status: 'error', message: 'جلسة رفع غير موجودة' };
  var m = JSON.parse(raw);
  m.chunkIds = m.chunkIds || {};
  var f = folder().createFile('.tmp_' + d.uploadId + '_' + d.chunkIndex, d.chunkData, MimeType.PLAIN_TEXT);
  m.chunkIds[d.chunkIndex] = f.getId();   // نحفظ المعرّف لنتجنب البحث بالاسم
  props().setProperty(d.uploadId, JSON.stringify(m));
  return { status: 'success' };
}
function finishUpload(d) {
  var raw = props().getProperty(d.uploadId);
  if (!raw) return { status: 'error', message: 'جلسة رفع غير موجودة' };
  var m = JSON.parse(raw), ids = m.chunkIds || {}, bytes = [], temps = [];
  for (var i = 0; i < m.totalChunks; i++) {
    if (!ids[i]) return { status: 'error', message: 'جزء مفقود رقم ' + i + ' [v2] المحفوظ: ' + Object.keys(ids).join(',') };
    var t = DriveApp.getFileById(ids[i]); temps.push(t);
    bytes = bytes.concat(Utilities.base64Decode(t.getBlob().getDataAsString()));
  }
  var blob = Utilities.newBlob(bytes, m.fileType || 'application/octet-stream', m.fileName);
  var file = folder().createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  temps.forEach(function (t) { t.setTrashed(true); });
  props().deleteProperty(d.uploadId);

  var cert = {
    id: 'cert_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
    idNumber: m.idNumber, traineeName: m.traineeName, courseId: m.courseId, courseName: m.courseName,
    date: m.date, notes: m.notes, fileName: m.fileName, fileType: m.fileType,
    driveFileId: file.getId(), fileUrl: 'https://drive.google.com/file/d/' + file.getId() + '/view',
    uploadDate: new Date().toISOString()
  };
  appendRows('Certificates', [cert]);
  return { status: 'success', certificate: cert };
}

/* شغّلها يدويًا مرة واحدة لتنظيف بقايا محاولات الرفع الفاشلة */
function cleanupTemp() {
  var it = folder().searchFiles("title contains '.tmp_up_'"), n = 0;
  while (it.hasNext()) { it.next().setTrashed(true); n++; }
  var all = props().getProperties();
  Object.keys(all).forEach(function (k) { if (k.indexOf('up_') === 0) props().deleteProperty(k); });
  Logger.log('حُذف ' + n + ' ملف مؤقت');
}

/* ---------- تعديل/حذف الشهادات ---------- */
function updateCert(d) {
  var list = rows('Certificates');
  list.forEach(function (c) {
    if (c.id === d.id) {
      c.idNumber = d.idNumber; c.traineeName = d.traineeName; c.courseId = d.courseId;
      c.courseName = d.courseName; c.date = d.date; c.notes = d.notes;
    }
  });
  writeAll('Certificates', list);
  return { status: 'success' };
}
function deleteCert(d) {
  var list = rows('Certificates');
  list.forEach(function (c) {
    if (c.id === d.id && c.driveFileId) { try { DriveApp.getFileById(c.driveFileId).setTrashed(true); } catch (e) {} }
  });
  writeAll('Certificates', list.filter(function (c) { return c.id !== d.id; }));
  return { status: 'success' };
}

/* شغّل هذه الدالة مرة واحدة يدويًا لمنح صلاحيات القراءة والكتابة */
function authorize() {
  Logger.log('الشيت: ' + ss().getName());
  Logger.log('المجلد: ' + folder().getName());
  var f = folder().createFile('.tmp_auth_test', 'ok', MimeType.PLAIN_TEXT);   // يتطلب صلاحية الكتابة
  f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  f.setTrashed(true);
  Logger.log('تمت الكتابة والمشاركة والحذف بنجاح - الصلاحيات كاملة');
}
