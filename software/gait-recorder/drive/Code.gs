/**
 * קולט הקלטות מאפליקציית ההליכה ושומר אותן בדרייב שלך, בתיקייה פרטית אחת.
 * הסקריפט רץ בחשבון שלך. הוא יוצר קבצים בלבד: הוא לא מוחק, לא משתף ולא מחזיר תוכן.
 * לפני הפריסה מוסיפים את Drive API תחת Services.
 */
const ROOT_NAME = 'ניסוי הליכה - הקלטות';
const props = PropertiesService.getScriptProperties();

/** מריצים פעם אחת אחרי הפריסה, ומעתיקים מהיומן את שורת החיבור לאפליקציה. */
function connectionLink() {
  if (!props.getProperty('KEY')) props.setProperty('KEY', Utilities.getUuid());
  root_();
  const url = (ScriptApp.getService().getUrl() || 'עדיין אין פריסה').replace(/\/dev$/, '/exec');
  console.log(url + '#' + props.getProperty('KEY'));
}

function doGet() {
  return ContentService.createTextOutput('OK');
}

function doPost(e) {
  let answer;
  try {
    const q = JSON.parse(e.postData.contents);
    const key = props.getProperty('KEY');
    if (!key || q.key !== key) throw new Error('מפתח החיבור לא תואם');
    if (q.action === 'hello') answer = { folder: root_().getName() };
    else if (q.action === 'start') answer = start_(q);
    else if (q.action === 'part') answer = send_(q, Utilities.base64Decode(q.data));
    else if (q.action === 'state') answer = send_(q, null);
    else throw new Error('פעולה לא מוכרת');
  } catch (err) {
    answer = { error: String(err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(answer)).setMimeType(ContentService.MimeType.JSON);
}

function root_() {
  const id = props.getProperty('ROOT');
  if (id) {
    try {
      const folder = DriveApp.getFolderById(id);
      if (!folder.isTrashed()) return folder;
    } catch (err) { /* the folder was deleted, make a new one */ }
  }
  const folder = DriveApp.createFolder(ROOT_NAME);
  props.setProperty('ROOT', folder.getId());
  return folder;
}

function child_(name) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const found = root_().getFoldersByName(name);
    return found.hasNext() ? found.next() : root_().createFolder(name);
  } finally {
    lock.releaseLock();
  }
}

function start_(q) {
  const response = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {
    method: 'post',
    contentType: 'application/json; charset=UTF-8',
    headers: {
      Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
      'X-Upload-Content-Type': q.type,
      'X-Upload-Content-Length': String(q.total)
    },
    payload: JSON.stringify({ name: q.name, mimeType: q.type, parents: [child_(q.folder).getId()] }),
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
  if (!url) throw new Error('ההעלאה פגה. התחל אותה שוב');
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
  if (code === 200 || code === 201) return { done: true };
  if (code !== 308) throw new Error('Drive ' + code);
  const range = header_(response, 'range');
  return { next: range ? Number(range.split('-')[1]) + 1 : 0 };
}

function header_(response, name) {
  const headers = response.getHeaders();
  const key = Object.keys(headers).find(function (k) { return k.toLowerCase() === name; });
  return key ? headers[key] : '';
}
