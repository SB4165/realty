/* 붙여넣기 분석(피터팬·네이버 등) + 버스정류장 조회(OpenStreetMap Overpass, 브라우저에서 직접) */
(function () {
  'use strict';

  /** "2억 6,300" → 263000000, "15만원" → 150000, 단위 없는 숫자는 만원 */
  function krw(str) {
    if (str == null) return '';
    let s = String(str).replace(/[,\s원]/g, '');
    if (!s) return '';
    if (/없음/.test(s)) return 0;
    let total = 0, ok = false;
    const e = s.match(/(\d+(?:\.\d+)?)억/);
    if (e) { total += Number(e[1]) * 1e8; ok = true; s = s.slice(s.indexOf('억') + 1); }
    const m = s.match(/(\d+(?:\.\d+)?)만?/);
    if (m) { total += Number(m[1]) * 1e4; ok = true; }
    return ok ? Math.round(total) : '';
  }

  const OPTION_WORDS = ['에어컨', '냉장고', '세탁기', '건조기', '인덕션', '가스레인지', '전자레인지', '하이라이트', '침대', '책상', '옷장', '붙박이장', '신발장', '싱크대', '비데', 'TV', '식기세척기', '엘리베이터'];

  /** 매물 페이지 텍스트 → 항목 추정 */
  function parsePasted(text) {
    let src = String(text || '');
    // 앱 공유 문구가 한 줄 입력칸에서 붙어 들어온 경우 항목별로 다시 나눔
    if ((src.match(/\n/g) || []).length < 3) {
      src = src.replace(/https?:\/\/\S+/g, '\n')
        .replace(/\s*((?:위치|주소|건물\s*형태|가격|관리비)\s*[:：])/g, '\n$1')
        .replace(/\s+((?:원룸|투룸|쓰리룸|포룸|오피스텔)\s+(?:전세|월세|매매|반전세)\s)/g, '\n$1');
    }
    const lines = src.split(/\r?\n/).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const T = lines.join('\n');
    const after = (re) => {
      for (let i = 0; i < lines.length; i++) {
        if (re.test(lines[i])) {
          const same = lines[i].replace(re, '').replace(/^[\s:：]+/, '').trim();
          if (same) return same;
          return lines[i + 1] || '';
        }
      }
      return '';
    };
    const r = {};

    // 거래유형 + 가격
    let tm = T.match(/\[(전세|월세|매매|반전세|단기임대)\]\s*([\d억만,\s]+?)(?:\s*\/\s*([\d,]+))?(?:\n|$|\s*\|)/);
    if (!tm) tm = T.match(/(?:^|\n|\s)(전세|월세|매매|반전세)\s+([\d,]+억(?:\s*[\d,]+)?(?:만원?)?|[\d,]+(?:만원?)?)(?:\s*\/\s*([\d,]+)(?:만원?)?)?/);
    const tradeLine = after(/^거래(방식|유형|종류)$/);
    let trade = tm ? tm[1] : (tradeLine.match(/전세|월세|매매|반전세/) || [''])[0];
    if (trade === '반전세') trade = '월세';
    // 피터팬 앱 공유 문구: "가격: 3억 4,100" (거래유형 없음 → '/' 있으면 월세, 없으면 전세)
    const pp = !tm && !tradeLine && T.match(/(?:^|\n)가격\s*[:：]\s*([\d억만,\s]+?)(?:\s*\/\s*([\d,]+)\s*만?원?)?\s*(?:\n|$)/);
    if (pp) {
      trade = trade || (pp[2] ? '월세' : '전세');
      if (trade === '매매') r.sale = krw(pp[1]); else { r.deposit = krw(pp[1]); r.monthly = pp[2] ? krw(pp[2]) : 0; }
    }
    if (trade) r.trade = trade;
    if (tm) {
      const a = krw(tm[2]), b = tm[3] ? krw(tm[3]) : '';
      if (trade === '매매') r.sale = a; else { r.deposit = a; r.monthly = trade === '월세' ? (b || 0) : 0; }
    } else if (tradeLine) {
      const pl = lines[lines.findIndex(l => /^거래(방식|유형|종류)$/.test(l)) + 2] || '';
      const pm = pl.match(/([\d억만,\s]+)(?:\s*\/\s*([\d,]+))?/);
      if (pm) { if (trade === '매매') r.sale = krw(pm[1]); else { r.deposit = krw(pm[1]); r.monthly = pm[2] ? krw(pm[2]) : 0; } }
    }

    // 관리비
    const mg = T.match(/관리비[^\n\d]{0,20}?([\d.,]+)\s*만/) || T.match(/관리비\s*\n?\s*([\d.,]+)\s*만/);
    if (mg) r.mgmt = Math.round(Number(mg[1].replace(/,/g, '')) * 1e4);
    else if (/관리비\s*\n?\s*없음/.test(T)) r.mgmt = 0;

    // 면적
    const flat = T.replace(/m\s*\n\s*2/g, '㎡').replace(/m²|m2(?![\d])/g, '㎡');
    const pair = flat.match(/([^\n]*?)\n?\s*([\d.]+)\s*㎡\s*\/\s*([\d.]+)\s*㎡/);
    if (pair) {
      const ctx = (pair[1] || '') + (flat.slice(Math.max(0, pair.index - 30), pair.index));
      const a = Number(pair[2]), b = Number(pair[3]);
      if (/(공급|계약)\s*\/\s*전용/.test(ctx)) { r.area = b; r.supplyArea = a; }
      else { r.area = Math.min(a, b); r.supplyArea = Math.max(a, b); }
    } else {
      const ex = flat.match(/전용[^\d\n]{0,8}([\d.]+)\s*㎡/);
      if (ex) r.area = Number(ex[1]);
    }

    // 층
    const fm = T.match(/(지하\d+|반지하|옥탑|저|중|고|\d+)\s*층?\s*\/\s*(\d+)\s*층/);
    if (fm) { r.floor = fm[1]; r.floors = Number(fm[2]); }

    // 방/욕실
    const rb = T.match(/(?:방|방수)\s*\/?\s*(?:욕실|욕실수|화장실)(?:개수|수)?\s*\n?\s*(\d+)\s*개?\s*\/\s*(\d+)\s*개?/) ||
      T.match(/방\s*(\d+)\s*개?[^\n\d]{0,6}(?:욕실|화장실)\s*(\d+)/);
    if (rb) { r.rooms = Number(rb[1]); r.baths = Number(rb[2]); }
    else { const rt = T.match(/(원룸|투룸|쓰리룸|포룸)/); if (rt) r.rooms = { 원룸: 1, 투룸: 2, 쓰리룸: 3, 포룸: 4 }[rt[1]]; }
    const bt = T.match(/(?:^|\n)건물\s*(?:형태|유형)\s*[:：]\s*([^\n]+)/);
    if (bt) r.building = bt[1].trim();

    // 방향
    const dir = T.match(/((?:거실|안방|주실)\s*\/\s*)?([동서남북]{1,2}향)/);
    if (dir) r.direction = dir[2] + (dir[1] ? ' (' + dir[1].replace(/[\s/]/g, '') + ' 기준)' : '');

    // 엘리베이터 / 주차 / 반려동물 / 위반건축물
    if (/엘리베이터\s*(없음|X|불가)/.test(T)) r.elevator = '없음';
    else if (/엘리베이터/.test(T)) r.elevator = '있음';
    const pk = T.match(/주차\s*\n?\s*(가능|불가능|불가|없음)/) || T.match(/주차(가능|불가)/);
    if (pk) r.parking = /가능/.test(pk[1]) && !/불가/.test(pk[1]) ? '가능' : '불가';
    const pkn = T.match(/(?:총\s*)?주차\s*대수\s*\n?\s*(\d+)\s*대/);
    if (pkn) r.parkingDetail = '총 ' + pkn[1] + '대';
    const pet = T.match(/반려동물[^\n가불협]{0,6}(가능|불가능|불가|협의)/);
    if (pet) r.pet = pet[1];
    const vio = T.match(/위반건축물[^\n]{0,8}?(아님|해당|없음|있음)/);
    if (vio) r.violation = /해당|있음/.test(vio[1]) ? '해당' : '아님';

    // 날짜
    const ap = T.match(/사용승인일?\s*\n?\s*(\d{4}[.\-/]\s*\d{1,2}[.\-/]\s*\d{1,2})/);
    if (ap) r.approval = ap[1].replace(/\s/g, '');
    const mv = after(/^입주\s*가능일$/);
    if (mv) r.moveIn = mv.replace(/\s+/g, ' ');
    const loan = T.match(/융자금\s*\n?\s*([^\n]+)/);
    if (loan) r.loan = '융자금: ' + loan[1];

    // 주소
    const loc = T.match(/(?:^|\n)(?:위치|주소)\s*[:：]\s*([^\n]+)/);
    const ad = loc ? [loc[0], loc[1].trim()] : T.match(/((?:서울|경기|인천|부산|대구|광주|대전|울산|세종|강원|충청|충북|충남|전라|전북|전남|경상|경북|경남|제주)[가-힣]*\s+[가-힣]+(?:시|군|구)(?:\s+[가-힣]+(?:구))?\s+[가-힣0-9]+(?:동|읍|면|가|로|길)(?:\s*[\d-]+)?)/);
    if (ad) r.address = ad[1];

    // 옵션
    const opts = OPTION_WORDS.filter(w => T.indexOf(w) >= 0);
    if (opts.length) r.options = opts.join(', ');

    // 제목
    const head = lines.find(l => /\[(전세|월세|매매|반전세)\]/.test(l)) || lines.find(l => /(전세|월세|매매)\s+[\d,]+억?/.test(l) && l.length < 60);
    if (head) r.title = head.replace(/\s*\|.*$/, '');
    // 공유 문구용 제목: "삼전동 투룸 전세 3억2500"
    if (r.title && r.address && lines.length < 12 && r.title.length < 30 && r.title.indexOf(r.address.split(' ').pop()) < 0) r.title = r.address.split(' ').pop() + ' ' + r.title;
    if (!r.title && pp) r.title = [r.address && r.address.split(' ').pop(), r.building, r.trade, pp[1].trim() + (pp[2] ? ' / ' + pp[2] : '')].filter(Boolean).join(' ');
    return r;
  }

  /* ---------- 버스정류장 (Overpass) ---------- */
  const MIRRORS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

  function distM(a, b) {
    const R = 6371000, rad = x => x * Math.PI / 180;
    const dl = rad(b.lat - a.lat), dn = rad(b.lon - a.lon);
    const s = Math.sin(dl / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dn / 2) ** 2;
    return Math.round(2 * R * Math.asin(Math.sqrt(s)));
  }

  async function findBus(lat, lng) {
    lat = Number(lat); lng = Number(lng);
    if (!lat || !lng) throw new Error('좌표가 없어 버스정류장을 찾을 수 없습니다');
    const q = `[out:json][timeout:40];(node(around:800,${lat},${lng})[highway=bus_stop];node(around:800,${lat},${lng})[public_transport=platform][bus=yes];);out body;`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 70000);
    const one = u => fetch(u + '?data=' + encodeURIComponent(q), { signal: ctrl.signal })
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(j => { if (!Array.isArray(j.elements)) throw new Error('bad'); return j; });
    let j;
    try { j = await Promise.any(MIRRORS.map(one)); }
    catch (e) { throw new Error('버스정류장 서버 응답이 없습니다. 잠시 후 다시 시도하세요'); }
    finally { clearTimeout(timer); ctrl.abort(); }
    const here = { lat, lon: lng };
    const best = j.elements
      .map(e => ({ name: (e.tags && (e.tags.name || e.tags['name:ko'])) || '이름 없는 정류장', ref: e.tags && (e.tags.ref || e.tags.local_ref), m: distM(here, e) }))
      .sort((a, b) => a.m - b.m)[0];
    if (!best) return { busStop: '반경 800m 내 없음', busM: '', busMin: '' };
    return { busStop: best.name + (best.ref ? ' (' + best.ref + ')' : ''), busM: best.m, busMin: Math.max(1, Math.round(best.m / 67)) };
  }

  window.Extra = { parsePasted, findBus, krw };
})();
