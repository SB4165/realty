/**
 * 매물 사이트별 수집기.
 * - 자동 수집: 당근, 직방, 다방
 * - 서버 접근 차단(Google 서버 IP 차단): 피터팬, 네이버부동산 → 링크/매물번호만 반환, 화면에서 붙여넣기·직접 입력
 */

const UA_ = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const SOURCE_LABEL = { daangn: '당근', zigbang: '직방', dabang: '다방', peterpan: '피터팬', naver: '네이버' };

/** 링크 → { source, id, url } */
function detectSource_(raw) {
  const s = String(raw || '').trim();
  let m;
  if ((m = s.match(/realty\.daangn\.com\/articles\/(\d+)/))) return { source: 'daangn', id: m[1], url: 'https://realty.daangn.com/articles/' + m[1] };
  if ((m = s.match(/zigbang\.com\/(?:share\/[a-z]+|home\/[a-z]+\/items|[a-z]+\/items)\/(\d+)/i)) || (m = s.match(/zigbang\.com\S*?[?&]itemId=(\d+)/i)))
    return { source: 'zigbang', id: m[1], url: 'https://www.zigbang.com/home/villa/items/' + m[1] };
  if ((m = s.match(/dabangapp\.com\S*?(?:detail_id=|\/room\/)([0-9a-f]{24})/i)))
    return { source: 'dabang', id: m[1], url: 'https://www.dabangapp.com/room/' + m[1] };
  if ((m = s.match(/https?:\/\/redirect\.dabangapp\.com\/[^\s"'<>]+/))) {
    const id = idFromShort_(m[0], /(?:detail_id=|room_id=|\/room\/)([0-9a-f]{24})/i);
    return id ? { source: 'dabang', id: id, url: 'https://www.dabangapp.com/room/' + id, short: true }
      : { source: 'dabang', id: '', url: m[0], short: true };
  }
  if ((m = s.match(/https?:\/\/peterpanz\.onelink\.me\/[^\s"'<>]+/))) {
    const id = idFromShort_(m[0], /(?:peterpanz\.com\/house\/|[?&](?:hidx|house_?id|houseIdx)=)(\d+)/i);
    return { source: 'peterpan', id: id, url: id ? 'https://www.peterpanz.com/house/' + id : m[0], short: true };
  }
  if ((m = s.match(/peterpanz\.com\/house\/(\d+)/))) return { source: 'peterpan', id: m[1], url: 'https://www.peterpanz.com/house/' + m[1] };
  if ((m = s.match(/land\.naver\.com\/articles\/(\d+)/)) || (m = s.match(/land\.naver\.com\S*?articleNo=(\d+)/)))
    return { source: 'naver', id: m[1], url: 'https://fin.land.naver.com/articles/' + m[1] };
  if ((m = s.match(/https?:\/\/naver\.me\/[A-Za-z0-9]+/))) {
    const id = naverIdFromShort_(m[0]);
    return { source: 'naver', id: id, url: id ? 'https://fin.land.naver.com/articles/' + id : m[0] };
  }
  if ((m = s.match(/(?:fin\.)?land\.naver\.com\/map\S*?layer=([^&\s]+)/))) {
    const id = naverIdFromLayer_(m[1]);
    if (id) return { source: 'naver', id: id, url: 'https://fin.land.naver.com/articles/' + id };
  }
  return null;
}

/** 앱 공유 단축링크(피터팬 onelink·다방 redirect) → 리다이렉트를 따라가며 매물번호 추출. 실패 시 '' */
function idFromShort_(shortUrl, re) {
  const decode = function (t) { for (let i = 0; i < 3; i++) { try { const d = decodeURIComponent(t); if (d === t) break; t = d; } catch (e) { break; } } return t; };
  const uas = [UA_, 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'];
  for (let u = 0; u < uas.length; u++) {
    let cur = shortUrl, seen = '';
    try {
      for (let hop = 0; hop < 6; hop++) {
        const r = UrlFetchApp.fetch(cur, { followRedirects: false, muteHttpExceptions: true, headers: { 'User-Agent': uas[u], 'Accept-Language': 'ko-KR,ko;q=0.9' } });
        const h = r.getHeaders();
        const loc = h.Location || h.location || '';
        seen += ' ' + decode(loc || r.getContentText('UTF-8').slice(0, 300000));
        const m = seen.match(re);
        if (m) return m[1];
        if (!loc || !/^(https?:|\/)/i.test(loc)) break; // 앱 스킴(peterpanz:// 등)은 따라가지 않음
        cur = /^https?:/i.test(loc) ? loc : cur.replace(/^(https?:\/\/[^/]+).*$/, '$1') + loc;
      }
    } catch (e) { /* 다음 UA */ }
  }
  return '';
}

/** naver.me 단축링크 → 매물번호 (리다이렉트 주소의 layer 파라미터에 압축되어 있음) */
function naverIdFromShort_(shortUrl) {
  try {
    const r = UrlFetchApp.fetch(shortUrl, { followRedirects: false, muteHttpExceptions: true, headers: { 'User-Agent': UA_ } });
    const h = r.getHeaders();
    const loc = h.Location || h.location || '';
    let m = loc.match(/articles\/(\d+)/) || loc.match(/articleNo=(\d+)/);
    if (m) return m[1];
    m = loc.match(/layer=([^&]+)/);
    return m ? naverIdFromLayer_(m[1]) : '';
  } catch (e) { return ''; }
}

function naverIdFromLayer_(layer) {
  try {
    const json = lzDecompressURI_(decodeURIComponent(layer));
    const m = String(json || '').match(/"articleId"\s*:\s*"?(\d+)/);
    return m ? m[1] : '';
  } catch (e) { return ''; }
}

/** lz-string decompressFromEncodedURIComponent 포팅 (MIT, pieroxy) */
function lzDecompressURI_(input) {
  if (input == null || input === '') return '';
  const keyStr = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-$';
  input = input.replace(/ /g, '+');
  const getVal = function (i) { return keyStr.indexOf(input.charAt(i)); };
  const length = input.length, resetValue = 32;
  const dictionary = [];
  let enlargeIn = 4, dictSize = 4, numBits = 3, entry = '', result = [], w, c, bits, resb, maxpower, power;
  const data = { val: getVal(0), position: resetValue, index: 1 };
  const read = function (n) {
    bits = 0; maxpower = Math.pow(2, n); power = 1;
    while (power !== maxpower) {
      resb = data.val & data.position;
      data.position >>= 1;
      if (data.position === 0) { data.position = resetValue; data.val = getVal(data.index++); }
      bits |= (resb > 0 ? 1 : 0) * power;
      power <<= 1;
    }
    return bits;
  };
  for (let i = 0; i < 3; i++) dictionary[i] = i;
  switch (read(2)) {
    case 0: c = String.fromCharCode(read(8)); break;
    case 1: c = String.fromCharCode(read(16)); break;
    case 2: return '';
  }
  dictionary[3] = c; w = c; result.push(c);
  while (true) {
    if (data.index > length) return '';
    let cc = read(numBits);
    switch (cc) {
      case 0: dictionary[dictSize++] = String.fromCharCode(read(8)); cc = dictSize - 1; enlargeIn--; break;
      case 1: dictionary[dictSize++] = String.fromCharCode(read(16)); cc = dictSize - 1; enlargeIn--; break;
      case 2: return result.join('');
    }
    if (enlargeIn === 0) { enlargeIn = Math.pow(2, numBits); numBits++; }
    if (dictionary[cc]) entry = dictionary[cc];
    else if (cc === dictSize) entry = w + w.charAt(0);
    else return null;
    result.push(entry);
    dictionary[dictSize++] = w + entry.charAt(0);
    enlargeIn--;
    w = entry;
    if (enlargeIn === 0) { enlargeIn = Math.pow(2, numBits); numBits++; }
  }
}

/* ---------- 공통 ---------- */

function fetchJson_(url, headers) {
  const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: Object.assign({ 'User-Agent': UA_, 'Accept-Language': 'ko-KR,ko;q=0.9' }, headers || {}) });
  const code = r.getResponseCode();
  if (code === 404) throw new Error('삭제되었거나 없는 매물입니다');
  if (code !== 200) throw new Error('매물 정보를 불러오지 못했습니다 (HTTP ' + code + ')');
  return JSON.parse(r.getContentText('UTF-8'));
}

const DIR_ = { N: '북향', NE: '북동향', E: '동향', SE: '남동향', S: '남향', SW: '남서향', W: '서향', NW: '북서향' };
const ROOMS_ = { '원룸': 1, '투룸': 2, '쓰리룸': 3, '쓰리룸 이상': 3, '포룸': 4 };

function manPrice_(man) { // 만원 숫자 → "2억 6,300"
  man = Number(man) || 0;
  const e = Math.floor(man / 10000), r = man % 10000;
  return e ? (r ? e + '억 ' + r.toLocaleString() : e + '억') : man.toLocaleString();
}

function finishTrade_(r) {
  if (r.trade === '월세' && r.deposit && r.monthly && r.deposit >= r.monthly * 100) r.trade = '전월세';
  return r;
}

/* ---------- 직방 ---------- */

function fetchZigbang_(id) {
  const j = fetchJson_('https://apis.zigbang.com/v3/items/' + id);
  const it = j.item || {};
  const p = it.price || {};
  const area = it.area || {};
  const fl = it.floor || {};
  const pois = ((it.neighborhoods || {}).nearbyPois || []);
  const poi = function (t) { return pois.filter(function (x) { return x.poiType === t && x.exists; })[0]; };
  const sub = poi('지하철역'), bus = poi('버스정류장');
  const trade = it.salesType || '';
  const r = {
    source: 'zigbang', articleNo: String(id), url: 'https://www.zigbang.com/home/villa/items/' + id,
    trade: trade || '알 수 없음',
    deposit: trade === '매매' ? '' : (Number(p.deposit) || 0) * 1e4,
    monthly: trade === '매매' ? '' : (Number(p.rent) || 0) * 1e4,
    sale: trade === '매매' ? (Number(p.sales || p.deposit) || 0) * 1e4 : '',
    building: [it.serviceType, it.roomType].filter(Boolean).join(' · '),
    mgmt: it.manageCost && it.manageCost.amount != null ? Number(it.manageCost.amount) * 1e4 : '',
    floor: fl.floor || '', floors: Number(fl.allFloors) || '',
    area: Number(area['전용면적M2']) || '', supplyArea: Number(area['공급면적M2']) || '',
    rooms: ROOMS_[it.roomType] || '', baths: Number(it.bathroomCount) || '',
    direction: (DIR_[it.roomDirection] || it.roomDirection || '') + (it.directionCriterion ? ' (' + it.directionCriterion + ' 기준)' : ''),
    elevator: it.elevator === true ? '있음' : it.elevator === false ? '없음' : '알 수 없음',
    parking: /가능/.test(it.parkingAvailableText || '') ? '가능' : /불가/.test(it.parkingAvailableText || '') ? '불가' : '알 수 없음',
    parkingDetail: it.parkingCountText || '',
    address: it.jibunAddress ? ((it.addressOrigin || {}).local1 || '') + ' ' + it.jibunAddress : ((it.addressOrigin || {}).fullText || ''),
    lat: (it.location || {}).lat || '', lng: (it.location || {}).lng || '',
    subway: (j.subways && j.subways[0]) ? j.subways[0].name : '',
    subwayMin: sub ? Math.max(1, Math.round(sub.timeTaken / 60)) : '',
    busStop: bus ? '정류장(이름 미제공)' : '', busM: bus ? bus.distance : '', busMin: bus ? Math.max(1, Math.round(bus.timeTaken / 60)) : '',
    approval: it.approveDate || '', moveIn: it.moveinDate || '',
    pet: '', loan: '', usage: it.residenceType || '',
    violation: it.nonCompliantBuilding === true ? '해당' : it.nonCompliantBuilding === false ? '아님' : '',
    options: (it.options || []).join(', '),
    agent: (j.agent || {}).agentTitle || '',
    image: it.imageThumbnail ? it.imageThumbnail + '?w=800' : '',
    _text: [it.title, it.description].filter(Boolean).join('\n') // 대출 문구 판정용 (저장 안 함)
  };
  r.areaPy = r.area ? Math.round(r.area / 3.3058 * 10) / 10 : '';
  const priceTxt = trade === '매매' ? manPrice_(r.sale / 1e4) : trade === '전세' ? manPrice_(p.deposit) : manPrice_(p.deposit) + ' / ' + (p.rent || 0);
  r.title = [((it.addressOrigin || {}).localText || ''), it.serviceType, trade, priceTxt].filter(Boolean).join(' ') + (it.title ? ' · ' + it.title : '');
  return finishTrade_(r);
}

/* ---------- 다방 ---------- */

function fetchDabang_(id) {
  const j = fetchJson_('https://www.dabangapp.com/api/3/new-room/detail?room_id=' + id + '&api_version=3.0.1&call_type=web&version=1',
    { Referer: 'https://www.dabangapp.com/' });
  const rm = j.room || {};
  const pi = (rm.price_info && rm.price_info[0]) || [];
  const trade = { 0: '월세', 1: '전세', 2: '매매' }[rm.selling_type] || '알 수 없음';
  const loc = rm.location || rm.random_location || [];
  const flNum = function (s) { const m = String(s || '').match(/(\d+)/); return m ? Number(m[1]) : ''; };
  const fl = String(rm.room_floor_str || '').replace(/층$/, '');
  const r = {
    source: 'dabang', articleNo: String(rm.seq || id), url: 'https://www.dabangapp.com/room/' + id,
    trade: trade,
    deposit: trade === '매매' ? '' : (Number(pi[0]) || 0) * 1e4,
    monthly: trade === '월세' ? (Number(pi[1]) || 0) * 1e4 : (trade === '전세' ? 0 : ''),
    sale: trade === '매매' ? (Number(pi[0]) || 0) * 1e4 : '',
    building: rm.room_type_str || '',
    mgmt: rm.maintenance_cost != null ? Number(rm.maintenance_cost) : '',
    floor: fl, floors: flNum(rm.building_floor_str),
    area: Number(rm.room_size) || '', supplyArea: Number(rm.provision_size) || '',
    rooms: Number(rm.beds_num) || ROOMS_[rm.room_type_str] || '', baths: Number(rm.bath_num) || '',
    direction: rm.direction_str ? rm.direction_str.replace(/향?$/, '향') + (rm.direction_measurement_base_type_str ? ' (' + rm.direction_measurement_base_type_str + ' 기준)' : '') : '',
    elevator: rm.elevator_str ? (/있|가능/.test(rm.elevator_str) ? '있음' : '없음') : '알 수 없음',
    parking: rm.parking_str ? (/불가|없/.test(rm.parking_str) ? '불가' : '가능') : (rm.parking === true ? '가능' : rm.parking === false ? '불가' : '알 수 없음'),
    parkingDetail: rm.parking_num ? '총 ' + rm.parking_num + '대' : '',
    address: rm.full_road_address_str || rm.full_jibun_address_str || rm.address || '',
    lat: loc[1] || '', lng: loc[0] || '',
    approval: rm.building_approval_date_str || '', moveIn: rm.moving_date || '',
    pet: '', loan: rm.loan_str && rm.loan_str !== '-' ? rm.loan_str : '',
    usage: (rm.building_use_types_str || []).join(', '),
    violation: rm.is_non_compliant_building === true ? '해당' : rm.is_non_compliant_building === false ? '아님' : '',
    options: (rm.room_options || []).map(function (o) { return o.name; }).join(', '),
    agent: (j.agent || {}).name || '',
    image: '',
    _text: [rm.title, rm.memo].filter(Boolean).join('\n') // 대출 문구 판정용 (저장 안 함)
  };
  const im = (j.image_list || rm.photos || [])[0];
  r.image = typeof im === 'string' ? im : (im && (im.url || im.origin_url || im.photo_url)) || '';
  if (typeof r.image !== 'string') r.image = '';
  r.areaPy = r.area ? Math.round(r.area / 3.3058 * 10) / 10 : '';
  r.title = [rm.address, rm.room_type_str, trade, rm.price_title].filter(Boolean).join(' ') + (rm.title ? ' · ' + rm.title : '');
  return finishTrade_(r);
}

/* ---------- 당근 ---------- */

function fetchDaangn_(id) {
  const url = 'https://realty.daangn.com/articles/' + id;
  const res = UrlFetchApp.fetch(url, {
    muteHttpExceptions: true, followRedirects: true,
    headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36', 'Accept-Language': 'ko-KR,ko;q=0.9' }
  });
  const code = res.getResponseCode();
  if (code === 404) throw new Error('삭제되었거나 없는 매물입니다');
  if (code !== 200) throw new Error('매물 페이지를 불러오지 못했습니다 (HTTP ' + code + ')');
  const item = parseDaangnHtml_(res.getContentText('UTF-8'), url);
  if (!item.title) throw new Error('매물 정보를 읽지 못했습니다. 페이지 구조가 바뀌었을 수 있습니다');
  item.source = 'daangn';
  return item;
}

/** 출처별 수집. 자동 수집이 불가능한 출처는 null */
function fetchListing_(src) {
  if (src.source === 'daangn') return fetchDaangn_(src.id);
  if (src.source === 'zigbang') return fetchZigbang_(src.id);
  if (src.source === 'dabang') return fetchDabang_(src.id);
  return null;
}
