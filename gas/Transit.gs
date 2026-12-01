/**
 * 카카오 로컬 API로 가까운 버스정류장(필요 시 지하철역) 조회.
 * KAKAO_KEY가 없거나 실패하면 빈 값 → 화면에는 "알 수 없음".
 * 거리 = 직선거리, 도보 시간 = 분당 67m(시속 4km) 기준 추정.
 */

function kakao_(path, params) {
  const key = prop_('KAKAO_KEY');
  if (!key) return null;
  const q = Object.keys(params).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
  const res = UrlFetchApp.fetch('https://dapi.kakao.com' + path + '?' + q, {
    headers: { Authorization: 'KakaoAK ' + key },
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) return null;
  return JSON.parse(res.getContentText());
}

function walkMin_(m) {
  return Math.max(1, Math.round(Number(m) / 67));
}

function transit_(item) {
  const out = {};
  try {
    if (!prop_('KAKAO_KEY')) return out;
    let x = item.lng, y = item.lat;

    // 좌표가 없으면 주소로 좌표 변환
    if ((!x || !y) && item.address) {
      const addr = String(item.address).replace(/\s*\(.*\)\s*$/, '');
      const g = kakao_('/v2/local/search/address.json', { query: addr });
      const d = g && g.documents && g.documents[0];
      if (d) { x = Number(d.x); y = Number(d.y); out.lat = y; out.lng = x; }
    }
    if (!x || !y) return out;

    // 버스정류장
    const b = kakao_('/v2/local/search/keyword.json', { query: '버스정류장', x: x, y: y, radius: 1000, sort: 'distance', size: 15 });
    const docs = (b && b.documents) || [];
    const bus = docs.filter(function (d) { return /버스정류장/.test(d.category_name || ''); })[0] || docs[0];
    if (bus) {
      out.busStop = bus.place_name;
      out.busM = Number(bus.distance);
      out.busMin = walkMin_(bus.distance);
    }

    // 당근에 지하철 정보가 없을 때만 보충
    if (!item.subway) {
      const s = kakao_('/v2/local/search/category.json', { category_group_code: 'SW8', x: x, y: y, radius: 2000, sort: 'distance', size: 1 });
      const st = s && s.documents && s.documents[0];
      if (st) {
        out.subway = st.place_name;
        out.subwayMin = walkMin_(st.distance);
      }
    }
  } catch (e) {
    // 교통정보 실패는 등록을 막지 않음
  }
  return out;
}
