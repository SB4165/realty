/**
 * 카카오 로컬 API: 주소 → 좌표, 가까운 지하철역 보충.
 * 버스정류장은 카카오 로컬 API가 제공하지 않아(검색 결과 0건 확인) 화면(브라우저)에서
 * OpenStreetMap(Overpass)로 조회한다. Overpass는 Google 서버에서 접속이 막혀 있다.
 * 도보 시간 = 직선거리 ÷ 분당 67m(시속 4km) 추정.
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

/** 좌표가 없으면 주소로 좌표를 찾고, 지하철 정보가 없으면 가까운 역을 채운다 */
function kakaoGeo_(item) {
  const out = {};
  try {
    if (!prop_('KAKAO_KEY')) return out;
    let x = Number(item.lng), y = Number(item.lat);
    if ((!x || !y) && item.address) {
      const addr = String(item.address).replace(/\s*\(.*\)\s*$/, '').trim();
      let d = (kakao_('/v2/local/search/address.json', { query: addr }) || {}).documents;
      if (!d || !d.length) d = (kakao_('/v2/local/search/keyword.json', { query: addr }) || {}).documents;
      if (d && d.length) { x = Number(d[0].x); y = Number(d[0].y); out.lat = y; out.lng = x; }
    }
    if (!x || !y) return out;
    if (!item.subway) {
      const s = kakao_('/v2/local/search/category.json', { category_group_code: 'SW8', x: x, y: y, radius: 2000, sort: 'distance', size: 1 });
      const st = s && s.documents && s.documents[0];
      if (st) {
        out.subway = st.place_name;
        out.subwayMin = walkMin_(st.distance);
      }
    }
  } catch (e) {
    // 위치 정보 실패는 등록을 막지 않음
  }
  return out;
}
