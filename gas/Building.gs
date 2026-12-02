/**
 * 대출 위험 판정
 * - 사이트 대출 표시값 정규화(가능/불가/확인필요)
 * - 국토부 건축HUB 건축물대장(표제부·전유공용면적) 주용도 조회
 *   주소 → 카카오 주소 검색(법정동코드·본번·부번) → data.go.kr
 *   스크립트 속성 BLD_KEY: 공공데이터포털 일반 인증키(Decoding 키 권장, Encoding 키도 허용)
 * - 위반건축물 여부는 이 API에 없음 → 사이트 값 사용
 */

const BLD_BASE_ = 'https://apis.data.go.kr/1613000/BldRgstHubService/';

/* ---------- 대출 표시값 ---------- */

/** 원문(사이트 값·제목·설명) → '가능 (…)' / '불가 (…)' / '확인필요 (…)' / '' */
function normLoan_(raw, text) {
  const s = String(raw || '').trim();
  const t = String(text || '');
  const NO = /(대출|버팀목|보증보험|HUG|HF|SGI)[^\n]{0,6}(불가|안\s*됨|안돼|X\b|❌|✕|×|⛔)/i;
  const YES = /(대출|버팀목|보증보험|HUG|HF|SGI)[^\n]{0,8}(가능|⭕|○|O\b|OK|됩니다|됨)/i;
  if (s) {
    if (/^융자금/.test(s)) return s; // 네이버 붙여넣기: 융자 정보 그대로
    if (/불가|안\s*됨|^x$|없음/i.test(s)) return /^불가/.test(s) ? s : '불가 (' + s + ')';
    if (/가능|^o$|있음/i.test(s) && !/확인|문의|협의/.test(s)) return /^가능/.test(s) ? s : '가능 (' + s + ')';
    if (/^(가능|불가|확인필요)/.test(s)) return s;
    return '확인필요 (' + s + ')';
  }
  if (!t) return '';
  if (NO.test(t)) return '불가 (설명: ' + t.match(NO)[0].trim().slice(0, 30) + ')';
  if (YES.test(t)) {
    const kinds = ['HUG', 'HF', 'SGI', '버팀목'].filter(function (k) { return new RegExp(k, 'i').test(t); });
    return '가능 (설명' + (kinds.length ? ': ' + kinds.join('·') : '') + ')';
  }
  return '';
}

/* ---------- 건축물대장 ---------- */

function bldKey_() {
  const k = prop_('BLD_KEY');
  if (!k) return '';
  return /%/.test(k) ? k : encodeURIComponent(k);
}

/** 주소(또는 좌표) → { b_code, bun, ji, mountain, how, ho, dong } */
function addrCodes_(item) {
  if (!prop_('KAKAO_KEY')) return null;
  const raw = String(item.address || '');
  const ho = (raw.match(/(?:^|\s)(?:[A-Za-z가-힣]?\d{1,4})\s*호(?:\s|$)/) || [''])[0].trim();
  const dong = (raw.match(/(?:^|\s)([A-Za-z가-힣]?\d{1,4}|[가-힣A-Za-z])동(?=\s|$)/) || ['', ''])[1];
  const addr = raw.replace(/\s*\(.*\)\s*$/, '').replace(/\s+\S*\d+\s*호.*$/, '').trim();
  const pick = function (a) {
    if (!a || !a.b_code || !a.main_address_no) return null;
    return { b_code: a.b_code, bun: a.main_address_no, ji: a.sub_address_no || '0', mountain: a.mountain_yn === 'Y' };
  };
  if (addr) {
    const d = (kakao_('/v2/local/search/address.json', { query: addr }) || {}).documents || [];
    for (let i = 0; i < d.length; i++) {
      const p = pick(d[i].address);
      if (p) return Object.assign(p, { how: '주소', ho: ho, dong: dong ? dong + '동' : '' });
    }
  }
  // 번지가 없는 주소(예: 직방 동 단위) → 좌표 역지오코딩. 직방·다방 좌표는 근사치일 수 있어 '좌표 추정'으로 표시
  const x = Number(item.lng), y = Number(item.lat);
  if (x && y) {
    const d = (kakao_('/v2/local/geo/coord2address.json', { x: x, y: y }) || {}).documents || [];
    const p = d.length ? pick(d[0].address) : null;
    if (p) return Object.assign(p, { how: '좌표 추정', ho: ho, dong: dong ? dong + '동' : '' });
  }
  return null;
}

function bldFetch_(op, c, extra) {
  const pad = function (n) { return ('0000' + String(Number(n) || 0)).slice(-4); };
  const q = {
    sigunguCd: c.b_code.slice(0, 5), bjdongCd: c.b_code.slice(5, 10), platGbCd: c.mountain ? '1' : '0',
    bun: pad(c.bun), ji: pad(c.ji), numOfRows: '100', pageNo: '1', _type: 'json'
  };
  Object.assign(q, extra || {});
  const url = BLD_BASE_ + op + '?serviceKey=' + bldKey_() + '&' +
    Object.keys(q).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&');
  const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  const txt = r.getContentText('UTF-8');
  if (r.getResponseCode() !== 200 || /^\s*</.test(txt)) {
    const m = txt.match(/<(?:returnAuthMsg|errMsg|resultMsg)>([^<]+)</);
    throw new Error('건축물대장 API 오류 (HTTP ' + r.getResponseCode() + (m ? ', ' + m[1] : '') + ')');
  }
  const j = JSON.parse(txt);
  const head = (j.response || {}).header || {};
  if (head.resultCode && head.resultCode !== '00') throw new Error('건축물대장 API 오류: ' + head.resultMsg);
  let it = (((j.response || {}).body || {}).items || {}).item;
  if (!it) return [];
  return Array.isArray(it) ? it : [it];
}

/** 매물 → { bldUsage, note } (실패 시 bldUsage '' + note 사유) */
function bldLookup_(item) {
  if (!prop_('BLD_KEY')) return { bldUsage: '', note: 'BLD_KEY 미설정' };
  const c = addrCodes_(item);
  if (!c) return { bldUsage: '', note: '주소에서 번지를 찾지 못함' };
  const uniq = function (a) { return a.filter(function (v, i) { return v && a.indexOf(v) === i; }); };
  const titles = bldFetch_('getBrTitleInfo', c);
  if (!titles.length) return { bldUsage: '', note: '건축물대장 없음 (' + c.how + ')' };
  let usage = uniq(titles.map(function (t) {
    const etc = String(t.etcPurps || '').trim();
    const dn = String(t.dongNm || '').trim();
    return (dn ? dn + ': ' : '') + (t.mainPurpsCdNm || '') + (etc && etc !== t.mainPurpsCdNm ? ' (' + etc + ')' : '');
  }));
  let unit = '';
  if (c.ho) { // 호실 단위 용도 (전유부)
    const ex = bldFetch_('getBrExposPubuseAreaInfo', c, Object.assign({ hoNm: c.ho }, c.dong ? { dongNm: c.dong } : {}))
      .filter(function (e) { return /전유/.test(e.exposPubuseGbCdNm || ''); });
    unit = uniq(ex.map(function (e) { return e.mainPurpsCdNm; })).join(', ');
  }
  let out = usage.slice(0, 3).join(' / ') + (usage.length > 3 ? ' 외 ' + (usage.length - 3) + '동' : '');
  if (unit) out = c.ho + ': ' + unit + ' · 건물 ' + out;
  if (c.how !== '주소') out += ' [좌표 추정]';
  return { bldUsage: out, note: '' };
}

/* ---------- 위험 판정 ---------- */

/** { risk: '위험'|'확인'|'무난', riskNote } */
function riskOf_(it) {
  const red = [], yellow = [];
  const loan = String(it.loan || '');
  const use = [it.bldUsage, it.usage].filter(Boolean).join(' ');
  const unitUse = /호:/.test(it.bldUsage || '') ? String(it.bldUsage).split('·')[0] : use;
  const unitMain = unitUse.replace(/\([^)]*\)/g, ''); // 괄호 = 기타용도(건물 일부)
  if (/^불가/.test(loan)) red.push('사이트 표시: 대출 불가');
  if (it.violation === '해당') red.push('위반건축물');
  if (/근린생활/.test(unitMain)) red.push('근린생활시설');
  else if (/근린생활/.test(unitUse) || (!/호:/.test(it.bldUsage || '') && /근린생활/.test(use))) yellow.push('건물 일부 근린생활시설 (호실 용도 확인)');
  if (/오피스텔|업무시설/.test(unitMain)) yellow.push('오피스텔·업무시설 (주거용 확인)');
  if (/\[좌표 추정\]/.test(it.bldUsage || '')) yellow.push('대장 위치가 좌표 추정');
  const housing = /아파트|다세대|연립|다가구|단독|공동주택|단독주택|도시형/.test(unitUse);
  if (!use) yellow.push('건축물 용도 미확인');
  else if (!housing && !red.length && !yellow.length) yellow.push('주택 외 용도');
  if (red.length) return { risk: '위험', riskNote: red.concat(yellow).join(', ') };
  if (yellow.length) return { risk: '확인', riskNote: yellow.join(', ') };
  return { risk: '무난', riskNote: /^가능/.test(loan) ? '주택 용도 · 사이트 대출 가능' : '주택 용도' };
}

/** 대장 조회(필요 시) + 위험 판정을 item에 채운다. 실패해도 등록은 막지 않음 */
function applyRisk_(item, force) {
  if (force || !item.bldUsage) {
    try {
      const b = bldLookup_(item);
      if (b.bldUsage) item.bldUsage = b.bldUsage;
      item._bldNote = b.note;
    } catch (e) { item._bldNote = e.message; }
  }
  const r = riskOf_(item);
  item.risk = r.risk;
  item.riskNote = r.riskNote + (item._bldNote && !item.bldUsage ? ' · 대장 조회 실패: ' + item._bldNote : '');
  delete item._bldNote;
  return item;
}

/* ---------- 편집기 실행용 ---------- */

/** 기존 매물 전체에 대출 표시 정규화 + 대장 조회 + 위험 판정 (한 번 실행) */
function backfillRisk() {
  const sh = sheet_();
  const map = headerMap_(sh);
  const n = sh.getLastRow() - 1;
  if (n < 1) return;
  const start = Date.now();
  let done = 0;
  for (let row = 2; row <= n + 1; row++) {
    if (Date.now() - start > 5 * 60 * 1000) { Logger.log('시간 제한 — 다시 실행하면 이어서 처리'); break; }
    const o = rowToObj_(sh.getRange(row, 1, 1, map._width).getValues()[0], map);
    if (!o.id || o.risk) continue;
    o.loan = normLoan_(o.loan, '');
    applyRisk_(o, false);
    writeRow_(sh, map, row, { loan: o.loan, bldUsage: o.bldUsage || '', risk: o.risk, riskNote: o.riskNote });
    done++;
    Logger.log(o.title + ' → ' + o.risk + ' | ' + (o.bldUsage || '-') + ' | ' + o.riskNote);
  }
  Logger.log('처리 ' + done + '건');
}

function testBld() {
  Logger.log('BLD_KEY: ' + (prop_('BLD_KEY') ? '설정됨' : '없음'));
  [{ address: '서울특별시 송파구 올림픽로 300' }, { address: '서울특별시 강남구 테헤란로 152' }].forEach(function (it) {
    try { Logger.log(it.address + ' → ' + JSON.stringify(applyRisk_(it, true))); } catch (e) { Logger.log(it.address + ' → ERROR ' + e.message); }
  });
  Logger.log(normLoan_('', 'HUG 대출⭕ HF 대출⭕ 청년 버팀목⭕'));
  Logger.log(normLoan_('', '근생이라 전세대출 불가합니다'));
  Logger.log(normLoan_('불가능', ''));
}
