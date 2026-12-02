/**
 * 부동산 매물 API (Apps Script 웹앱)
 * 스크립트 속성: SHEET_ID(자산현황 스프레드시트 ID), PIN(접속 PIN), KAKAO_KEY(선택, 카카오 REST API 키)
 * 배포: 웹앱 / 실행 사용자: 나 / 액세스: 모든 사용자
 */

const SHEET_NAME = '매물';

// [key, 시트 헤더]
const FIELDS = [
  ['title', '제목'], ['source', '출처'], ['status', '상태'], ['rating', '별점'], ['trade', '거래유형'], ['building', '건물유형'],
  ['deposit', '보증금'], ['monthly', '월세'], ['sale', '매매가'], ['mgmt', '관리비'],
  ['floor', '해당층'], ['floors', '전체층'], ['area', '전용㎡'], ['areaPy', '전용평'], ['supplyArea', '공급㎡'],
  ['rooms', '방'], ['baths', '욕실'], ['direction', '방향'], ['elevator', '엘리베이터'],
  ['parking', '주차'], ['parkingDetail', '주차상세'], ['address', '주소'], ['lat', '위도'], ['lng', '경도'],
  ['subway', '지하철역'], ['subwayMin', '지하철도보분'], ['busStop', '버스정류장'], ['busM', '버스거리m'], ['busMin', '버스도보분'],
  ['approval', '사용승인일'], ['moveIn', '입주가능일'], ['pet', '반려동물'], ['loan', '대출가능'],
  ['usage', '건축물용도'], ['violation', '위반건축물'],
  ['bldUsage', '대장용도'], ['risk', '대출위험'], ['riskNote', '위험사유'], ['options', '옵션'], ['agent', '중개사'],
  ['image', '이미지'], ['url', '원문URL'], ['articleNo', '매물번호'], ['memo', '메모'],
  ['createdAt', '등록일'], ['id', 'id']
];
const NUM_KEYS = ['rating', 'deposit', 'monthly', 'sale', 'mgmt', 'floors', 'area', 'areaPy', 'supplyArea', 'rooms', 'baths', 'lat', 'lng', 'subwayMin', 'busM', 'busMin'];
const READONLY_KEYS = ['id', 'createdAt'];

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
      case 'add': res = Object.assign({ ok: true }, add_(req.url)); break;
      case 'addManual': res = { ok: true, item: addManual_(req.fields || {}) }; break;
      case 'update': res = { ok: true, item: update_(req.id, req.fields || {}) }; break;
      case 'delete': del_(req.id); res = { ok: true }; break;
      case 'riskCheck': res = { ok: true, item: riskCheck_(req.id) }; break;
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

/** 출처+매물번호 중복 확인 (기존 당근 행은 출처가 비어 있음) */
function findDup_(source, articleNo) {
  return list_().filter(function (o) {
    const src = o.source || (/daangn/.test(o.url) ? 'daangn' : '');
    return src === source && String(o.articleNo) === String(articleNo);
  })[0];
}

function stamp_(item) {
  item.id = Utilities.getUuid().slice(0, 8);
  item.createdAt = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  item.status = item.status || '관심';
  item.rating = item.rating || '';
  item.memo = item.memo || '';
  return item;
}

/** 링크 등록. 자동 수집 불가 출처(피터팬·네이버)는 저장하지 않고 needManual 반환 */
function add_(url) {
  const src = detectSource_(url);
  if (!src) throw new Error('지원하지 않는 링크입니다 (당근·직방·다방·피터팬·네이버부동산)');
  // 앱 공유 단축링크는 만료될 수 있어 해석된 원문 주소로 저장
  const origUrl = src.short && src.id ? src.url : (String(url).match(/https?:\/\/\S+/) || [src.url])[0];
  if (src.source === 'naver' && !src.id) throw new Error('네이버 링크에서 매물번호를 찾지 못했습니다. 매물 상세 화면에서 공유한 링크인지 확인하세요');

  const dup = src.id ? findDup_(src.source, src.id) : null;
  if (dup) throw new Error('이미 등록된 매물입니다: ' + dup.title);

  if (!src.id) return { needManual: true, source: src.source, articleNo: '', url: origUrl };
  const item = fetchListing_(src);
  if (!item) return { needManual: true, source: src.source, articleNo: src.id, url: origUrl };

  item.url = origUrl;
  const g = kakaoGeo_(item);
  Object.keys(g).forEach(function (k) { if (!item[k]) item[k] = g[k]; });
  item.loan = normLoan_(item.loan, item._text);
  delete item._text;
  applyRisk_(item, false);
  return { item: save_(stamp_(item)) };
}

/** 직접 입력 등록 (피터팬·네이버 등) */
function addManual_(f) {
  if (!f.url) throw new Error('원문 링크가 없습니다');
  const src = detectSource_(f.url);
  const item = {};
  FIELDS.forEach(function (x) { if (f[x[0]] !== undefined && READONLY_KEYS.indexOf(x[0]) < 0) item[x[0]] = f[x[0]]; });
  item.source = f.source || (src && src.source) || '';
  item.articleNo = f.articleNo || (src && src.id) || '';
  if (item.articleNo) {
    const dup = findDup_(item.source, item.articleNo);
    if (dup) throw new Error('이미 등록된 매물입니다: ' + dup.title);
  }
  normalize_(item);
  const g = kakaoGeo_(item);
  Object.keys(g).forEach(function (k) { if (!item[k]) item[k] = g[k]; });
  if (!item.title) item.title = [item.address, item.building, item.trade].filter(Boolean).join(' ') || '직접 입력 매물';
  item.loan = normLoan_(item.loan, '');
  applyRisk_(item, false);
  return save_(stamp_(item));
}

function normalize_(item) {
  NUM_KEYS.forEach(function (k) { if (item[k] !== undefined && item[k] !== '' && item[k] !== null) item[k] = Number(item[k]); });
  if (item.area && !item.areaPy) item.areaPy = Math.round(item.area / 3.3058 * 10) / 10;
  if (item.trade === '월세' && item.deposit && item.monthly && item.deposit >= item.monthly * 100) item.trade = '전월세';
  return item;
}

function save_(item) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    writeRow_(sh, headerMap_(sh), -1, item);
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
    normalize_(clean);
    if (clean.loan !== undefined) clean.loan = normLoan_(clean.loan, '');
    const before = rowToObj_(sh.getRange(row, 1, 1, map._width).getValues()[0], map);
    const addrChanged = clean.address !== undefined && clean.address !== before.address;
    if (addrChanged && clean.lat === undefined) {
      const g = kakaoGeo_({ address: clean.address, subway: before.subway });
      if (g.lat) { clean.lat = g.lat; clean.lng = g.lng; }
    }
    writeRow_(sh, map, row, clean);
    const after = rowToObj_(sh.getRange(row, 1, 1, map._width).getValues()[0], map);
    const touched = ['loan', 'violation', 'usage', 'bldUsage'].some(function (k) { return clean[k] !== undefined && String(clean[k]) !== String(before[k]); });
    if (addrChanged || touched) {
      if (addrChanged) after.bldUsage = '';
      applyRisk_(after, addrChanged);
      writeRow_(sh, map, row, { bldUsage: after.bldUsage || '', risk: after.risk, riskNote: after.riskNote });
    }
    return rowToObj_(sh.getRange(row, 1, 1, map._width).getValues()[0], map);
  } finally {
    lock.releaseLock();
  }
}

/** 건축물대장 다시 조회 + 위험 판정 */
function riskCheck_(id) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const map = headerMap_(sh);
    const row = findRow_(sh, map, id);
    if (row < 0) throw new Error('매물을 찾을 수 없습니다');
    const o = rowToObj_(sh.getRange(row, 1, 1, map._width).getValues()[0], map);
    o.loan = normLoan_(o.loan, '');
    applyRisk_(o, true);
    writeRow_(sh, map, row, { loan: o.loan, bldUsage: o.bldUsage || '', risk: o.risk, riskNote: o.riskNote });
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
  Logger.log('KAKAO_KEY: ' + (p.KAKAO_KEY ? '설정됨' : '없음 (주소 좌표·지하철 보충 생략)'));
  const sh = sheet_();
  Logger.log('시트 탭: ' + sh.getName() + ' / 데이터 ' + Math.max(0, sh.getLastRow() - 1) + '건');
}

/** 앱 공유 단축링크 리다이렉트 경로 확인 */
function testShort() {
  ['https://peterpanz.onelink.me/qXuG/ovtt8ppk', 'http://redirect.dabangapp.com/cg/bRbJ'].forEach(function (u) {
    let cur = u;
    for (let i = 0; i < 6; i++) {
      const r = UrlFetchApp.fetch(cur, { followRedirects: false, muteHttpExceptions: true, headers: { 'User-Agent': UA_ } });
      const h = r.getHeaders(), loc = h.Location || h.location || '';
      Logger.log(r.getResponseCode() + ' ' + cur + ' -> ' + (loc || r.getContentText('UTF-8').slice(0, 1500)));
      if (!loc || !/^(https?:|\/)/i.test(loc)) break;
      cur = /^https?:/i.test(loc) ? loc : cur.replace(/^(https?:\/\/[^/]+).*$/, '$1') + loc;
    }
  });
}

function testSources() {
  ['https://realty.daangn.com/articles/2484403', 'https://sp.zigbang.com/share/villa/51137084',
   'https://www.dabangapp.com/map/onetwo?detail_type=room&detail_id=6aacf3a509192936458504f4',
   'https://naver.me/FtoEkW4s', 'https://www.peterpanz.com/house/20132444',
   'https://peterpanz.onelink.me/qXuG/ovtt8ppk', 'http://redirect.dabangapp.com/cg/bRbJ'].forEach(function (u) {
    try {
      const src = detectSource_(u);
      const it = fetchListing_(src);
      Logger.log(JSON.stringify(src) + ' => ' + (it ? JSON.stringify(Object.assign(it, kakaoGeo_(it))) : '직접 입력 대상'));
    } catch (e) { Logger.log(u + ' => ERROR ' + e.message); }
  });
}
