/* 금리계산기: 대출① 직접 입력 + 부족금은 대출②로 자동 계산 */
(function () {
  'use strict';
  const KEY = 'realty-calc';
  const root = document.getElementById('tab-calc');
  const st = Object.assign({ item: '', need: '', own: '', l1: '', r1: '', r2: '', same: true, mode: 'interest', years: '30', rent: '', mgmt: '' }, LS.get(KEY, {}));
  let items = [];

  const num = s => Number(String(s == null ? '' : s).replace(/[^\d.]/g, '')) || 0;
  const comma = s => {
    const t = String(s).replace(/[^\d.]/g, '');
    if (!t) return '';
    const [i, d] = t.split('.');
    return Number(i).toLocaleString() + (d !== undefined ? '.' + d.slice(0, 2) : '');
  };
  const man = v => num(v) * 1e4;

  const field = (id, label, unit, opts = {}) => `<label class="field ${opts.full ? 'full' : ''}"><span>${label}</span>
    <div class="inp" id="w-${id}"><input id="c-${id}" inputmode="decimal" autocomplete="off" placeholder="${opts.ph || '0'}"><i>${unit}</i></div><small id="h-${id}"></small></label>`;

  root.innerHTML = `<div class="calc">
    <div class="panel">
      <h3>매물 <small>선택하면 금액이 자동 입력됩니다</small></h3>
      <label class="field"><select id="c-item"><option value="">직접 입력</option></select></label>

      <h3>자금</h3>
      <div class="fgrid">
        ${field('need', '필요 금액 (보증금·매매가)', '만원')}
        ${field('own', '보유 자금', '만원')}
      </div>

      <h3>대출 ① <small>직접 입력 (예: 전세대출)</small></h3>
      <div class="fgrid">
        ${field('l1', '대출 금액', '만원')}
        ${field('r1', '연 금리', '%', { ph: '0.0' })}
      </div>

      <h3>대출 ② <small>부족금 = 필요 금액 − 보유 자금 − 대출①, 자동 계산</small></h3>
      <div class="fgrid">
        <label class="field"><span>대출 금액 (자동)</span><div class="inp auto"><input id="c-l2" readonly tabindex="-1"><i>만원</i></div><small id="h-l2"></small></label>
        <label class="field"><span>연 금리</span><div class="inp" id="w-r2"><input id="c-r2" inputmode="decimal" placeholder="0.0"><i>%</i></div>
          <small><label style="display:inline-flex;gap:4px;align-items:center;cursor:pointer"><input type="checkbox" id="c-same"> 대출①과 같은 금리</label></small></label>
      </div>

      <h3>상환 방식</h3>
      <div class="fgrid">
        <div class="field full"><div class="seg" id="c-mode"><button data-m="interest">만기일시 (이자만)</button><button data-m="amort">원리금균등</button></div></div>
        <div class="field full" id="w-years-row">${field('years', '대출 기간', '년', { ph: '30' })}</div>
      </div>

      <h3>월 고정 지출</h3>
      <div class="fgrid">
        ${field('rent', '월세', '만원')}
        ${field('mgmt', '관리비', '만원')}
      </div>
    </div>

    <div class="panel">
      <div class="res-big"><div class="l" id="r-big-l">월 이자 합계</div><div class="v" id="r-big">0원</div><div class="s" id="r-big-s"></div></div>
      <div class="res-list" id="r-list"></div>
      <p class="note">· 만기일시: 월 이자 = 대출금 × 연 금리 ÷ 12<br>· 원리금균등: 매달 같은 금액(원금+이자)을 기간 동안 상환<br>· 실제 금리·한도·중도상환수수료는 은행 심사에 따라 다릅니다.</p>
      <button class="btn" id="c-reset" style="width:100%;margin-top:8px">입력 초기화</button>
    </div>
  </div>`;

  const $ = id => document.getElementById(id);
  const MONEY = ['need', 'own', 'l1', 'rent', 'mgmt'];
  const RATES = ['r1', 'r2', 'years'];

  function fill() {
    MONEY.forEach(k => { $('c-' + k).value = comma(st[k]); });
    RATES.forEach(k => { $('c-' + k).value = st[k]; });
    $('c-same').checked = !!st.same;
    $('c-item').value = st.item || '';
  }

  function pmt(P, rm, n) {
    if (!P) return 0;
    if (!rm) return P / n;
    return P * rm / (1 - Math.pow(1 + rm, -n));
  }

  function calc() {
    const need = man(st.need), own = man(st.own), l1 = man(st.l1);
    const r1 = num(st.r1), r2 = st.same ? r1 : num(st.r2);
    const l2 = Math.max(0, need - own - l1);
    const surplus = Math.max(0, own + l1 - need);
    const amort = st.mode === 'amort';
    const n = Math.max(1, Math.round(num(st.years) || 30) * 12);
    const p1 = amort ? pmt(l1, r1 / 1200, n) : l1 * r1 / 1200;
    const p2 = amort ? pmt(l2, r2 / 1200, n) : l2 * r2 / 1200;
    const pay = p1 + p2;
    const rent = man(st.rent), mgmt = man(st.mgmt);
    const total = pay + rent + mgmt;

    $('c-l2').value = Math.round(l2 / 1e4).toLocaleString();
    $('h-l2').textContent = l2 ? Fmt.man(l2) : '부족금 없음';
    MONEY.forEach(k => { $('h-' + k).textContent = num(st[k]) ? Fmt.man(man(st[k])) : ''; });
    $('h-r1').textContent = r1 ? `월 ${(r1 / 12).toFixed(3)}%` : '';
    $('c-r2').disabled = !!st.same;
    if (st.same) $('c-r2').value = st.r1;
    $('w-years-row').hidden = !amort;
    $('h-years').textContent = amort ? `${n}개월` : '';
    document.querySelectorAll('#c-mode button').forEach(b => b.classList.toggle('on', b.dataset.m === st.mode));

    $('r-big-l').textContent = amort ? '월 상환액 합계 (원금+이자)' : '월 이자 합계';
    $('r-big').textContent = Fmt.won(pay);
    $('r-big-s').textContent = rent || mgmt ? `월세·관리비 포함 월 총 주거비 ${Fmt.won(total)}` : '';

    const row = (l, v, cls) => `<div class="${cls || ''}"><span>${l}</span><b>${v}</b></div>`;
    const firstInt = (l1 * r1 + l2 * r2) / 1200;
    $('r-list').innerHTML = [
      row('필요 금액', Fmt.man(need) || '0원'),
      row('보유 자금', Fmt.man(own) || '0원'),
      row('대출 ① 금액', Fmt.man(l1) || '0원'),
      row(`대출 ① 월 ${amort ? '상환액' : '이자'} (${r1 || 0}%)`, Fmt.won(p1)),
      row('부족금 → 대출 ② 금액', Fmt.man(l2) || '0원'),
      row(`대출 ② 월 ${amort ? '상환액' : '이자'} (${r2 || 0}%)`, Fmt.won(p2)),
      row('총 대출', Fmt.man(l1 + l2) || '0원'),
      amort ? row('첫 달 이자 (참고)', Fmt.won(firstInt)) : row('연간 이자', Fmt.won(pay * 12)),
      amort ? row(`총 상환액 (${n}개월)`, Fmt.won(pay * n)) : '',
      row('월세', Fmt.won(rent)),
      row('관리비', Fmt.won(mgmt)),
      row('월 총 주거비', Fmt.won(total), 'hl'),
      surplus ? row('남는 자금', Fmt.man(surplus)) : ''
    ].join('');
    LS.set(KEY, st);
  }

  // 입력 이벤트
  MONEY.forEach(k => $('c-' + k).addEventListener('input', e => {
    const el = e.target; st[k] = el.value.replace(/[^\d.]/g, ''); el.value = comma(st[k]); calc();
  }));
  RATES.forEach(k => $('c-' + k).addEventListener('input', e => { st[k] = e.target.value.replace(/[^\d.]/g, ''); calc(); }));
  $('c-same').addEventListener('change', e => { st.same = e.target.checked; calc(); });
  $('c-mode').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st.mode = b.dataset.m; calc(); } });
  $('c-item').addEventListener('change', e => {
    const r = items.find(x => String(x.id) === e.target.value);
    if (r) loadItem(r); else { st.item = ''; calc(); }
  });
  $('c-reset').addEventListener('click', () => {
    Object.assign(st, { item: '', need: '', own: '', l1: '', r1: '', r2: '', same: true, mode: 'interest', years: '30', rent: '', mgmt: '' });
    fill(); calc();
  });

  function loadItem(r) {
    st.item = String(r.id);
    st.need = String(Math.round((Number(r.trade === '매매' ? r.sale : r.deposit) || 0) / 1e4));
    st.rent = r.trade === '매매' || r.trade === '전세' ? '' : String(Math.round((Number(r.monthly) || 0) / 1e4));
    st.mgmt = r.mgmt === '' || r.mgmt == null ? '' : String(Math.round(Number(r.mgmt) / 1e4 * 10) / 10);
    fill(); calc();
  }

  function setItems(list) {
    items = list || [];
    const sel = $('c-item');
    sel.innerHTML = '<option value="">직접 입력</option>' + items.map(r =>
      `<option value="${esc(r.id)}">[${esc(r.trade)}] ${esc(r.title)}</option>`).join('');
    sel.value = items.some(r => String(r.id) === st.item) ? st.item : '';
  }

  window.Calc = { loadItem, setItems };
  if (window.App) setItems(App.items());
  fill(); calc();
})();
