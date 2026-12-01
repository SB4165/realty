/* 표 표준 컴포넌트: 틀 고정 · 전 열 필터/정렬 · 열 너비(더블클릭 자동 맞춤) · 엑셀 다운로드 · 범위 복사 · 모바일 카드 */
(function () {
  'use strict';

  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 무시 */ } }
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mq = window.matchMedia('(max-width: 760px)');
  const isTyping = el => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  const BLANK = '(빈 값)';

  let xlsxLoading = null;
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    if (!xlsxLoading) {
      xlsxLoading = new Promise((ok, no) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
        s.onload = ok; s.onerror = () => { xlsxLoading = null; no(new Error('xlsx load fail')); };
        document.head.appendChild(s);
      });
    }
    return xlsxLoading;
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    }
  }

  class DataGrid {
    /**
     * opt: { key, columns:[{key,label,width,min,num,value(row),sort(row),html(row),xv(row),noFilter,export}],
     *        freeze, defaultSort:{key,dir}, card(row)→html, rowClass(row), onAction(act,id,ev), barExtra, fileName, empty, toast(msg) }
     */
    constructor(el, opt) {
      this.el = el; this.o = opt; this.cols = opt.columns; this.rows = []; this.view = [];
      this.sort = LS.get('dt-sort-' + opt.key, opt.defaultSort || null);
      this.filters = {};
      this.widths = LS.get('dt-w-' + opt.key, {});
      this.sel = null; this.pop = null;
      mq.addEventListener ? mq.addEventListener('change', () => this.render()) : mq.addListener(() => this.render());
      document.addEventListener('keydown', e => this.onKey(e));
      document.addEventListener('mouseup', () => { this.dragging = false; if (this.wrap) this.wrap.classList.remove('selecting'); });
      el.addEventListener('click', e => this.onClick(e));
    }

    toast(m) { (this.o.toast || alert)(m); }
    col(k) { return this.cols.find(c => c.key === k); }
    w(c) { return this.widths[c.key] || c.width || 120; }
    val(c, row) { const v = c.value ? c.value(row) : row[c.key]; return v == null ? '' : String(v); }
    sortVal(c, row) { return c.sort ? c.sort(row) : this.val(c, row); }

    setData(rows) { this.rows = rows || []; this.sel = null; this.render(); }

    passes(row, exceptKey) {
      for (const k in this.filters) {
        if (k === exceptKey) continue;
        const f = this.filters[k], c = this.col(k);
        if (!c) continue;
        const v = this.val(c, row);
        if (f.set && !f.set.has(v)) return false;
        if (f.text && !v.toLowerCase().includes(f.text.toLowerCase())) return false;
      }
      return true;
    }

    compute() {
      let v = this.rows.filter(r => this.passes(r));
      const s = this.sort, c = s && this.col(s.key);
      if (c) {
        const d = s.dir === 'desc' ? -1 : 1;
        v = v.slice().sort((a, b) => {
          const x = this.sortVal(c, a), y = this.sortVal(c, b);
          const ex = x === '' || x == null, ey = y === '' || y == null;
          if (ex && ey) return 0; if (ex) return 1; if (ey) return -1;
          if (typeof x === 'number' && typeof y === 'number') return (x - y) * d;
          return String(x).localeCompare(String(y), 'ko', { numeric: true }) * d;
        });
      }
      this.view = v;
      return v;
    }

    render() {
      const v = this.compute();
      const mobile = mq.matches;
      const active = Object.keys(this.filters).length > 0 || (this.sort && (!this.o.defaultSort || this.sort.key !== this.o.defaultSort.key || this.sort.dir !== this.o.defaultSort.dir));
      const bar = `<div class="dt-bar">
        <div class="count">총 <b>${v.length}</b>건${v.length !== this.rows.length ? ` <span>/ 전체 ${this.rows.length}건</span>` : ''}</div>
        ${active ? '<button class="btn sm" data-a="reset">필터·정렬 초기화</button>' : ''}
        <button class="btn sm m-only" data-a="msheet">필터 · 정렬</button>
        <button class="btn sm pc-only" data-a="wreset">열 너비 초기화</button>
        <button class="btn sm pc-only" data-a="copy">선택 복사</button>
        <button class="btn sm" data-a="xlsx">엑셀 다운로드</button>
        ${this.o.barExtra || ''}</div>`;
      this.el.innerHTML = bar + (mobile ? this.cardsHtml(v) : this.tableHtml(v));
      this.wrap = this.el.querySelector('.dt-wrap');
      if (!mobile) this.bindTable();
    }

    tableHtml(v) {
      if (!this.rows.length) return `<div class="dt-wrap"><div class="dt-empty">${this.o.empty || '데이터가 없습니다'}</div></div>`;
      const fz = this.o.freeze || 0;
      const colg = this.cols.map(c => `<col data-k="${c.key}" style="width:${this.w(c)}px">`).join('');
      const th = this.cols.map((c, i) => {
        const sorted = this.sort && this.sort.key === c.key;
        const cls = [i < fz ? 'fz' : '', this.filters[c.key] ? 'filtered' : '', sorted ? 'sorted' : ''].join(' ');
        const arrow = sorted ? (this.sort.dir === 'asc' ? ' ↑' : ' ↓') : '';
        return `<th data-k="${c.key}" class="${cls}"><div class="th-in"><span title="${esc(c.label)}">${esc(c.label)}${arrow}</span>${c.noFilter ? '' : `<button class="fbtn" data-f="${c.key}" title="필터·정렬">▼</button>`}</div><span class="rs" data-rs="${c.key}" title="드래그: 너비 조절 / 더블클릭: 자동 맞춤"></span></th>`;
      }).join('');
      const body = v.length ? v.map((r, ri) => `<tr class="${this.o.rowClass ? this.o.rowClass(r) : ''}">` + this.cols.map((c, ci) => {
        const cls = [ci < fz ? 'fz' : '', c.num ? 'num' : '', c.key === 'act' ? 'act' : ''].join(' ');
        return `<td data-r="${ri}" data-c="${ci}" class="${cls}" title="${esc(c.key === 'act' ? '' : this.val(c, r))}">${c.html ? c.html(r) : esc(this.val(c, r))}</td>`;
      }).join('') + '</tr>').join('') : `<tr><td colspan="${this.cols.length}" class="dt-empty">조건에 맞는 매물이 없습니다</td></tr>`;
      return `<div class="dt-wrap"><table class="dt"><colgroup>${colg}</colgroup><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
    }

    cardsHtml(v) {
      if (!this.rows.length) return `<div class="dt-empty">${this.o.empty || '데이터가 없습니다'}</div>`;
      if (!v.length) return '<div class="dt-empty">조건에 맞는 매물이 없습니다</div>';
      return '<div class="cards">' + v.map(r => this.o.card(r)).join('') + '</div>';
    }

    /* ---------- 클릭 ---------- */
    onClick(e) {
      const a = e.target.closest('[data-a]');
      if (a && this.el.contains(a)) {
        const act = a.dataset.a;
        if (act === 'reset') { this.filters = {}; this.sort = this.o.defaultSort || null; LS.set('dt-sort-' + this.o.key, this.sort); this.render(); }
        else if (act === 'wreset') { this.widths = {}; LS.set('dt-w-' + this.o.key, {}); this.render(); }
        else if (act === 'copy') this.copySel();
        else if (act === 'xlsx') this.exportXlsx();
        else if (act === 'msheet') this.openFilter(this.lastSheetKey || this.cols.find(c => !c.noFilter).key, null, true);
        return;
      }
      const f = e.target.closest('[data-f]');
      if (f) { e.stopPropagation(); this.openFilter(f.dataset.f, f, false); return; }
      const t = e.target.closest('[data-act]');
      if (t && this.o.onAction) this.o.onAction(t.dataset.act, t.dataset.id, e);
    }

    /* ---------- 표 동작: 너비 조절 / 범위 선택 ---------- */
    bindTable() {
      const table = this.el.querySelector('table.dt');
      if (!table) return;
      this.tds = [...table.tBodies[0].rows].map(tr => [...tr.cells]);

      table.querySelectorAll('.rs').forEach(h => {
        h.addEventListener('mousedown', e => {
          e.preventDefault(); e.stopPropagation();
          const k = h.dataset.rs, c = this.col(k), colEl = table.querySelector(`col[data-k="${k}"]`);
          const x0 = e.clientX, w0 = this.w(c);
          const mv = ev => { colEl.style.width = Math.max(c.min || 50, w0 + ev.clientX - x0) + 'px'; };
          const up = () => {
            document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up);
            this.widths[k] = parseInt(colEl.style.width, 10); LS.set('dt-w-' + this.o.key, this.widths);
          };
          document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
        });
        h.addEventListener('dblclick', e => { e.stopPropagation(); this.autofit(h.dataset.rs); });
      });

      const tbody = table.tBodies[0];
      tbody.addEventListener('mousedown', e => {
        if (e.button !== 0 || e.target.closest('a,button,input,select,textarea')) return;
        const td = e.target.closest('td[data-r]');
        if (!td) return;
        const r = +td.dataset.r, c = +td.dataset.c;
        if (e.shiftKey && this.sel) { this.sel.r1 = r; this.sel.c1 = c; }
        else this.sel = { r0: r, c0: c, r1: r, c1: c };
        this.dragging = true; this.wrap.classList.add('selecting');
        this.paintSel();
      });
      tbody.addEventListener('mouseover', e => {
        if (!this.dragging) return;
        const td = e.target.closest('td[data-r]');
        if (!td) return;
        this.sel.r1 = +td.dataset.r; this.sel.c1 = +td.dataset.c;
        this.paintSel();
      });
    }

    selBox() {
      const s = this.sel; if (!s) return null;
      return { r0: Math.min(s.r0, s.r1), r1: Math.max(s.r0, s.r1), c0: Math.min(s.c0, s.c1), c1: Math.max(s.c0, s.c1) };
    }

    paintSel() {
      if (!this.tds) return;
      this.el.querySelectorAll('td.sel').forEach(td => td.classList.remove('sel'));
      const b = this.selBox(); if (!b) return;
      for (let r = b.r0; r <= b.r1; r++) for (let c = b.c0; c <= b.c1; c++) {
        const td = this.tds[r] && this.tds[r][c]; if (td) td.classList.add('sel');
      }
    }

    async copySel() {
      const b = this.selBox();
      if (!b || !this.view.length) { this.toast('복사할 범위를 먼저 드래그(또는 Shift+클릭)로 선택하세요'); return; }
      const cols = this.cols.slice(b.c0, b.c1 + 1).filter(c => c.export !== false);
      const lines = [];
      for (let r = b.r0; r <= b.r1; r++) {
        const row = this.view[r]; if (!row) continue;
        lines.push(cols.map(c => this.val(c, row).replace(/[\t\n]/g, ' ')).join('\t'));
      }
      const ok = await copyText(lines.join('\n'));
      this.toast(ok ? `${lines.length}행 × ${cols.length}열 복사됨` : '복사에 실패했습니다');
    }

    onKey(e) {
      if (e.key === 'Escape' && this.pop) { this.closePop(); return; }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C') && this.sel && !isTyping(document.activeElement)
          && !String(window.getSelection && window.getSelection()).trim() && !document.querySelector('.modal-bg')) {
        e.preventDefault(); this.copySel();
      }
    }

    autofit(k) {
      const c = this.col(k);
      const cv = this._cv || (this._cv = document.createElement('canvas').getContext('2d'));
      const td = this.el.querySelector('td[data-r]');
      const font = td ? getComputedStyle(td).font : '14px sans-serif';
      cv.font = font;
      let max = 0;
      this.view.forEach(r => { max = Math.max(max, cv.measureText(this.val(c, r)).width); });
      cv.font = '700 13px ' + (getComputedStyle(document.body).fontFamily);
      max = Math.max(max, cv.measureText(c.label).width + 26);
      this.widths[k] = Math.min(600, Math.max(c.min || 50, Math.ceil(max + 24)));
      LS.set('dt-w-' + this.o.key, this.widths);
      this.render();
    }

    /* ---------- 필터 팝업 (✕ / 취소 / Esc로만 닫힘) ---------- */
    closePop() { if (this.pop) { this.pop.remove(); this.pop = null; } }

    openFilter(key, anchor, sheet) {
      this.closePop();
      const pop = document.createElement('div');
      pop.className = 'fpop' + (sheet ? ' sheet' : '');
      this.pop = pop;
      document.body.appendChild(pop);
      this.buildPop(pop, key, sheet);
      if (!sheet && anchor) {
        const r = anchor.getBoundingClientRect();
        pop.style.left = Math.max(8, Math.min(r.left - 120, innerWidth - 290)) + 'px';
        pop.style.top = (r.bottom + 6) + 'px';
        const pr = pop.getBoundingClientRect();
        if (pr.bottom > innerHeight - 8) pop.style.top = Math.max(8, innerHeight - pr.height - 8) + 'px';
      }
    }

    buildPop(pop, key, sheet) {
      const c = this.col(key);
      this.lastSheetKey = key;
      const counts = new Map();
      this.rows.filter(r => this.passes(r, key)).forEach(r => { const v = this.val(c, r); counts.set(v, (counts.get(v) || 0) + 1); });
      const vals = [...counts.keys()].sort((a, b) => {
        if (a === '') return 1; if (b === '') return -1;
        return a.localeCompare(b, 'ko', { numeric: true });
      });
      const f = this.filters[key] || {};
      const isOn = v => !f.set || f.set.has(v);
      const sorted = this.sort && this.sort.key === key ? this.sort.dir : '';
      const colsel = sheet ? `<div class="colsel"><select data-p="col">${this.cols.filter(x => !x.noFilter).map(x =>
        `<option value="${x.key}" ${x.key === key ? 'selected' : ''}>${esc(x.label)}${this.filters[x.key] ? ' (필터 적용됨)' : ''}</option>`).join('')}</select></div>` : '';
      pop.innerHTML = `<header><span>${sheet ? '필터 · 정렬' : esc(c.label)}</span><button class="x" data-p="close" aria-label="닫기">✕</button></header>
        ${colsel}
        <div class="sorts"><button class="btn sm ${sorted === 'asc' ? 'on' : ''}" data-p="asc">↑ 오름차순</button><button class="btn sm ${sorted === 'desc' ? 'on' : ''}" data-p="desc">↓ 내림차순</button></div>
        <div class="search"><input type="search" placeholder="검색 (포함)" value="${esc(f.text || '')}" data-p="q"></div>
        <div class="vals">
          <label><input type="checkbox" data-p="all"><span><b>전체 선택</b></span></label>
          ${vals.map((v, i) => `<label data-v="${esc(v)}"><input type="checkbox" data-i="${i}" ${isOn(v) ? 'checked' : ''}><span>${esc(v === '' ? BLANK : v)}</span><em>${counts.get(v)}</em></label>`).join('')}
        </div>
        <footer><button class="btn" data-p="cancel">취소</button><button class="btn" data-p="clear">필터 해제</button><button class="btn primary" data-p="apply">적용</button></footer>`;

      const q = pop.querySelector('[data-p="q"]');
      const boxes = [...pop.querySelectorAll('input[data-i]')];
      const all = pop.querySelector('[data-p="all"]');
      const visible = () => boxes.filter(b => b.closest('label').style.display !== 'none');
      const syncAll = () => { const vis = visible(); all.checked = vis.length > 0 && vis.every(b => b.checked); };
      const applySearch = () => {
        const t = q.value.trim().toLowerCase();
        boxes.forEach(b => {
          const v = vals[+b.dataset.i];
          const show = !t || (v === '' ? BLANK : v).toLowerCase().includes(t);
          b.closest('label').style.display = show ? '' : 'none';
          if (t) b.checked = show;
        });
        syncAll();
      };
      q.addEventListener('input', applySearch);
      all.addEventListener('change', () => visible().forEach(b => { b.checked = all.checked; }));
      boxes.forEach(b => b.addEventListener('change', syncAll));
      if (f.text) applySearch(); else syncAll();

      pop.onclick = e => {
        const p = e.target.closest('[data-p]'); if (!p || p.tagName === 'INPUT' || p.tagName === 'SELECT') return;
        const a = p.dataset.p;
        if (a === 'close' || a === 'cancel') this.closePop();
        else if (a === 'asc' || a === 'desc') {
          this.sort = { key, dir: a }; LS.set('dt-sort-' + this.o.key, this.sort);
          this.closePop(); this.render();
        } else if (a === 'clear') {
          delete this.filters[key]; this.closePop(); this.render();
        } else if (a === 'apply') {
          const t = q.value.trim();
          const checked = new Set(boxes.filter(b => b.checked && b.closest('label').style.display !== 'none').map(b => vals[+b.dataset.i]));
          const allChecked = boxes.every(b => b.checked);
          if (!t && allChecked) delete this.filters[key];
          else this.filters[key] = { text: t, set: (t ? (checked.size === visible().length ? null : checked) : checked) };
          this.closePop(); this.render();
        }
      };
      const cs = pop.querySelector('[data-p="col"]');
      if (cs) cs.addEventListener('change', () => this.buildPop(pop, cs.value, sheet));
    }

    /* ---------- 엑셀 ---------- */
    async exportXlsx() {
      const cols = this.cols.filter(c => c.export !== false);
      const aoa = [cols.map(c => c.label)].concat(this.view.map(r => cols.map(c => {
        const x = c.xv ? c.xv(r) : this.val(c, r);
        return x == null ? '' : x;
      })));
      const d = new Date();
      const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
      const base = (this.o.fileName || 'data') + '_' + stamp;
      try {
        await loadXlsx();
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        ws['!cols'] = cols.map((c, i) => ({ wch: Math.min(60, Math.max(6, ...aoa.map(r => String(r[i]).length * 1.6))) }));
        ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: cols.length - 1 } }) };
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, '목록');
        XLSX.writeFile(wb, base + '.xlsx');
      } catch (e) {
        const csv = '﻿' + aoa.map(r => r.map(x => {
          const s = String(x); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        }).join(',')).join('\r\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        a.download = base + '.csv'; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        this.toast('엑셀 모듈을 불러오지 못해 CSV로 저장했습니다');
      }
    }
  }

  window.DataGrid = DataGrid;
  window.esc = esc;
  window.LS = LS;
})();
