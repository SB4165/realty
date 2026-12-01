/**
 * 부동산 매물 API (Apps Script 웹앱)
 * 스크립트 속성: SHEET_ID(자산현황 스프레드시트 ID), PIN(접속 PIN), KAKAO_KEY(선택, 카카오 REST API 키)
 * 배포: 웹앱 / 실행 사용자: 나 / 액세스: 모든 사용자
 */

const SHEET_NAME = '매물';

// [key, 시트 헤더]
const FIELDS = [
  ['title', '제목'], ['status', '상태'], ['rating', '별점'], ['trade', '거래유형'], ['building', '건물유형'],
  ['deposit', '보증금'], ['monthly', '월세'], ['sale', '매매가'], ['mgmt', '관리비'],
  ['floor', '해당층'], ['floors', '전체층'], ['area', '전용㎡'], ['areaPy', '전용평'], ['supplyArea', '공급㎡'],
  ['rooms', '방'], ['baths', '욕실'], ['direction', '방향'], ['elevator', '엘리베이터'],
  ['parking', '주차'], ['parkingDetail', '주차상세'], ['address', '주소'], ['lat', '위도'], ['lng', '경도'],
  ['subway', '지하철역'], ['subwayMin', '지하철도보분'], ['busStop', '버스정류장'], ['busM', '버스거리m'], ['busMin', '버스도보분'],
  ['approval', '사용승인일'], ['moveIn', '입주가능일'], ['pet', '반려동물'], ['loan', '대출가능'],
  ['usage', '건축물용도'], ['violation', '위반건축물'], ['options', '옵션'], ['agent', '중개사'],
  ['image', '이미지'], ['url', '원문URL'], ['articleNo', '매물번호'], ['memo', '메모'],
  ['createdAt', '등록일'], ['id', 'id']
];
const NUM_KEYS = ['rating', 'deposit', 'monthly', 'sale', 'mgmt', 'floors', 'area', 'areaPy', 'supplyArea', 'rooms', 'baths', 'lat', 'lng', 'subwayMin', 'busM', 'busMin'];
const READONLY_KEYS = ['id', 'createdAt', 'articleNo'];

function doGet() {
  return json_({ ok: true, service: 'realty-api' });
}

function doPost(e) {
  let res;
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    checkPin_(req.pin);
    switch (req.action) {
      case 'auth': res = { ok: true }; break;
      case 'list': res = { ok: true, items: list_() }; break;
      case 'add': res = { ok: true, item: add_(req.url) }; break;
      case 'update': res = { ok: true, item: update_(req.id, req.fields || {}) }; break;
      case 'delete': del_(req.id); res = { ok: true }; break;
      default: throw new Error('알 수 없는 요청입니다');
    }
  } catch (err) {
    res = { ok: false, error: String((err && err.message) || err) };
  }
  return json_(res);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function prop_(k) {
  return PropertiesService.getScriptProperties().getProperty(k);
}

/** PIN 확인. 10분 안에 10번 틀리면 잠금 */
function checkPin_(pin) {
  const real = prop_('PIN');
  if (!real) throw new Error('AUTH:서버에 PIN이 설정되지 않았습니다');
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get('pinFails') || 0);
  if (fails >= 10) throw new Error('AUTH:PIN 오류가 많아 10분간 잠겼습니다');
  if (String(pin || '') !== String(real)) {
    cache.put('pinFails', String(fails + 1), 600);
    throw new Error('AUTH:PIN이 올바르지 않습니다');
  }
}

/* ---------- 시트 ---------- */

function sheet_() {
  const id = prop_('SHEET_ID');
  if (!id) throw new Error('서버에 SHEET_ID가 설정되지 않았습니다');
  const ss = SpreadsheetApp.openById(id);
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange(1, 1, 1, FIELDS.length).setValues([FIELDS.map(function (f) { return f[1]; })])
      .setFontWeight('bold').setBackground('#eef2f7');
    sh.setFrozenRows(1);
    sh.setFrozenColumns(1);
    sh.getRange(1, 1, sh.getMaxRows(), FIELDS.length).createFilter();
    sh.autoResizeColumns(1, FIELDS.length);
  }
  return sh;
}

/** 헤더 이름 → 열 번호(1부터). 없는 헤더는 뒤에 추가 */
function headerMap_(sh) {
  const lastCol = Math.max(1, sh.getLastColumn());
  const head = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  const map = {};
  FIELDS.forEach(function (f) {
    let idx = head.indexOf(f[1]);
    if (idx < 0) {
      head.push(f[1]);
      idx = head.length - 1;
      sh.getRange(1, idx + 1).setValue(f[1]).setFontWeight('bold').setBackground('#eef2f7');
    }
    map[f[0]] = idx + 1;
  });
  map._width = head.length;
  return map;
}

function rowToObj_(row, map) {
  const o = {};
  FIELDS.forEach(function (f) {
    let v = row[map[f[0]] - 1];
    if (v instanceof Date) v = Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
    o[f[0]] = v === null || v === undefined ? '' : v;
  });
  return o;
}

function list_() {
  const sh = sheet_();
  const map = headerMap_(sh);
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  const rows = sh.getRange(2, 1, n, map._width).getValues();
  return rows.map(function (r) { return rowToObj_(r, map); }).filter(function (o) { return o.id; });
}

function findRow_(sh, map, id) {
  const n = sh.getLastRow() - 1;
  if (n < 1 || !id) return -1;
  const ids = sh.getRange(2, map.id, n, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return -1;
}

function writeRow_(sh, map, rowNum, obj) {
  const cur = rowNum > 0 ? sh.getRange(rowNum, 1, 1, map._width).getValues()[0] : new Array(map._width).fill('');
  FIELDS.forEach(function (f) {
    if (obj.hasOwnProperty(f[0])) cur[map[f[0]] - 1] = obj[f[0]];
  });
  if (rowNum > 0) sh.getRange(rowNum, 1, 1, map._width).setValues([cur]);
  else sh.appendRow(cur);
}

/* ---------- 액션 ---------- */

function add_(url) {
  const articleId = articleIdFromUrl_(url);
  if (!articleId) throw new Error('당근부동산 매물 링크가 아닙니다 (realty.daangn.com/articles/번호 형식)');
  const canonical = 'https://realty.daangn.com/articles/' + articleId;

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const map = headerMap_(sh);
    const exists = list_().filter(function (o) { return String(o.articleNo) === articleId; })[0];
    if (exists) throw new Error('이미 등록된 매물입니다: ' + exists.title);

    const res = UrlFetchApp.fetch(canonical, {
      muteHttpExceptions: true,
      followRedirects: true,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36',
        'Accept-Language': 'ko-KR,ko;q=0.9'
      }
    });
    const code = res.getResponseCode();
    if (code === 404) throw new Error('삭제되었거나 없는 매물입니다');
    if (code !== 200) throw new Error('매물 페이지를 불러오지 못했습니다 (HTTP ' + code + ')');

    const item = parseDaangnHtml_(res.getContentText('UTF-8'), canonical);
    if (!item.title) throw new Error('매물 정보를 읽지 못했습니다. 페이지 구조가 바뀌었을 수 있습니다');

    const t = transit_(item);
    Object.keys(t).forEach(function (k) { item[k] = t[k]; });

    item.id = Utilities.getUuid().slice(0, 8);
    item.createdAt = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
    item.status = '관심';
    item.rating = '';
    item.memo = '';
    writeRow_(sh, map, -1, item);
    return item;
  } finally {
    lock.releaseLock();
  }
}

function update_(id, fields) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const map = headerMap_(sh);
    const row = findRow_(sh, map, id);
    if (row < 0) throw new Error('매물을 찾을 수 없습니다');
    const clean = {};
    Object.keys(fields).forEach(function (k) {
      if (READONLY_KEYS.indexOf(k) >= 0 || !map[k]) return;
      let v = fields[k];
      if (NUM_KEYS.indexOf(k) >= 0 && v !== '' && v !== null) v = Number(v);
      clean[k] = v;
    });
    writeRow_(sh, map, row, clean);
    return rowToObj_(sh.getRange(row, 1, 1, map._width).getValues()[0], map);
  } finally {
    lock.releaseLock();
  }
}

function del_(id) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const map = headerMap_(sh);
    const row = findRow_(sh, map, id);
    if (row < 0) throw new Error('이미 삭제되었거나 없는 매물입니다');
    sh.deleteRow(row);
  } finally {
    lock.releaseLock();
  }
}

/* ---------- 설정 확인용 (편집기에서 직접 실행) ---------- */

function setupCheck() {
  const p = PropertiesService.getScriptProperties().getProperties();
  Logger.log('SHEET_ID: ' + (p.SHEET_ID ? '설정됨' : '없음'));
  Logger.log('PIN: ' + (p.PIN ? '설정됨 (' + String(p.PIN).length + '자리)' : '없음'));
  Logger.log('KAKAO_KEY: ' + (p.KAKAO_KEY ? '설정됨' : '없음 (버스정보 생략)'));
  const sh = sheet_();
  Logger.log('시트 탭: ' + sh.getName() + ' / 데이터 ' + Math.max(0, sh.getLastRow() - 1) + '건');
}

function testParse() {
  const url = 'https://realty.daangn.com/articles/2484403';
  const html = UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getContentText('UTF-8');
  const item = parseDaangnHtml_(html, url);
  const t = transit_(item);
  Object.keys(t).forEach(function (k) { item[k] = t[k]; });
  Logger.log(JSON.stringify(item, null, 2));
}
