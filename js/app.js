/* 부동산 매물 앱 */
(function () {
  'use strict';

  const API = (window.REALTY_CONFIG || {}).API_URL || '';
  const STATUSES = ['관심', '연락', '방문예정', '방문완료', '계약', '제외'];
  const SOURCES = { daangn: '당근', zigbang: '직방', dabang: '다방', peterpan: '피터팬', naver: '네이버' };
  const srcOf = r => r.source || (/daangn/.test(r.url || '') ? 'daangn' : '');
  const srcLabel = r => SOURCES[srcOf(r)] || '기타';
  const riskBadge = r => r.risk ? `<span class="badge risk risk-${esc(r.risk)}" title="${esc(r.riskNote || '')}">대출 ${esc(r.risk)}</span>` : '';
  const srcBadge = r => `<span class="badge src src-${esc(srcOf(r) || 'etc')}">${esc(srcLabel(r))}</span>`;
  const $ = s => document.querySelector(s);
  const U = '<span class="unk">알 수 없음</span>';
  const isBlank = v => v === '' || v == null;

  /* ---------- 포맷 ---------- */
  const Fmt = {
    /** 원 → "2억 6,300" / "6,300" (만원 단위, 단위 글자 없음) */
    manShort(won) {
      if (isBlank(won) || isNaN(won)) return '';
      const man = Math.round(Number(won) / 1e4);
      const e = Math.floor(man / 1e4), r = man % 1e4;
      return e ? (r ? `${e}억 ${r.toLocaleString()}` : `${e}억`) : man.toLocaleString();
    },
    /** 원 → "2억 6,300만원" */
    man(won) {
      if (isBlank(won) || isNaN(won)) return '';
      const man = Math.round(Number(won) / 1e4);
      if (man === 0) return Number(won) ? Math.round(won).toLocaleString() + '원' : '0원';
      const e = Math.floor(man / 1e4), r = man % 1e4;
      return e ? (r ? `${e}억 ${r.toLocaleString()}만원` : `${e}억원`) : `${man.toLocaleString()}만원`;
    },
    won(n) { return Math.round(Number(n) || 0).toLocaleString() + '원'; },
    /** 표용: "2억 6,300 / 15" */
    price(r) {
      if (r.trade === '매매') return Fmt.manShort(r.sale);
      if (r.trade === '전세') return Fmt.manShort(r.deposit);
      return `${Fmt.manShort(r.deposit) || 0} / ${Math.round((Number(r.monthly) || 0) / 1e4).toLocaleString()}`;
    },
    /** 상세/카드용 */
    priceLong(r) {
      if (r.trade === '매매') return '매매 ' + Fmt.man(r.sale);
      if (r.trade === '전세') return '전세 ' + Fmt.man(r.deposit);
      return `보증금 ${Fmt.man(r.deposit)} / 월 ${Fmt.man(r.monthly)}`;
    },
    priceSort(r) { return Number(r.trade === '매매' ? r.sale : r.deposit) || 0; },
    fixedMonthly(r) { return (Number(r.monthly) || 0) + (Number(r.mgmt) || 0); },
    dir(s) { return String(s || '').replace(/\s*\(.*?\)\s*/g, '').trim(); },
    approval(s) {
      const m = String(s || '').match(/(\d{4})년\s*(\d{1,2})월(?:.*?(\d+년차))?/);
      return m ? `${m[1]}.${m[2].padStart(2, '0')}${m[3] ? ` (${m[3]})` : ''}` : String(s || '');
    },
    subway(r) { return r.subway ? `${r.subway} 도보 ${r.subwayMin}분` : ''; },
    bus(r) { return r.busStop ? `${r.busStop} ${Number(r.busM).toLocaleString()}m (도보 ${r.busMin}분)` : ''; },
    area(r) { return r.areaPy ? `${r.areaPy}평 (${r.area}㎡)` : ''; },
    floor(r) { return isBlank(r.floor) ? '' : `${r.floor}${/^\d+$/.test(r.floor) ? '층' : ''}${r.floors ? ' / ' + r.floors + '층' : ''}`; },
    rooms(r) { return isBlank(r.rooms) ? '' : `방 ${r.rooms} / 욕실 ${isBlank(r.baths) ? '?' : r.baths}`; },
    stars(n) { n = Number(n) || 0; return n ? '★'.repeat(n) + '☆'.repeat(5 - n) : ''; },
    mapUrl(r) {
      return r.lat && r.lng
        ? `https://map.kakao.com/link/map/${encodeURIComponent(String(r.address || r.title).replace(/,/g, ' '))},${r.lat},${r.lng}`
        : `https://map.kakao.com/?q=${encodeURIComponent(r.address || '')}`;
    }
  };
  window.Fmt = Fmt;
  const or = (txt) => txt ? esc(txt) : U;

  /* ---------- 토스트 / 로딩 / 모달 ---------- */
  let toastTimer;
  function toast(msg, err) {
    let t = $('#toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
    t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, err ? 4500 : 2500);
  }
  function loading(msg) {
    let l = $('#loading');
    if (!msg) { if (l) l.remove(); return; }
    if (!l) { l = document.createElement('div'); l.id = 'loading'; l.className = 'loading'; document.body.appendChild(l); }
    l.innerHTML = `<div class="spinner"></div><div>${esc(msg)}</div>`;
  }

  const modals = [];
  function modal({ title, body, actions = [], cls = '', closable = true, sheet = false, onClose }) {
    const bg = document.createElement('div');
    bg.className = 'modal-bg' + (sheet ? ' sheet' : '');
    bg.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true"><header><h2>${esc(title)}</h2>${closable ? '<button class="x" data-m="x" aria-label="닫기">✕</button>' : ''}</header><div class="body"></div>${actions.length ? '<footer></footer>' : ''}</div>`;
    const b = bg.querySelector('.body');
    if (typeof body === 'string') b.innerHTML = body; else if (body) b.appendChild(body);
    const close = () => { bg.remove(); const i = modals.indexOf(m); if (i >= 0) modals.splice(i, 1); if (onClose) onClose(); };
    const m = { el: bg, close, closable };
    const footer = bg.querySelector('footer');
    actions.forEach(a => {
      const btn = document.createElement('button');
      btn.className = 'btn ' + (a.cls || ''); btn.textContent = a.label;
      btn.onclick = () => (a.onClick ? a.onClick(close, bg) : close());
      footer.appendChild(btn);
    });
    const x = bg.querySelector('[data-m="x"]'); if (x) x.onclick = close;
    document.body.appendChild(bg); modals.push(m);
    return m;
  }
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !modals.length || document.querySelector('.fpop')) return;
    const top = modals[modals.length - 1]; if (top.closable) top.close();
  });
  function confirmBox(title, html, ok = '예', cancel = '아니오', danger = false) {
    return new Promise(res => {
      modal({
        title, body: html, cls: 'sm', onClose: () => res(false),
        actions: [
          { label: cancel, onClick: c => c() },
          { label: ok, cls: danger ? 'danger primary' : 'primary', onClick: (c) => { res(true); c(); } }
        ]
      });
    });
  }

  /* ---------- API ---------- */
  const PIN_KEY = 'realty-pin', CACHE_KEY = 'realty-cache';
  const getPin = () => localStorage.getItem(PIN_KEY) || '';
  async function api(action, data) {
    if (!API) throw new Error('서버 주소가 아직 설정되지 않았습니다');
    let res;
    try {
      res = await fetch(API, { method: 'POST', body: JSON.stringify(Object.assign({ action, pin: getPin() }, data || {})) });
    } catch (e) { throw new Error('서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요'); }
    let j;
    try { j = await res.json(); } catch (e) { throw new Error('서버 응답을 읽지 못했습니다 (배포 설정 확인 필요)'); }
    if (!j.ok) {
      const msg = String(j.error || '오류');
      if (msg.startsWith('AUTH:')) { localStorage.removeItem(PIN_KEY); const err = new Error(msg.slice(5)); err.auth = true; throw err; }
      throw new Error(msg);
    }
    return j;
  }

  function askPin(msg) {
    return new Promise(resolve => {
      const body = document.createElement('form');
      body.innerHTML = `<p style="margin:0 0 10px">${esc(msg || '접속 PIN을 입력하세요')}</p>
        <input type="password" inputmode="numeric" autocomplete="current-password" style="width:100%;font-size:20px;padding:12px;border:1px solid var(--line);border-radius:10px;letter-spacing:6px;text-align:center" required>
        <p class="note" style="margin:8px 0 0">PIN은 이 기기에만 저장됩니다.</p>`;
      const m = modal({ title: '🔒 부동산 매물', body, cls: 'sm', closable: false, actions: [{ label: '확인', cls: 'primary', onClick: () => body.requestSubmit() }] });
      const inp = body.querySelector('input');
      setTimeout(() => inp.focus(), 50);
      body.onsubmit = async e => {
        e.preventDefault();
        localStorage.setItem(PIN_KEY, inp.value.trim());
        try { loading('확인 중…'); await api('auth'); m.close(); resolve(); }
        catch (err) { body.querySelector('p').textContent = err.message; inp.value = ''; inp.focus(); }
        finally { loading(); }
      };
    });
  }

  async function call(action, data) {
    try { return await api(action, data); }
    catch (e) {
      if (e.auth) { await askPin(e.message); return api(action, data); }
      throw e;
    }
  }

  /* ---------- 데이터 ---------- */
  let items = LS.get(CACHE_KEY, []);
  const save = () => LS.set(CACHE_KEY, items);
  const byId = id => items.find(x => String(x.id) === String(id));
  function setItems(list) { items = list; save(); grid.setData(items); window.Calc && Calc.setItems(items); }

  async function load(silent) {
    if (!silent) loading('불러오는 중…');
    try { const j = await call('list'); setItems(j.items.slice().reverse()); }
    catch (e) { toast(e.message, true); }
    finally { loading(); }
  }

  /* ---------- 표 ---------- */
  const columns = [
    { key: 'title', label: '매물', width: 260, min: 120, html: r => `<a class="ttl" data-act="open" data-id="${esc(r.id)}">${esc(r.title)}</a>` },
    { key: 'source', label: '출처', width: 72, value: r => srcLabel(r), html: r => srcBadge(r) },
    { key: 'status', label: '상태', width: 84, html: r => `<span class="badge s-${esc(r.status)}">${esc(r.status)}</span>` },
    { key: 'trade', label: '거래', width: 78, html: r => `<span class="badge t-${esc(r.trade)}">${esc(r.trade)}</span>` },
    { key: 'price', label: '가격(만원)', width: 140, num: true, value: r => Fmt.price(r), sort: r => Fmt.priceSort(r), xv: r => Fmt.priceSort(r) },
    { key: 'monthly', label: '월세(만원)', width: 90, num: true, value: r => r.trade === '매매' || r.trade === '전세' ? '' : Math.round((Number(r.monthly) || 0) / 1e4).toLocaleString(), sort: r => Number(r.monthly) || 0, xv: r => Number(r.monthly) || '' },
    { key: 'mgmt', label: '관리비(만원)', width: 96, num: true, value: r => isBlank(r.mgmt) ? '' : (Number(r.mgmt) / 1e4).toLocaleString(), sort: r => isBlank(r.mgmt) ? '' : Number(r.mgmt), xv: r => r.mgmt },
    { key: 'fixed', label: '월 고정비(만원)', width: 116, num: true, value: r => (Fmt.fixedMonthly(r) / 1e4).toLocaleString(), sort: r => Fmt.fixedMonthly(r), xv: r => Fmt.fixedMonthly(r) },
    { key: 'building', label: '유형', width: 120 },
    { key: 'area', label: '전용면적', width: 120, num: true, value: r => Fmt.area(r), sort: r => Number(r.area) || '' },
    { key: 'rooms', label: '방/욕실', width: 104, value: r => Fmt.rooms(r), sort: r => Number(r.rooms) * 10 + Number(r.baths || 0) },
    { key: 'floor', label: '층', width: 96, value: r => Fmt.floor(r) },
    { key: 'direction', label: '방향', width: 76, value: r => Fmt.dir(r.direction) },
    { key: 'elevator', label: '엘리베이터', width: 92, html: r => r.elevator === '알 수 없음' || !r.elevator ? U : esc(r.elevator) },
    { key: 'parking', label: '주차', width: 80, html: r => r.parking === '알 수 없음' || !r.parking ? U : esc(r.parking) },
    { key: 'subway', label: '지하철', width: 170, value: r => Fmt.subway(r) || '알 수 없음', sort: r => isBlank(r.subwayMin) ? '' : Number(r.subwayMin), html: r => or(Fmt.subway(r)) },
    { key: 'bus', label: '버스정류장', width: 220, value: r => Fmt.bus(r) || '알 수 없음', sort: r => isBlank(r.busM) ? '' : Number(r.busM), html: r => or(Fmt.bus(r)) },
    { key: 'address', label: '주소', width: 260 },
    { key: 'approval', label: '연식', width: 130, value: r => Fmt.approval(r.approval) },
    { key: 'moveIn', label: '입주가능', width: 150 },
    { key: 'pet', label: '반려동물', width: 84 },
    { key: 'loan', label: '대출', width: 120 },
    { key: 'risk', label: '대출위험', width: 96, html: r => riskBadge(r) },
    { key: 'riskNote', label: '위험사유', width: 200 },
    { key: 'bldUsage', label: '대장용도', width: 200 },
    { key: 'violation', label: '위반건축물', width: 92, html: r => r.violation === '해당' ? '<span class="badge warn">해당</span>' : esc(r.violation || '') },
    { key: 'rating', label: '별점', width: 96, value: r => Fmt.stars(r.rating), sort: r => Number(r.rating) || '', html: r => `<span class="stars">${Fmt.stars(r.rating)}</span>`, xv: r => r.rating },
    { key: 'memo', label: '메모', width: 180 },
    { key: 'createdAt', label: '등록일', width: 130 },
    { key: 'act', label: '', width: 108, noFilter: true, export: false, html: r =>
      `<a class="icon-btn" href="${esc(r.url)}" target="_blank" rel="noopener" title="원문 보기">🔗</a> <a class="icon-btn" href="${esc(Fmt.mapUrl(r))}" target="_blank" rel="noopener" title="지도">🗺</a> <button class="icon-btn danger" data-act="del" data-id="${esc(r.id)}" title="삭제">🗑</button>` }
  ];

  function card(r) {
    const f = (l, v, wide) => `<div class="${wide ? 'wide' : ''}"><div class="l">${l}</div><div class="v">${v}</div></div>`;
    return `<div class="card-row ${r.status === '제외' ? 'excluded' : ''}">
      <div class="c-top">${srcBadge(r)}<span class="badge t-${esc(r.trade)}">${esc(r.trade)}</span><span class="badge s-${esc(r.status)}">${esc(r.status)}</span>${riskBadge(r)}${r.violation === '해당' ? '<span class="badge warn">위반건축물</span>' : ''}<span class="r stars">${Fmt.stars(r.rating)}</span></div>
      <div class="c-title" data-act="open" data-id="${esc(r.id)}">${esc(r.title)}</div>
      <div class="c-price">${esc(Fmt.priceLong(r))}</div>
      <div class="c-fields">
        ${f('관리비', or(Fmt.man(r.mgmt)))}${f('전용', or(r.areaPy ? r.areaPy + '평' : ''))}${f('방/욕실', or(Fmt.rooms(r).replace('방 ', '').replace('욕실 ', '')))}
        ${f('층', or(Fmt.floor(r)))}${f('방향', or(Fmt.dir(r.direction)))}${f('엘베 / 주차', `${r.elevator === '있음' ? '있음' : r.elevator === '없음' ? '없음' : '?'} / ${r.parking === '가능' ? '가능' : r.parking === '불가' ? '불가' : '?'}`)}
        ${f('지하철', or(Fmt.subway(r)), true)}${f('버스정류장', or(Fmt.bus(r)), true)}
        ${r.memo ? f('메모', esc(r.memo), true) : ''}
      </div>
      <div class="c-act"><button class="btn" data-act="open" data-id="${esc(r.id)}">상세</button><a class="btn" href="${esc(r.url)}" target="_blank" rel="noopener" style="text-align:center;text-decoration:none;color:inherit;line-height:26px">🔗 원문</a><button class="btn danger" data-act="del" data-id="${esc(r.id)}">🗑 삭제</button></div>
    </div>`;
  }

  const grid = new DataGrid($('#grid'), {
    key: 'realty', columns, freeze: 1, fileName: '부동산매물', toast,
    defaultSort: { key: 'createdAt', dir: 'desc' },
    rowClass: r => r.status === '제외' ? 'excluded' : '',
    card,
    empty: API ? '등록된 매물이 없습니다.<br>위 입력칸에 당근부동산 링크를 붙여넣고 전송을 누르세요.' : '서버 연결 전입니다 (js/config.js의 API_URL 설정 필요)',
    barExtra: '<button class="btn sm" data-act="refresh">↻ 새로고침</button>',
    onAction(act, id) {
      if (act === 'open') openDetail(id);
      else if (act === 'del') removeItem(id);
      else if (act === 'refresh') load();
    }
  });
  window.App = { items: () => items, toast, modal, Fmt };

  /* ---------- 등록 ---------- */
  const URL_RE = /https?:\/\/(?:realty\.daangn\.com|(?:sp\.|www\.|m\.)?zigbang\.com|(?:www\.)?dabangapp\.com|(?:www\.|m\.)?peterpanz\.com|peterpanz\.onelink\.me|redirect\.dabangapp\.com|naver\.me|(?:fin\.|new\.|m\.)?land\.naver\.com)\/[^\s"'<>]*/;
  const extractUrl = s => { const m = String(s || '').match(URL_RE); return m ? m[0] : ''; };

  function addLocal(item) {
    items.unshift(item); save(); grid.setData(items); window.Calc && Calc.setItems(items);
  }

  async function register(raw) {
    const url = extractUrl(raw);
    if (!url) { toast('지원하는 매물 링크를 입력하세요 (당근·직방·다방·피터팬·네이버부동산)', true); return; }
    const ok = await confirmBox('매물 등록', `이 매물을 등록하시겠습니까?<div class="url-preview">${esc(url)}</div>`, '예', '아니오');
    if (!ok) return;
    loading('매물 정보를 가져오는 중…');
    try {
      const j = await call('add', { url });
      loading();
      if (j.needManual) { $('#urlInput').value = ''; openEditor({ source: j.source, articleNo: j.articleNo, url: j.url }, null, raw.trim() !== url ? raw : ''); return; }
      addLocal(j.item);
      $('#urlInput').value = '';
      openDetail(j.item.id, true);
      busLookup(j.item, true);
    } catch (e) { loading(); toast(e.message, true); }
  }
  $('#addForm').addEventListener('submit', e => { e.preventDefault(); register($('#urlInput').value); });

  /* ---------- 버스정류장 (브라우저에서 OpenStreetMap 조회) ---------- */
  const needsBus = r => !r.busStop || /이름 미제공/.test(r.busStop);
  async function busLookup(r, auto) {
    if (!r || !r.lat || !r.lng) { if (!auto) toast('좌표가 없어 버스정류장을 찾을 수 없습니다. 주소를 확인하세요', true); return; }
    if (auto && !needsBus(r)) return;
    toast('🚌 가까운 버스정류장 찾는 중…');
    try {
      const b = await Extra.findBus(r.lat, r.lng);
      if (/이름 미제공/.test(r.busStop || '') && /없음/.test(b.busStop)) return;
      const j = await call('update', { id: r.id, fields: b });
      const cur = byId(r.id); if (cur) Object.assign(cur, j.item);
      save(); grid.setData(items);
      toast('🚌 ' + b.busStop + (b.busM ? ' · ' + b.busM + 'm' : ''));
    } catch (e) { toast(e.message, true); }
  }

  /* ---------- 직접 입력 / 정보 수정 ---------- */
  const EDIT_FIELDS = [
    ['title', '제목', 'text', 'full'], ['trade', '거래유형', ['월세', '전월세', '전세', '매매']],
    ['building', '건물유형', 'text'], ['deposit', '보증금 (만원)', 'man'], ['monthly', '월세 (만원)', 'man'],
    ['sale', '매매가 (만원)', 'man'], ['mgmt', '관리비 (만원)', 'man'], ['area', '전용면적 (㎡)', 'num'],
    ['supplyArea', '공급면적 (㎡)', 'num'], ['floor', '해당층', 'text'], ['floors', '전체층', 'num'],
    ['rooms', '방', 'num'], ['baths', '욕실', 'num'], ['direction', '방향', 'text'],
    ['elevator', '엘리베이터', ['알 수 없음', '있음', '없음']], ['parking', '주차', ['알 수 없음', '가능', '불가']],
    ['address', '주소', 'text', 'full'], ['approval', '사용승인일', 'text'], ['moveIn', '입주가능일', 'text'],
    ['pet', '반려동물', 'text'], ['loan', '대출/융자', 'text'], ['violation', '위반건축물', ['', '아님', '해당']],
    ['options', '옵션', 'text', 'full'], ['memo', '메모', 'area', 'full']
  ];
  const toMan = v => (v === '' || v == null) ? '' : Math.round(Number(v) / 1e4 * 10) / 10;

  function openEditor(base, existing, shareText) {
    const cur = Object.assign({}, existing || {}, base || {});
    const src = srcOf(cur);
    const body = document.createElement('div');
    body.className = 'editor';
    const blocked = !existing && (src === 'peterpan' || src === 'naver' || !cur.articleNo);
    body.innerHTML = `${blocked ? `<div class="notice">${esc(SOURCES[src])}는 서버에서 자동으로 읽을 수 없습니다.<br>매물 페이지에서 <b>내용을 전체 복사</b>(PC: Ctrl+A → Ctrl+C)해 아래에 붙여넣고 <b>자동 채우기</b>를 누르거나, 직접 입력하세요.
        <div class="links"><a class="btn sm" href="${esc(cur.url)}" target="_blank" rel="noopener">🔗 원문 열기</a></div></div>` : ''}
      <details ${blocked ? 'open' : ''} class="paste"><summary>📋 페이지 내용 붙여넣어 자동 채우기</summary>
        <textarea data-e="paste" placeholder="매물 페이지의 내용을 여기에 붙여넣으세요"></textarea>
        <button type="button" class="btn" data-e="parse">자동 채우기</button></details>
      <div class="egrid">${EDIT_FIELDS.map(([k, l, t, w]) => {
        const v = t === 'man' ? toMan(cur[k]) : (cur[k] == null ? '' : cur[k]);
        let input;
        if (Array.isArray(t)) input = `<select data-k="${k}">${t.map(o => `<option value="${esc(o)}" ${String(v) === o ? 'selected' : ''}>${esc(o || '-')}</option>`).join('')}</select>`;
        else if (t === 'area') input = `<textarea data-k="${k}">${esc(v)}</textarea>`;
        else input = `<input data-k="${k}" ${t === 'man' || t === 'num' ? 'inputmode="decimal"' : ''} value="${esc(v)}">`;
        return `<label class="${w === 'full' ? 'full' : ''}"><span>${l}</span>${input}</label>`;
      }).join('')}</div>`;
    const setVal = (k, v) => { const el = body.querySelector(`[data-k="${k}"]`); if (!el || v === undefined || v === '') return; const f = EDIT_FIELDS.find(x => x[0] === k); el.value = f && f[2] === 'man' ? toMan(v) : v; };
    body.querySelector('[data-e="parse"]').onclick = () => {
      const p = Extra.parsePasted(body.querySelector('[data-e="paste"]').value);
      const n = Object.keys(p).length;
      Object.keys(p).forEach(k => setVal(k, p[k]));
      toast(n ? `${n}개 항목을 채웠습니다. 확인 후 저장하세요` : '인식된 항목이 없습니다. 직접 입력해 주세요', !n);
    };
    if (shareText) { body.querySelector('[data-e="paste"]').value = shareText; setTimeout(() => body.querySelector('[data-e="parse"]').click(), 0); }
    const collect = () => {
      const f = {};
      EDIT_FIELDS.forEach(([k, , t]) => {
        const el = body.querySelector(`[data-k="${k}"]`); let v = el.value.trim();
        if (t === 'man') v = v === '' ? '' : Math.round(Number(v.replace(/,/g, '')) * 1e4);
        else if (t === 'num') v = v === '' ? '' : Number(v.replace(/,/g, ''));
        f[k] = v;
      });
      if (f.area) f.areaPy = Math.round(f.area / 3.3058 * 10) / 10;
      return f;
    };
    modal({
      title: existing ? '✏️ 정보 수정' : `✍️ 직접 입력 · ${SOURCES[src] || ''}`, body, sheet: true, cls: 'wide',
      actions: [
        { label: '취소', onClick: c => c() },
        { label: '저장', cls: 'primary', onClick: async c => {
          const f = collect();
          loading('저장 중…');
          try {
            if (existing) {
              const j = await call('update', { id: existing.id, fields: f });
              const addrChanged = f.address !== existing.address;
              Object.assign(existing, j.item); save(); grid.setData(items); c(); loading();
              toast('저장되었습니다');
              if (addrChanged) busLookup(existing, false);
            } else {
              Object.assign(f, { source: cur.source, articleNo: cur.articleNo, url: cur.url });
              const j = await call('addManual', { fields: f });
              addLocal(j.item); c(); loading();
              openDetail(j.item.id, true);
              busLookup(j.item, true);
            }
          } catch (e) { loading(); toast(e.message, true); }
        } }
      ]
    });
  }

  /* ---------- 상세 ---------- */
  function openDetail(id, isNew) {
    const r = byId(id); if (!r) return;
    const dl = [
      ['건물유형', r.building], ['전용면적', Fmt.area(r)], ['공급면적', r.supplyArea ? r.supplyArea + '㎡' : ''],
      ['방 / 욕실', Fmt.rooms(r)], ['층', Fmt.floor(r)], ['방향', r.direction],
      ['엘리베이터', r.elevator === '알 수 없음' ? '' : r.elevator], ['주차', [r.parking === '알 수 없음' ? '' : r.parking, r.parkingDetail].filter(Boolean).join(' · ')],
      ['지하철', Fmt.subway(r)], ['버스정류장', Fmt.bus(r)], ['주소', r.address],
      ['사용승인일', r.approval], ['입주 가능일', r.moveIn], ['반려동물', r.pet], ['대출 가능', r.loan],
      ['대출 위험', r.risk ? r.risk + (r.riskNote ? ' — ' + r.riskNote : '') : ''], ['대장 용도', r.bldUsage],
      ['건축물 용도', r.usage], ['위반건축물', r.violation], ['옵션', r.options], ['중개사', r.agent],
      ['출처', srcLabel(r) + (r.articleNo ? ' · 매물번호 ' + r.articleNo : '')], ['등록일', r.createdAt]
    ].map(([k, v]) => `<dt>${k}</dt><dd>${k === '위반건축물' && v === '해당' ? '<span class="badge warn">해당</span>' : or(v)}</dd>`).join('');
    const body = document.createElement('div');
    body.className = 'detail';
    body.innerHTML = `${r.image ? `<img class="hero" src="${esc(r.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
      <div class="d-top">${srcBadge(r)}<span class="badge t-${esc(r.trade)}">${esc(r.trade)}</span><span class="badge s-${esc(r.status)}">${esc(r.status)}</span>${riskBadge(r)}</div>
      <h3 class="d-title">${esc(r.title)}</h3>
      <div class="d-price">${esc(Fmt.priceLong(r))}</div>
      <div class="d-sub">관리비 ${Fmt.man(r.mgmt) || '알 수 없음'}${r.trade !== '매매' ? ` · 월 고정비 ${Fmt.man(Fmt.fixedMonthly(r))}` : ''}</div>
      <div class="links">
        <a class="btn sm" href="${esc(r.url)}" target="_blank" rel="noopener">🔗 원문</a>
        <a class="btn sm" href="${esc(Fmt.mapUrl(r))}" target="_blank" rel="noopener">🗺 지도</a>
        <button class="btn sm" data-d="calc">🧮 이 매물로 계산</button>
        <button class="btn sm" data-d="edit">✏️ 정보 수정</button>
        <button class="btn sm" data-d="bus">🚌 버스 조회</button>
        <button class="btn sm" data-d="bld">🏛 건축물대장 조회</button>
      </div>
      <dl>${dl}</dl>
      <div class="edit">
        <label>상태<select data-d="status">${STATUSES.map(s => `<option ${s === r.status ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
        <label>별점<div class="rate-pick">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-n="${n}" class="${n <= (Number(r.rating) || 0) ? 'on' : ''}">★</button>`).join('')}</div></label>
        <label>메모<textarea data-d="memo" placeholder="방문 메모, 협의 내용 등">${esc(r.memo)}</textarea></label>
      </div>`;
    let rating = Number(r.rating) || 0;
    body.querySelectorAll('.rate-pick button').forEach(b => b.onclick = () => {
      const n = +b.dataset.n; rating = rating === n ? 0 : n;
      body.querySelectorAll('.rate-pick button').forEach(x => x.classList.toggle('on', +x.dataset.n <= rating));
    });
    body.querySelector('[data-d="calc"]').onclick = () => { m.close(); showTab('calc'); Calc.loadItem(r); };
    body.querySelector('[data-d="edit"]').onclick = () => { m.close(); openEditor(null, r); };
    body.querySelector('[data-d="bus"]').onclick = () => { m.close(); busLookup(r, false); };
    body.querySelector('[data-d="bld"]').onclick = async () => {
      loading('건축물대장 조회 중…');
      try {
        const j = await call('riskCheck', { id: r.id });
        Object.assign(r, j.item); save(); grid.setData(items); loading();
        m.close(); openDetail(r.id);
        toast(r.bldUsage ? `대출 ${r.risk} · ${r.bldUsage}` : (r.riskNote || '조회 결과가 없습니다'), !r.bldUsage);
      } catch (e) { loading(); toast(e.message, true); }
    };
    const m = modal({
      title: isNew ? '✅ 등록 완료' : '매물 상세', body, sheet: true,
      actions: [
        { label: '🗑 삭제', cls: 'danger', onClick: c => { removeItem(r.id, c); } },
        { label: '닫기', onClick: c => c() },
        { label: '저장', cls: 'primary', onClick: async c => {
          const fields = { status: body.querySelector('[data-d="status"]').value, rating: rating || '', memo: body.querySelector('[data-d="memo"]').value };
          loading('저장 중…');
          try {
            const j = await call('update', { id: r.id, fields });
            Object.assign(r, j.item); save(); grid.setData(items); c(); toast('저장되었습니다');
          } catch (e) { toast(e.message, true); } finally { loading(); }
        } }
      ]
    });
  }

  /* ---------- 삭제 ---------- */
  async function removeItem(id, closeDetail) {
    const r = byId(id); if (!r) return;
    const ok = await confirmBox('매물 삭제', `<b>${esc(r.title)}</b><br><br>이 매물을 삭제하시겠습니까?<br>자산현황 시트에서도 삭제되며 되돌릴 수 없습니다.`, '삭제', '취소', true);
    if (!ok) return;
    loading('삭제 중…');
    try {
      await call('delete', { id });
      setItems(items.filter(x => String(x.id) !== String(id)));
      if (closeDetail) closeDetail();
      toast('삭제되었습니다');
    } catch (e) { toast(e.message, true); } finally { loading(); }
  }

  /* ---------- 탭 ---------- */
  function showTab(t) {
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    $('#tab-list').hidden = t !== 'list';
    $('#tab-calc').hidden = t !== 'calc';
    try { sessionStorage.setItem('realty-tab', t); } catch (e) { /* 무시 */ }
    window.scrollTo(0, 0);
  }
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
  window.showTab = showTab;

  /* ---------- 앱 설치 ---------- */
  let deferredPrompt = null;
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const installBtn = $('#installBtn');
  installBtn.hidden = standalone();
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; installBtn.hidden = false; });
  window.addEventListener('appinstalled', () => { installBtn.hidden = true; deferredPrompt = null; toast('홈 화면에 설치되었습니다'); });
  installBtn.onclick = async () => {
    if (deferredPrompt) { deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; return; }
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    modal({
      title: '앱 설치', cls: 'sm', actions: [{ label: '확인', cls: 'primary' }],
      body: ios
        ? `<ol style="padding-left:20px;margin:0"><li><b>Safari</b>로 이 페이지를 엽니다</li><li>하단의 <b>공유 버튼</b>(□↑)을 누릅니다</li><li><b>홈 화면에 추가</b> → <b>추가</b></li></ol><p class="note">홈 화면 아이콘으로 실행하면 앱처럼 전체 화면으로 열립니다.</p>`
        : `<ol style="padding-left:20px;margin:0"><li>브라우저 메뉴(⋮)를 엽니다</li><li><b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 누릅니다</li></ol><p class="note">삼성 인터넷: 메뉴 → 현재 페이지 추가 → 홈 화면. 이미 설치했다면 이 버튼은 무시하셔도 됩니다.</p>`
    });
  };
  $('#lockBtn').onclick = async () => {
    const ok = await confirmBox('잠금', '이 기기에 저장된 PIN과 목록 캐시를 지울까요?', '잠금', '취소');
    if (!ok) return;
    localStorage.removeItem(PIN_KEY); localStorage.removeItem(CACHE_KEY);
    setItems([]); await askPin(); load();
  };

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => { /* 무시 */ });

  /* ---------- 시작 ---------- */
  (async function init() {
    grid.setData(items);
    window.Calc && Calc.setItems(items);
    let tab = 'list'; try { tab = sessionStorage.getItem('realty-tab') || 'list'; } catch (e) { /* 무시 */ }
    showTab(tab);

    // 공유하기(Android 공유 대상) 또는 ?url= 로 들어온 링크
    const p = new URLSearchParams(location.search);
    const sharedText = [p.get('title'), p.get('text'), p.get('url')].filter(Boolean).join('\n');
    const shared = extractUrl(sharedText) ? sharedText : '';
    if (shared) { $('#urlInput').value = shared; history.replaceState(null, '', location.pathname); showTab('list'); }

    if (!API) return;
    if (!getPin()) await askPin();
    await load(items.length > 0);
    if (shared) register(shared);
  })();
})();
