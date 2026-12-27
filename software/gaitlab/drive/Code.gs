/**
 * GaitLab: קולט קובצי ניסוי ושומר אותם ב־Google Drive, במבנה תיקיות קבוע.
 * GaitLab: receives trial files and stores them in Google Drive in a fixed folder tree.
 *
 * רץ בחשבון של מי שפרס אותו. לא מוחק קבצים, לא משתף תיקיות ולא מחזיר תוכן של קבצים.
 * Runs as the person who deployed it. Never deletes, never shares, never returns file contents.
 *
 * לפני הפריסה: Services > + > Google Drive API (v3).
 * Before deploying: Services > + > Google Drive API (v3).
 */

// תיקיית צוות או Shared Drive: מדביקים כאן את מזהה התיקייה מהכתובת שלה. ריק = תיקייה חדשה באחסון שלך.
// Team folder or Shared Drive: paste the folder id from its address. Empty = a new folder in your Drive.
const FOLDER_ID = '';

const VERSION = 2;
const ROOT_NAME = 'GaitLab_Research';
const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder';
const props = PropertiesService.getScriptProperties();

/** מריצים פעם אחת אחרי הפריסה, ומעתיקים מהיומן את שורת החיבור. Run once, then copy the line from the log. */
function connectionLink() {
  if (!props.getProperty('KEY')) props.setProperty('KEY', Utilities.getUuid());
  root_();
  const url = (ScriptApp.getService().getUrl() || 'NOT DEPLOYED YET').replace(/\/dev$/, '/exec');
  console.log(url + '#' + props.getProperty('KEY'));
}

/** מחליף את המפתח, למשל כשמישהו עוזב את הצוות. כל המכשירים יצטרכו את השורה החדשה. */
function replaceKey() {
  props.setProperty('KEY', Utilities.getUuid());
  connectionLink();
}

function doGet() {
  return ContentService.createTextOutput('OK');
}

function doPost(e) {
  let answer;
  try {
    const q = JSON.parse(e.postData.contents);
    const key = props.getProperty('KEY');
    if (!key || q.key !== key) throw new Error('KEY');
    if (q.action === 'hello') answer = hello_();
    else if (q.action === 'start') answer = start_(q);
    else if (q.action === 'part') answer = send_(q, Utilities.base64Decode(q.data));
    else if (q.action === 'state') answer = send_(q, null);
    else if (q.action === 'check') answer = check_(q);
    else throw new Error('ACTION');
  } catch (err) {
    answer = { error: String(err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(answer)).setMimeType(ContentService.MimeType.JSON);
}

function hello_() {
  const root = drive_('get', API + '/' + root_() + '?fields=name,webViewLink,driveId&supportsAllDrives=true');
  return { version: VERSION, folder: root.name, url: root.webViewLink, shared_drive: !!root.driveId };
}

function drive_(method, url, body) {
  const options = { method: method, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true };
  if (body) {
    options.contentType = 'application/json; charset=UTF-8';
    options.payload = JSON.stringify(body);
  }
  const response = UrlFetchApp.fetch(url, options);
  if (response.getResponseCode() >= 300) throw new Error('Drive ' + response.getResponseCode() + ': ' + response.getContentText().slice(0, 300));
  return JSON.parse(response.getContentText());
}

function find_(parent, name, folder, fields) {
  const query = "'" + parent + "' in parents and trashed = false and name = '" + name.replace(/\\/g, '\\\\').replace(/'/g, "\\'") +
    "' and mimeType " + (folder ? '=' : '!=') + " '" + FOLDER + "'";
  return drive_('get', API + '?q=' + encodeURIComponent(query) + '&orderBy=createdTime&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=' +
    encodeURIComponent('files(' + (fields || 'id') + ')')).files[0];
}

function newFolder_(name, parent) {
  const body = { name: name, mimeType: FOLDER };
  if (parent) body.parents = [parent];
  return drive_('post', API + '?supportsAllDrives=true&fields=id', body).id;
}

function root_() {
  if (FOLDER_ID) return FOLDER_ID;
  const id = props.getProperty('ROOT2');
  if (id) {
    try {
      if (!drive_('get', API + '/' + id + '?fields=trashed&supportsAllDrives=true').trashed) return id;
    } catch (err) { /* the folder was deleted, make a new one */ }
  }
  const made = newFolder_(ROOT_NAME);
  props.setProperty('ROOT2', made);
  return made;
}

/** מוצא או יוצר נתיב כמו Subjects/S01/Session_001/Trial_001/Raw. */
function folder_(path) {
  const parts = String(path).split('/').filter(String);
  if (parts.length > 8 || parts.some(function (p) { return p === '..' || p === '.' || p.length > 80; })) throw new Error('PATH');
  const cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    let parent = root_();
    parts.forEach(function (name) {
      const key = 'f:' + parent + ':' + name;
      let id = cache.get(key);
      if (!id) {
        const found = find_(parent, name, true);
        id = found ? found.id : newFolder_(name, parent);
        cache.put(key, id, 600);
      }
      parent = id;
    });
    return parent;
  } finally {
    lock.releaseLock();
  }
}

function describe_(file) {
  return { file: file.id, size: Number(file.size), sha256: file.sha256Checksum || '', url: file.webViewLink || '' };
}

/**
 * פותח העלאה. קובץ גולמי שכבר קיים אף פעם לא נדרס:
 * אותו תוכן = דילוג, תוכן שונה = שגיאה. קובץ מעובד (replace) מתעדכן כגרסה חדשה של אותו קובץ.
 */
function start_(q) {
  const parent = folder_(q.path);
  const old = find_(parent, q.name, false, 'id,size,sha256Checksum,webViewLink');
  if (old && old.sha256Checksum === q.sha256) return Object.assign({ exists: true }, describe_(old));
  if (old && !q.replace) throw new Error('CONFLICT');
  const response = UrlFetchApp.fetch(UPLOAD + (old ? '/' + old.id : '') + '?uploadType=resumable&supportsAllDrives=true&fields=' + encodeURIComponent('id,size,sha256Checksum,webViewLink'), {
    method: old ? 'patch' : 'post',
    contentType: 'application/json; charset=UTF-8',
    headers: {
      Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
      'X-Upload-Content-Type': q.type,
      'X-Upload-Content-Length': String(q.total)
    },
    payload: JSON.stringify(old ? { mimeType: q.type } : { name: q.name, mimeType: q.type, parents: [parent] }),
    muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) throw new Error('Drive: ' + response.getContentText().slice(0, 300));
  const upload = Utilities.getUuid();
  CacheService.getScriptCache().put(upload, header_(response, 'location'), 21600);
  return { upload: upload };
}

/** שולח חלק אחד לדרייב. בלי bytes רק שואל כמה כבר התקבל. */
function send_(q, bytes) {
  const url = CacheService.getScriptCache().get(q.upload);
  if (!url) throw new Error('EXPIRED');
  const span = bytes ? q.from + '-' + (q.from + bytes.length - 1) : '*';
  const request = {
    method: 'put',
    headers: { 'Content-Range': 'bytes ' + span + '/' + q.total },
    followRedirects: false,
    muteHttpExceptions: true
  };
  if (bytes) request.payload = bytes;
  const response = UrlFetchApp.fetch(url, request);
  const code = response.getResponseCode();
  if (code === 200 || code === 201) return Object.assign({ done: true }, describe_(JSON.parse(response.getContentText())));
  if (code !== 308) throw new Error('Drive ' + code);
  const range = header_(response, 'range');
  return { next: range ? Number(range.split('-')[1]) + 1 : 0 };
}

/** הגודל וה־SHA-256 שהדרייב חישב בעצמו, כדי שהאפליקציה תשווה למקור. */
function check_(q) {
  const file = drive_('get', API + '/' + encodeURIComponent(q.file) + '?fields=id,size,sha256Checksum,webViewLink,trashed&supportsAllDrives=true');
  return file.trashed ? { missing: true } : describe_(file);
}

function header_(response, name) {
  const headers = response.getHeaders();
  const key = Object.keys(headers).find(function (k) { return k.toLowerCase() === name; });
  return key ? headers[key] : '';
}
