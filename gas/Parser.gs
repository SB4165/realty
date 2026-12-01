/**
 * 당근부동산 매물 페이지 파서.
 * 순수 함수(parseDaangnHtml_)는 브라우저에서도 같은 코드로 테스트 가능하도록 GAS 전용 API를 쓰지 않는다.
 */

function articleIdFromUrl_(url) {
  const m = String(url || '').match(/realty\.daangn\.com\/articles\/(\d+)/);
  return m ? m[1] : '';
}

function decodeEntities_(s) {
  return s
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'")
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(Number(n)); })
    .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
    .replace(/&amp;/g, '&');
}

function htmlToLines_(html) {
  let s = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, '\n');
  s = decodeEntities_(s);
  return s.split('\n').map(function (x) { return x.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
}

/** "2억 6,300" → 263000000, "15만원" → 150000, 단위 없는 숫자는 만원 단위로 간주 */
function krw_(str) {
  if (str == null) return '';
  let s = String(str).replace(/[,\s원]/g, '');
  if (!s || /없음|^-$/.test(s)) return 0;
  let total = 0, matched = false;
  const eok = s.match(/(\d+(?:\.\d+)?)억/);
  if (eok) { total += Number(eok[1]) * 1e8; matched = true; s = s.slice(s.indexOf('억') + 1); }
  const man = s.match(/(\d+(?:\.\d+)?)만?/);
  if (man) { total += Number(man[1]) * 1e4; matched = true; }
  return matched ? Math.round(total) : '';
}

/** JSON-LD에서 매물(RealEstateListing)과 위치(geo 보유 노드)를 찾는다 */
function ldNodes_(html) {
  const re = /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  const out = { listing: null, place: null };
  let m;
  while ((m = re.exec(html))) {
    try {
      const j = JSON.parse(m[1]);
      const graph = j['@graph'] || [j];
      for (let i = 0; i < graph.length; i++) {
        const t = [].concat(graph[i]['@type'] || []);
        if (!out.listing && t.indexOf('RealEstateListing') >= 0) out.listing = graph[i];
        if (!out.place && graph[i].geo) out.place = graph[i];
      }
    } catch (e) { /* skip */ }
  }
  return out;
}

function parseDaangnHtml_(html, url) {
  const lines = htmlToLines_(html);
  const nodes = ldNodes_(html);
  const ld = nodes.listing || {};
  const place = nodes.place || {};
  const offers = ld.offers || {};
  const r = { url: url || ld.url || '' };

  const after = function (label, from) {
    const i = lines.indexOf(label, from || 0);
    return i >= 0 && i + 1 < lines.length ? lines[i + 1] : '';
  };
  const findLine = function (re) {
    for (let i = 0; i < lines.length; i++) if (re.test(lines[i])) return lines[i];
    return '';
  };

  // 제목
  const tm = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  r.title = (ld.name || (tm ? decodeEntities_(tm[1]) : '')).replace(/\s*\|\s*당근부동산\s*$/, '').trim();

  // 거래유형 / 가격
  const tradeM = r.title.match(/(월세|전세|매매|단기)\s+([0-9억만,\s]+?)(?:\s*\/\s*([0-9억만,\s]+?)(?:만원|원)?)?$/);
  const trade = tradeM ? tradeM[1] : '';
  let deposit = '', monthly = '', sale = '';
  const p = Number(offers.price);
  const pm = Number((offers.priceSpecification || {}).price);
  if (trade === '매매') {
    sale = p || (tradeM ? krw_(tradeM[2]) : '');
  } else {
    deposit = p || (tradeM ? krw_(tradeM[2]) : '');
    monthly = pm || (tradeM && tradeM[3] ? krw_(tradeM[3]) : 0);
  }
  let tradeType = trade;
  if (trade === '월세' && deposit && monthly && deposit >= monthly * 100) tradeType = '전월세';
  r.trade = tradeType || '알 수 없음';
  r.deposit = deposit;
  r.monthly = monthly;
  r.sale = sale;

  // 건물유형: description "지역 · 빌라(투룸 이상) · 월세 ..."
  const descParts = String(ld.description || '').split(' · ');
  r.building = descParts.length > 1 ? descParts[1] : '';

  const detailStart = Math.max(0, lines.indexOf('상세정보'));

  // 관리비
  const mf = after('관리비', detailStart);
  r.mgmt = mf ? krw_(mf) : '';

  // 층
  const fl = after('층', detailStart);
  const flm = fl.match(/^(.+?)층?\s*\/\s*(\d+)층/);
  r.floor = flm ? flm[1].replace(/층$/, '') : fl;
  r.floors = flm ? Number(flm[2]) : '';

  // 면적
  const ex = after('전용면적', detailStart);
  const exm = ex.match(/([\d.]+)\s*m²/);
  r.area = exm ? Number(exm[1]) : '';
  r.areaPy = r.area ? Math.round(r.area / 3.3058 * 10) / 10 : '';
  const sp = after('공급면적', detailStart);
  const spm = sp.match(/([\d.]+)\s*m²/);
  r.supplyArea = spm ? Number(spm[1]) : '';

  // 방/욕실
  const rb = after('방/욕실 수', detailStart);
  const room = rb.match(/방\s*(\d+)/), bath = rb.match(/욕실\s*(\d+)/);
  r.rooms = room ? Number(room[1]) : '';
  r.baths = bath ? Number(bath[1]) : '';

  r.direction = after('방향', detailStart);

  // 엘리베이터 / 주차 (상단 요약)
  const pi = lines.indexOf('총 주차 대수', detailStart);
  r.parkingDetail = pi >= 0 ? lines[pi + 1] + (/^\(/.test(lines[pi + 2] || '') ? ' ' + lines[pi + 2] : '') : '';
  const pk = findLine(/^주차\s*(가능|불가|불가능|안됨|없음)$/);
  if (pk) r.parking = /주차\s*가능$/.test(pk) ? '가능' : '불가';
  else if (r.parkingDetail) r.parking = /불가|없음/.test(r.parkingDetail) ? '불가' : '가능';
  else r.parking = '알 수 없음';

  // 주소 / 좌표
  r.address = after('위치') || ((place.address || {}).streetAddress || '');
  r.lat = place.geo ? Number(place.geo.latitude) : '';
  r.lng = place.geo ? Number(place.geo.longitude) : '';

  // 지하철 (당근 표기: "석촌고분역" "⸱" "도보 5분")
  r.subway = ''; r.subwayMin = '';
  for (let i = 0; i < lines.length; i++) {
    const w = lines[i].match(/^도보\s*(\d+)\s*분$/);
    if (!w) continue;
    for (let k = i - 1; k >= Math.max(0, i - 3); k--) {
      if (/역$/.test(lines[k])) { r.subway = lines[k]; r.subwayMin = Number(w[1]); break; }
    }
    if (r.subway) break;
  }

  // 시설(옵션)
  const fs = lines.indexOf('시설 정보'), fe = lines.indexOf('위치', fs);
  r.options = fs >= 0 && fe > fs ? lines.slice(fs + 1, fe).filter(function (x) { return x.length <= 15; }).join(', ') : '';

  // 엘리베이터: 상단 요약 → 시설 정보 순
  const ev = findLine(/^엘리베이터\s*(있음|없음)$/);
  if (ev) r.elevator = /있음/.test(ev) ? '있음' : '없음';
  else r.elevator = /(^|, )엘리베이터(,|$)/.test(r.options) ? '있음' : '알 수 없음';

  r.approval = after('사용승인일 (연식)', detailStart);
  r.moveIn = after('입주 가능일', detailStart);
  r.pet = after('반려동물', detailStart);
  r.loan = after('대출가능여부', detailStart);
  r.usage = after('건축물 용도', detailStart);
  r.violation = lines.indexOf('위반건축물', detailStart) >= 0 ? after('위반건축물', detailStart) : '';
  r.articleNo = after('매물번호', detailStart) || articleIdFromUrl_(r.url);
  r.agent = (offers.seller && offers.seller.name) || '직거래/알 수 없음';
  r.image = [].concat(ld.image || [])[0] || '';
  return r;
}
