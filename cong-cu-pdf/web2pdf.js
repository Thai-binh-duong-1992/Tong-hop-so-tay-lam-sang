#!/usr/bin/env node
/* web2pdf.js: dựng PDF A5 từ chính bản web một file của sổ tay.
   node web2pdf.js <index.html> <ra.pdf> [--url=...] [--ngay=31/12/2026] [--giu]   (xem README.md) */
'use strict';
const fs = require('fs'), path = require('path');
const NM = process.env.NPM_TOOLS || '/opt/npm-tools/node_modules';
const need = m => { try { return require(m); } catch { return require(path.join(NM, m)); } };
const { chromium } = need('playwright');
const { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFHexString, PDFRef, PDFString } = need('pdf-lib');

const args = process.argv.slice(2), opt = {}, pos = [];
for (const a of args) { const m = a.match(/^--([a-z]+)(?:=(.*))?$/); m ? opt[m[1]] = m[2] ?? true : pos.push(a); }
if (pos.length < 2) { console.error('Dùng: node web2pdf.js <index.html> <ra.pdf> [--url=...] [--ngay=dd/mm/yyyy]'); process.exit(2); }
const src = path.resolve(pos[0]), out = path.resolve(pos[1]);
function doanUrl() {
  const p = src.split(path.sep); p.pop();
  const sub = p[p.length - 1] === 'sotay' ? 'sotay/' : '';
  return `https://thai-binh-duong-1992.github.io/${sub ? p[p.length - 2] : p[p.length - 1]}/${sub}`;
}
const URL_WEB = opt.url || doanUrl(), NGAY = opt.ngay || '31/12/2026';
const PHONG = [['Regular', 400], ['Medium', 500], ['SemiBold', 600], ['Bold', 700], ['ExtraBold', 800]].flatMap(([n, w]) => [['', 'normal'], ['Italic', 'italic']].map(([i, s]) => {
  const f = path.join(__dirname, 'font', `Inter-${n === 'Regular' && i ? i : n + i}.ttf`);
  return fs.existsSync(f) ? `@font-face{font-family:Inter;font-weight:${w};font-style:${s};src:url(data:font/ttf;base64,${fs.readFileSync(f).toString('base64')})}` : '';
})).join('');
const CSS = PHONG + fs.readFileSync(path.join(__dirname, 'print.css'), 'utf8');

/* ====== chạy trong trang: gom nội dung, dựng DOM bản in ====== */
function dung(cfg) {
  const $ = (q, e = document) => e.querySelector(q), $$ = (q, e = document) => [...e.querySelectorAll(q)];
  const log = [], sach = s => (s || '').replace(/\s+/g, ' ').trim();
  document.querySelectorAll('h1 br, .cover br, .hero br').forEach(b => b.replaceWith(' '));
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  /* 1. gỡ @media phụ thuộc màn hình, nền tối, in cũ */
  document.documentElement.dataset.theme = 'light';
  for (const s of [...document.styleSheets]) {
    let r; try { r = s.cssRules; } catch { continue; }
    for (let i = r.length - 1; i >= 0; i--) if (r[i].type === 4 && /width|height|scheme|hover|pointer|print|motion/.test(r[i].conditionText)) s.deleteRule(i);
  }
  const ten = sach(document.title), kieu = typeof B !== 'undefined' && B && B.V ? 'nr' : typeof TERMS !== 'undefined' ? 'ds' : $('main > section.view > article.pg') ? 'bs' : 'chung';
  const ch = [];            // {ma, ten, mau, bai:[{id, ten, node}]}
  const cu = new Map();     // số trang PDF cũ -> id bài
  const doi = new Map();    // slug/id trên web -> id bài trong PDF
  let bieuTuong = '', moTa = '', nhan = '', maubia = '#16324f';
  const congcu = [];

  if (kieu === 'chung') {
    const h = $('#v-home');
    const img = $('.hero .chip img', h); bieuTuong = img ? img.outerHTML : '';
    moTa = sach($('.hero .lead', h)?.textContent); nhan = sach($('.hero .pill', h)?.textContent);
    var tenbia = sach($('.hero h1', h)?.textContent) || ten;
    const con = new Set($$('article.view'));
    for (const g of $$('#side .grp')) {
      const sq = $('.gh .sq', g), t = $('.gh', g).cloneNode(true); $('.sq', t)?.remove();
      const c = { ma: sach(sq?.textContent), ten: sach(t.textContent), mau: g.style.getPropertyValue('--c') || 'var(--navy2)', bai: [] };
      for (const a of $$('a.it', g)) {
        const id = 'v-' + decodeURIComponent(a.getAttribute('href').slice(1)), n = document.getElementById(id);
        if (!n || !con.has(n)) { if (id !== 'v-home') log.push('mục lục trỏ tới bài không có: ' + id); continue; }
        con.delete(n); c.bai.push({ id, ten: sach($('h1.vt', n)?.textContent || a.textContent), node: n });
      }
      if (c.bai.length) ch.push(c);
    }
    for (const n of con) { log.push('bài không có trong mục lục web, xếp cuối: ' + n.id); ch[ch.length - 1].bai.push({ id: n.id, ten: sach($('h1.vt', n)?.textContent), node: n }); }
    for (const c of ch) for (const b of c.bai) {
      const pg = $('.crumb .pg-no', b.node); if (pg) { const m = pg.textContent.match(/(\d+)/); if (m) cu.set(+m[1], b.id); pg.remove(); }
      const cr = $('.crumb', b.node); if (cr && sach(cr.textContent) === c.ten || cr && sach(cr.textContent).replace(/^[A-Z] · /, '') === c.ten || cr && !sach(cr.textContent)) cr.remove();
      doi.set(b.id.slice(2), b.id);
    }
  } else if (kieu === 'bs') {
    const h = $('#v-home'), img = $('.cover .chip img', h); bieuTuong = img ? img.outerHTML : '';
    moTa = sach($('.cover .t3', h)?.textContent); nhan = sach($('.cover .badge', h)?.textContent);
    var tenbia = ten;
    for (const s of $$('main > section.view')) {
      const nhanCh = sach($('.vh', s)?.textContent) || 'Mở đầu', m = nhanCh.match(/^(?:Phần\s+)?([A-Z])\s*[·.:–-]\s*(.+)$/);
      const c = { ma: m ? m[1] : '', ten: m ? m[2] : nhanCh, mau: getComputedStyle(s).getPropertyValue('--c').trim() || '#16324f', bai: [] };
      for (const n of $$('article.pg', s)) {
        const h1 = $('h1', n), goc = h1?.id || (n.id || '').replace(/^a-/, '') || 'gioi-thieu';
        if (h1) h1.removeAttribute('id');
        const id = 'v-' + goc; n.id = id; doi.set(goc, id); doi.set('a-' + goc, id);
        c.bai.push({ id, ten: sach(h1?.textContent), node: n });
      }
      const k = s.id.replace(/^v-/, ''); if (c.bai.length && !doi.has(k)) doi.set(k, c.bai[0].id);
      if (!c.ma) c.ma = c.bai[0]?.ten.match(/^([A-Z])\d+\. /)?.[1] || '';
      if (c.bai.length) ch.push(c);
      if (s.id.startsWith('v-')) s.removeAttribute('id');
    }
  } else if (kieu === 'nr') {
    bieuTuong = $('header img').outerHTML.replace(/style="[^"]*"/, '');
    home(); moTa = sach($('#m p')?.textContent).replace(/\s*Cập nhật [\d/]+, BS\.[^.]*\./, ''); nhan = ''; var tenbia = ten;
    const o = {}; B.V.forEach(v => (o[v.p] = o[v.p] || []).push(v));
    for (const t of TOOLS) congcu.push(t[1]);
    const refId = 'v-' + B.V[B.V.length - 1].id;
    for (const p of Object.keys(o).sort()) {
      const mau = getComputedStyle(document.body.appendChild(el('i', 'P' + p))).getPropertyValue('--c').trim();
      const c = { ma: p, ten: B.N[p], mau, bai: [] };
      for (const v of o[p]) {
        const n = el('article', 'pr-nr P' + p); n.id = 'v-' + v.id;
        const k = sach(v.k).replace(/^[A-Z] · /, '');
        n.innerHTML = (k && k !== sach(B.N[p]) ? `<div class="k">${k}</div>` : '') + `<h1>${v.t}</h1>${v.h}${v.f ? `<p class="src">${v.f}</p>` : ''}`;
        if (n.id === refId) $$('.refs > li', n).forEach((li, i) => li.id = 'ref-' + (i + 1));
        c.bai.push({ id: n.id, ten: sach(new DOMParser().parseFromString(v.t, 'text/html').body.textContent), node: n }); doi.set(v.id, n.id);
      }
      ch.push(c);
    }
    const nref = $$('.refs > li', ch[ch.length - 1].bai.at(-1).node).length;
    for (const c of ch) for (const b of c.bai) for (const s of $$('sup', b.node)) if (/^[\d,\s–-]+$/.test(s.textContent) && !$('a', s))
      s.innerHTML = s.textContent.replace(/\d+/g, d => +d <= nref ? `<a href="#ref-${d}">${d}</a>` : d);
  } else {
    maubia = '#8e1b2c'; const sv = $('.mast svg'); bieuTuong = sv.outerHTML; moTa = sach($('.mast p')?.textContent).replace(/\s*Bộ đọc:\s*BS\. Thái Bình Dương\.?/, '').replace(/[\s.·]*BS\. Thái Bình Dương\.?$/, '.'); var tenbia = ten;
    const MAU = ['#8e1b2c', '#1f5fa8', '#6b3fa0', '#2e7d32', '#c25a00', '#00796b', '#7a4a2a', '#4a5a70', '#8a3b12'];
    const mo = $('#v-tu-dien .vsub'), SEC = [[4, 'Hiểu đơn giản', ''], [5, 'Cách đọc / cách tính', ''], [6, 'Ví dụ minh hoạ', ' vd'], [7, 'Dễ nhầm', ' nh']];
    CATS.forEach(([k, t], i) => {
      const c = { ma: String.fromCharCode(65 + i), ten: t, mau: MAU[i % 9], bai: [] };
      TERMS.forEach((x, j) => {
        if (x[0] !== k) return;
        const n = el('article', 'pr-ds'); n.id = 'v-d' + j;
        n.innerHTML = `<h1>${esc(x[1])}</h1><p class="vi">${esc(x[3])}</p>` + (x[2] ? `<p class="al">Cũng gọi: ${esc(x[2].split('|').join(', '))}</p>` : '') +
          SEC.filter(s => x[s[0]]).map(s => `<div class="mu${s[2]}"><b>${s[1]}</b><p>${esc(x[s[0]])}</p></div>`).join('');
        c.bai.push({ id: n.id, ten: `${x[1]}: ${x[3]}`, node: n });
      });
      ch.push(c);
    });
    const G = eval('typeof GROUPS!=="undefined"?GROUPS:{}'), c = { ma: 'J', ten: sach($('#v-cau-hoi .vh').textContent), mau: '#8e1b2c', bai: [] };
    CL.forEach((x, i) => {
      const n = el('article', 'pr-ds'); n.id = 'v-cl-' + x.id;
      n.innerHTML = `<h1>${esc(x.name)}</h1>` + (i ? '' : `<p>${esc($('#v-cau-hoi .vsub').textContent)}</p>`) + `<p>${esc(x.when)}</p><p class="al">${esc(x.src)} Hướng dẫn báo cáo: <b>${esc(x.rep)}</b>. Công cụ đánh giá sai lệch: <b>${esc(x.rob)}</b>.</p>` +
        ['A', 'B', 'C', 'D'].map(g => { const q = x.qs.filter(q => q[0] === g); return q.length ? `<h3>${esc(G[g] || g)}</h3>` + q.map(q => `<div class="cau"><span class="so">${esc(q[1])}</span><div><b>${esc(q[2])}</b><p><b>Tìm ở đâu:</b> ${esc(q[3])}</p><p><span class="co">Cờ đỏ:</span> ${esc(q[4])}</p></div></div>`).join('') : ''; }).join('');
      c.bai.push({ id: n.id, ten: x.name, node: n });
    });
    const r = el('article', 'pr-ds'); r.id = 'v-bao-cao';
    r.innerHTML = `<h1>Hướng dẫn báo cáo và công cụ đánh giá</h1><table class="t"><thead><tr><th>Thiết kế</th><th>Báo cáo</th><th>Đánh giá sai lệch</th></tr></thead><tbody>${REPORT.map(x => `<tr>${x.map(y => `<td>${esc(y)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    c.bai.push({ id: r.id, ten: 'Hướng dẫn báo cáo và công cụ đánh giá', node: r }); ch.push(c);
    congcu.push('Phân tích bài báo', 'Tính nhanh ARR, NNT', 'Thư viện bài đã đọc');
  }

  /* 2. làm sạch từng bài */
  const TT = '.calc,.tc,#gpw,.sliders,.sm-strip,.gflt,.gopen';
  for (const c of ch) c.bai = c.bai.filter(b => {
    const n = b.node, slug = [...doi].find(x => x[1] === b.id)?.[0] || '';
    n.hidden = false; n.removeAttribute('hidden'); n.classList.add('pr-a'); if (kieu === 'bs') n.classList.add('pr-bs');
    if (!n.style.getPropertyValue('--c')) n.style.setProperty('--c', c.mau);
    if (/(^|-)qr(-|$)/.test(b.id) || $('.qrgrid', n)) {        // trang QR: bỏ; giữ lại link khuyến cáo gốc nếu có
      const lk = $$('a[href^="http"]', n).filter(a => !/github|drive\.google|youtu|claude/.test(a.href)), m = new Map();
      lk.forEach(a => { const t = sach(a.textContent); if (t && (!m.has(a.href) || m.get(a.href).length < t.length)) m.set(a.href, t); });
      if (!m.size) { log.push('bỏ trang QR: ' + b.id); return false; }
      const hh = $$('h3', n).map(h => sach(h.textContent)).find(t => /khuyến cáo/i.test(t)) || 'Khuyến cáo gốc';
      b.ten = hh; n.innerHTML = `<h1 class="vt">${hh}</h1><div class="paper"><ul>${[...m].map(([u, t]) => `<li><a href="${esc(u)}">${esc(t)}</a>: ${esc(u)}</li>`).join('')}</ul></div>`;
      return true;
    }
    $$('script,noscript,.pn2,.pn,.fz,.res,.qrc,.qrgrid,.qrgrid4,#hoi-home,#hoi,.consult', n).forEach(e => e.remove());
    // ảnh QR lẻ trong bài
    const KHO = [[/nguy cơ tim mạch/i, 'So-tay-nguy-co-tim-mach'], [/động mạch vành/i, 'So-tay-DMV/sotay'], [/suy tim/i, 'So-tay-suy-tim'], [/siêu âm/i, 'So-tay-sieu-am-tim'], [/tạo nhịp/i, 'So-tay-pacing'], [/bệnh cơ tim/i, 'So-tay-benh-co-tim'], [/chu phẫu/i, 'So-tay-nguy-co-chu-phau'], [/hồi sức/i, 'So-tay-hoi-suc-tim-mach'], [/kháng sinh/i, 'So-tay-khang-sinh'], [/điều dưỡng/i, 'So-tay-dieu-duong'], [/đột quỵ/i, 'So-tay-dot-quy'], [/thần kinh/i, 'So-tay-benh-ly-than-kinh'], [/bẩm sinh/i, 'So-tay-can-thiep-tim-bam-sinh'], [/tim mạch thường gặp/i, 'So-tay-benh-tim-mach'], [/khoa học|data/i, 'So-tay-data-science']];
    $$('img[src^="data:image/svg+xml;base64"]', n).filter(e => /REC-SVG-20010904[\s\S]*viewBox="0 0 200 200"/.test(atob(e.getAttribute('src').split(',')[1]).slice(0, 600))).forEach(e => {   // mã QR tới sổ khác → địa chỉ web
      const o = e.closest('a') || e, nhan = o.nextElementSibling, k = nhan && KHO.find(x => x[0].test(nhan.textContent)); b.qr = 1;
      if (k) { const u = cfg.url.split('/').slice(0, 3).join('/') + '/' + k[1] + '/'; nhan.after(el('div', 'small', `<a href="${u}">${u.replace('https://', '')}</a>`)); } else log.push(`bỏ mã QR không rõ đích ở ${b.id}`);
      o.remove();
    });
    if (b.qr) { const w = document.createTreeWalker(n, 4); while (w.nextNode()) w.currentNode.data = w.currentNode.data.replace(/Quét mã để mở bản web/, 'Mở bản web theo địa chỉ dưới đây'); }
    $$('.tai', n).forEach(e => { const x = $$('a', e).map(a => sach(a.textContent)); e.replaceWith(el('p', 'pr-web', `${x.map(esc).join(' · ')}: ở bản web <a href="${cfg.url}#${slug}">${cfg.url}#${slug}</a>`)); });
    $$('.dlb', n).forEach(e => e.remove());
    $$('a.qra, img[alt^="Mã QR"]', n).forEach(e => { log.push('bỏ ảnh QR trong ' + b.id); e.remove(); });
    const tl = $$(TT, n);
    if (tl.length) {
      const tenct = tl.flatMap(e => $$('h3,h4', e).slice(0, 1).map(h => { h = h.cloneNode(true); $$('sup', h).forEach(x => x.remove()); return sach(h.textContent).replace(/^\d+\.\s*/, ''); })).filter((x, i, a) => x && x.length < 90 && a.indexOf(x) === i);
      const p = el('p', 'pr-web', `Dùng ở bản web: <a href="${cfg.url}#${slug}">${cfg.url}#${slug}</a>` + (tenct.length > 1 ? ` (${tenct.map(esc).join(' · ')})` : ''));
      tl[0].before(p); tl.forEach(e => e.remove());
      $$('.calc-hint', n).forEach(e => e.remove());
      $$('p,div,ul', n).forEach(e => { const a = $$('a[href^="#"]', e); if (a.length > 1 && !e.contains(p) && a.every(x => /^#c-|^#[a-z]{1,3}-[a-z]/.test(x.getAttribute('href')) && !document.getElementById(x.getAttribute('href').slice(1)))) e.remove(); });
      const pp = $('.paper', n) || n; let r = 0;             // tiêu đề trơ sau khi bỏ công cụ
      $$('h3', pp).forEach(h => { const k = h.nextElementSibling; if (!k || /^H[1-4]$/.test(k.tagName) && !sach(k.textContent)) { h.remove(); r++; } });
      log.push(`trang công cụ: ${b.id} (${tl.length} khối tương tác, còn ${sach(pp.textContent).length} ký tự)`);
    }
    $$('details', n).forEach(d => {                            // mở sẵn mọi mục gập
      const s = $('summary', d), v = el('div', d.className); v.id = d.id; if (s) { const g = el('p', 'gn'); g.append(...s.childNodes); v.append(g); }
      v.append(...[...d.childNodes].filter(x => x !== s)); d.replaceWith(v);
    });
    $$('input,select,textarea,button', n).forEach(e => {
      if (/^(checkbox|radio)$/.test(e.type)) { const k = e.nextSibling, c = el('span', 'cb'), m = k && k.nodeType === 3 && k.data.match(/^\s*\S{1,14}(?=\s|$)/); if (m) { const w = el('span', 'dinh'); w.append(c, m[0].replace(/^\s+/, ' ')); k.data = k.data.slice(m[0].length); e.replaceWith(w); } else e.replaceWith(c); }
      else if (e.tagName === 'BUTTON') { log.push(`bỏ nút "${sach(e.textContent)}" ở ${b.id}`); e.remove(); }
      else { log.push(`ô nhập ngoài công cụ ở ${b.id} → chỗ điền tay`); e.replaceWith(el('span', 'cho')); }
    });
    // hàng tiêu đề đầu bảng vào <thead> để lặp lại khi bảng sang trang
    $$('table', n).forEach(t => {
      if (t.tHead) return; const r = t.rows[0];
      if (r && r.cells.length && [...r.cells].every(x => x.tagName === 'TH') && t.rows.length > 1 && ![...r.cells].some(x => x.rowSpan > 1)) { const h = document.createElement('thead'); h.append(r); t.insertBefore(h, $('tbody', t)); }
    });
    $$('col[style]', n).forEach(x => 0);
    return true;
  });
  const chon = ch.filter(c => c.bai.length);

  for (const c of chon) for (const b of c.bai) { const d = el('div', 'pr-dau'), h = $('h1', b.node); const t = []; for (let x = b.node.firstElementChild; x; x = x.nextElementSibling) { t.push(x); if (x === h) break; } if (h && t.at(-1) === h) d.append(...t); b.node.prepend(d); }
  /* 3. link và chữ "trang N" */
  const goc = document.createElement('div'); goc.id = 'pr';
  chon.forEach((c, i) => {
    const s = el('section', 'pr-ch'); s.style.setProperty('--c', c.mau); s.style.setProperty('page', 'c' + i);
    const bg = el('div', 'pr-bang', (c.ma ? `<i>${esc(c.ma)}</i>` : '') + `<span>${esc(c.ten)}</span>`); s.append(bg);
    c.bai.forEach((b, j) => { if (!j) b.node.firstElementChild.prepend(bg); s.append(b.node); }); goc.append(s);
  });
  const idset = new Set(chon.flatMap(c => c.bai.map(b => b.id)));
  const biaDL = { tenbia, moTa, nhan, bieuTuong, maubia };
  document.body.replaceChildren(goc); document.body.removeAttribute('class'); document.body.removeAttribute('style');
  const dich = s => { if (doi.has(s)) return idset.has(doi.get(s)) ? doi.get(s) : null; const e = document.getElementById(s); return e ? s : null; };
  const baiCua = id => document.getElementById(id)?.closest('.pr-a')?.id;
  const soBai = N => cu.get(N);
  const spn = id => { const s = el('span', 'so-trang', '000'); s.dataset.toi = id; return s; };
  for (const a of $$('a[href]', goc)) {
    const h = a.getAttribute('href');
    if (!h.startsWith('#')) { if (!/^(https?:|mailto:|tel:)/.test(h)) { a.href = new URL(h, cfg.url).href; } a.removeAttribute('target'); continue; }
    const s = decodeURIComponent(h.slice(1)), d = dich(s);
    if (!d) {
      if (kieu === 'nr' && /^t-/.test(s)) { a.href = cfg.url + '#' + s; a.append(' (bản web)'); }
      else if (s === 'home') a.href = '#dau';
      else { log.push(`link nội bộ mất đích: #${s} ("${sach(a.textContent).slice(0, 40)}")`); if (/công cụ|máy tính/i.test(a.textContent)) a.href = cfg.url + '#' + s; else a.replaceWith(...a.childNodes); }
      continue;
    }
    a.setAttribute('href', '#' + d);
    const w = document.createTreeWalker(a, 4), ns = []; while (w.nextNode()) ns.push(w.currentNode);
    if (/^\s*(xem\s+)?(trang|tr\.)\s*\d+/i.test(a.textContent) || /\btrang\s+\d+/i.test(a.textContent) || idset.has(d) && /^\s*\d+(\s*[–-]\s*\d+)?\s*$/.test(a.textContent)) {
      let dau = true;
      for (const t of ns) {
        const ps = t.data.split(/(\d+)/); if (ps.length < 2) continue;
        const f = document.createDocumentFragment(); let truoc = '';
        ps.forEach((x, i) => {
          if (i % 2 && (dau || /[–-]\s*$/.test(truoc))) {
            const m = dau ? baiCua(d) || d : soBai(+x); dau = false;
            if (m) f.append(spn(m)); else { log.push(`không đổi được số "${x}" trong link "${a.textContent}"`); f.append(x); }
          } else f.append(x);
          truoc = x;
        });
        t.replaceWith(f);
      }
    }
  }
  if (cu.size) {                                               // "trang N" viết thường, không có link
    const w = document.createTreeWalker(goc, 4), ns = []; while (w.nextNode()) { const p = w.currentNode.parentElement; if (/[Tt]rang\s+\d/.test(w.currentNode.data) && !p.closest('a,.ref,.refs,svg,.pr-web')) ns.push(w.currentNode); }
    for (const t of ns) {
      const re = /([Tt]rang\s+)(\d+)(?![\d–-])/g, f = document.createDocumentFragment(); let m, k = 0, co = 0;
      while ((m = re.exec(t.data))) {
        const truoc = (t.data.slice(Math.max(0, m.index - 45), m.index)), bai = soBai(+m[2]);
        if (!bai || !idset.has(bai) || /(Bảng|Hình|Figure|Table|bản gốc|toàn văn|supplement|phụ lục của|;\d+:)/i.test(truoc)) { log.push(`GIỮ NGUYÊN chữ "${truoc.slice(-30)}${m[0]}" ở ${t.parentElement.closest('.pr-a')?.id}`); continue; }
        f.append(t.data.slice(k, m.index)); const a = el('a', 'xt'); a.href = '#' + bai; a.append(m[1], spn(bai)); f.append(a); k = m.index + m[0].length; co = 1;
        log.push(`đổi số trang: "…${truoc.slice(-30)}${m[0]}" → link ${bai}`);
      }
      if (co) { f.append(t.data.slice(k)); t.replaceWith(f); }
    }
    const w2 = document.createTreeWalker(goc, 4); while (w2.nextNode()) if (/bản PDF|quét (mã|để)|mã QR/i.test(w2.currentNode.data) && !w2.currentNode.parentElement.closest('.ref'))
      log.push(`xem lại chữ: "${sach(w2.currentNode.data).slice(0, 120)}" ở ${w2.currentNode.parentElement.closest('.pr-a')?.id}`);
  }
  // chữ chỉ đúng với bản có QR
  const w3 = document.createTreeWalker(goc, 4); while (w3.nextNode()) { const t = w3.currentNode; t.data = t.data.replace(/[;,]\s*quét mã QR ở trang cuối/i, '; địa chỉ web ở bìa').replace(/Quét mã để mở bản web/, 'Mở bản web theo địa chỉ ở bìa').replace(/, mã QR(?=\s*$|\s+tại)/, ', địa chỉ web').replace(/Quét mã QR "Bản web" ở trang Mã QR & liên hệ cuối sổ/, 'Mở bản web theo địa chỉ ở bìa'); }

  /* 4. bìa, mục lục */
  const b = biaDL, bia = el('section', 'pr-bia'); bia.id = 'dau'; bia.style.setProperty('--bia', b.maubia);
  bia.innerHTML = `<svg class="ecg" style="bottom:${congcu.length > 5 ? 74 : congcu.length ? 52 : 41}mm" viewBox="0 0 148 30" preserveAspectRatio="none"><polyline fill="none" stroke="${b.maubia === '#16324f' ? '#e5484d' : '#ffe47e'}" stroke-width="0.9" stroke-linejoin="round" stroke-linecap="round" points="0,18 40,18 46,18 49,14 52,18 60,18 63,22 66,2 69,27 72,18 80,18 85,13 92,18 148,18"/></svg>
  <div class="pr-in"><span class="pr-chip">${b.bieuTuong}</span><p class="tg">BS. Thái Bình Dương</p><h1>${esc(b.tenbia)}</h1><p class="mt">${esc(b.moTa)}</p>${b.nhan ? `<p class="mt" style="margin-top:3mm;font-weight:600">${esc(b.nhan)}</p>` : ''}
  <div class="ch"><p><b>Theo bản web ngày ${esc(cfg.ngay)}</b></p><p>Bản web: <a href="${cfg.url}">${cfg.url.replace('https://', '')}</a></p>${congcu.length ? `<p>Công cụ tương tác chỉ có ở bản web: ${congcu.map(x => esc(x).replace(/\?$/, '')).join('; ')}.</p>` : ''}<p>Tài liệu tham khảo nội bộ, không thay thế đánh giá lâm sàng.</p></div></div>`;
  const ml = el('section', 'pr-ml' + (idset.size > 150 ? ' day' : ''), '<h1>Mục lục</h1>');
  chon.forEach(c => {
    const g = el('div', 'nhom'); g.style.setProperty('--c', c.mau);
    g.innerHTML = `<a class="tn" href="#${c.bai[0].id}">${c.ma ? `<i>${esc(c.ma)}</i>` : ''}<span>${esc(c.ten)}</span></a>` + c.bai.map(x => `<a class="d" href="#${x.id}"><span>${esc(x.ten)}</span><u></u><b class="so-trang" data-toi="${x.id}">000</b></a>`).join('');
    ml.append(g);
  });
  document.body.prepend(bia, ml);
  // chân trang từng chương
  const q = s => '"' + s.replace(/\\/g, '').replace(/"/g, '\\"') + '"', cat = (s, n) => s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
  const chan = (t, m) => `@bottom-left{content:${q(cat(ten, 62))};font:600 7pt Inter;color:#5b6675;vertical-align:top;padding-top:2.6mm;white-space:nowrap}@bottom-center{content:"";width:0}@bottom-right{content:${q(t ? cat(t, 48) + '\u2003' : '')} counter(page);font:700 7.5pt Inter;color:${m};vertical-align:top;padding-top:2.5mm;white-space:nowrap}`;
  const st = el('style'), giaiMau = m => { const i = el('i'); i.style.color = m; goc.append(i); const r = getComputedStyle(i).color; i.remove(); return r; };
  st.textContent = `@page dau{${chan('', '#16324f')}}` + chon.map((c, i) => `@page c${i}{${chan((c.ma ? c.ma + ' · ' : '') + c.ten, giaiMau(c.mau))}}`).join('');
  document.head.append(st);
  return { ten, kieu, log, tenbia, chuong: chon.map(c => ({ ma: c.ma, ten: c.ten, bai: c.bai.map(b => ({ id: b.id, ten: b.ten })) })) };
}

/* ====== chạy trong trang: đo, chống tràn, chữ ≥ 7 pt, xếp trang ====== */
function dan() {
  const $$ = (q, e = document) => [...e.querySelectorAll(q)], log = [];
  const pr = document.getElementById('pr'), MM = 96 / 25.4, W = 130 * MM, H = 187 * MM - 2;
  const Z = parseFloat(getComputedStyle(pr).zoom) || 1, MIN = 7 * 96 / 72 / Z;            // px trước zoom
  document.body.style.width = W + 'px';
  const san = goc => {                                                                       // sàn cỡ chữ
    const w = document.createTreeWalker(goc, 4), s = new Set(); while (w.nextNode()) if (w.currentNode.data.trim()) s.add(w.currentNode.parentElement);
    for (const e of s) { if (e.closest('svg')) continue; let z = 1; for (let p = e; p && p !== pr; p = p.parentElement) { const k = parseFloat(p.style.zoom); if (k) z *= k; } if (parseFloat(getComputedStyle(e).fontSize) * z < MIN - .02) e.style.setProperty('font-size', (MIN / z).toFixed(2) + 'px', 'important'); }
  };
  san(pr);
  const rong = e => e.getBoundingClientRect();
  // bảng, khối tràn ngang
  const tran = e => { const p = e.closest('.scroll,.tw,.sx,td') || e.parentElement, r = rong(e), k = rong(p); return Math.max(r.right - k.right, e.scrollWidth - e.clientWidth > 1 ? e.scrollWidth - e.clientWidth : 0); };
  for (const t of $$('table', pr)) for (const c of ['hep', 'nho', 'hep2']) { if (tran(t) <= 1) break; t.classList.add(c); if (c === 'hep2') log.push('bảng rất chật, phải ngắt trong từ: ' + t.closest('.pr-a').id); }
  for (const g of $$('.grid2,.grid3', pr)) if ([...g.children].some(x => x.scrollWidth > x.clientWidth + 1 || $$('table', x).some(t => tran(t) > 1 || t.matches('.hep2')))) g.classList.add('mot');
  // hình SVG: chữ tối thiểu 7 pt. Dải ECG: dựng lại hàng marker; hình khác: phóng cả hình trước, thiếu mới phóng chữ
  const PT7 = 7 * 96 / 72, NS = 'http://www.w3.org/2000/svg';
  const kt = (s, ts) => ts.flatMap(t => { const m = t.getScreenCTM(), k = Math.hypot(m.a, m.b); return [t, ...$$('tspan', t)].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())).map(e => ({ e, k, px: parseFloat(getComputedStyle(e).fontSize) * k })); });
  const daiECG = s => {
    const vb = s.viewBox.baseVal, F = +(PT7 / Math.hypot(s.getScreenCTM().a, s.getScreenCTM().b)).toFixed(2), xep = [], ha = (e, y) => e.setAttribute('y', y.toFixed(1));
    const cho = (h, x0, x1) => { let r = 0; while ((h[r] || []).some(q => x0 < q[1] + F * .15 && x1 > q[0] - F * .15)) r++; (h[r] = h[r] || []).push([x0, x1]); return r; };
    let y0 = 106;
    const mk = $$('.mk', s).sort((p, q) => +$$('text', p)[0]?.getAttribute('x') - +$$('text', q)[0]?.getAttribute('x'));
    for (const g of mk) { const t = $$('text', g)[0]; if (!t) continue; t.style.fontSize = F + 'px'; const x = +t.getAttribute('x'), w = t.getComputedTextLength(), c = Math.min(Math.max(x, w / 2), vb.width - w / 2); t.setAttribute('x', c); const r = cho(xep, c - w / 2, c + w / 2); ha(t, y0 + F * (1.05 + r * 1.02)); $$('line', g).forEach(l => { l.setAttribute('y1', y0); l.setAttribute('y2', y0 + F * .22); }); }
    y0 += F * (.35 + 1.02 * xep.length);
    const br = $$('.bar', s), hang = [...new Set(br.map(g => +$$('rect', g)[0].getAttribute('y')))].sort((p, q) => p - q);
    for (const h of hang) {
      const nh = br.filter(g => +$$('rect', g)[0].getAttribute('y') === h).sort((p, q) => $$('rect', p)[0].x.baseVal.value - $$('rect', q)[0].x.baseVal.value), duoi = []; const Hb = F * 1.25;
      nh.forEach((g, i) => {
        const r = $$('rect', g)[0], t = $$('text', g)[0], x = r.x.baseVal.value, w = r.width.baseVal.value; ha(r, y0); r.setAttribute('height', Hb.toFixed(1)); if (!t) return;
        t.style.fontSize = F + 'px'; const L = t.getComputedTextLength(), sau = nh[i + 1] ? $$('rect', nh[i + 1])[0].x.baseVal.value : vb.width; t.setAttribute('text-anchor', 'start');
        const mau = () => { const f = r.getAttribute('fill'); t.setAttribute('fill', f === '#9aa7b6' ? '#5b6675' : f); };
        if (L + F * .4 <= w) { t.setAttribute('x', x + F * .2); ha(t, y0 + F * .96); }
        else if (sau - (x + w) >= L + F * .4) { t.setAttribute('x', x + w + F * .2); ha(t, y0 + F * .96); mau(); }
        else { const c = Math.min(x, vb.width - L); t.setAttribute('x', c); ha(t, y0 + Hb + F * (.95 + 1.02 * cho(duoi, c, c + L))); mau(); }
      });
      y0 += Hb + F * (.25 + 1.02 * duoi.length);
    }
    s.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.width} ${(y0 + F * .15).toFixed(1)}`);
  };
  // chữ trong hình thò khỏi khung nhìn (bị cắt): nới viewBox cho đủ chữ
  const noi = s => {
    const vb = s.viewBox.baseVal; if (!vb || !vb.width || s.matches('.ecg-strip') && $$('.mk', s).length) return; const m = s.getScreenCTM().inverse(); let x0 = vb.x, y0 = vb.y, x1 = vb.x + vb.width, y1 = vb.y + vb.height;
    for (const t of $$('text', s)) { if (!t.textContent.trim()) continue; const q = rong(t), a = new DOMPoint(q.left, q.top).matrixTransform(m), b = new DOMPoint(q.right, q.bottom).matrixTransform(m); x0 = Math.min(x0, a.x - 1); x1 = Math.max(x1, b.x + 1); y0 = Math.min(y0, a.y); y1 = Math.max(y1, b.y); }
    if (x0 < vb.x - .5 || y0 < vb.y - .5 || x1 > vb.x + vb.width + .5 || y1 > vb.y + vb.height + .5) { s.setAttribute('viewBox', [x0, y0, x1 - x0, y1 - y0].map(v => v.toFixed(1)).join(' ')); return 1; }
  };
  let nNoi = 0; for (const s of $$('svg', pr)) nNoi += noi(s) || 0;
  let nPhong = 0, nDai = 0; const canCot = new Map();
  for (const s of $$('svg', pr)) {
    const ts = $$('text', s).filter(t => t.textContent.trim()); if (!ts.length) continue;
    if (s.matches('.ecg-strip') && $$('.mk,.bar', s).length) { nDai++; daiECG(s); continue; }
    const m = Math.min(...kt(s, ts).map(x => x.px)); if (m >= PT7 - .05) continue;
    const r = rong(s), vb = s.viewBox.baseVal, tl = vb && vb.width ? vb.height / vb.width : r.height / r.width, that = vb && vb.width ? Math.hypot(s.getScreenCTM().a, s.getScreenCTM().b) * vb.width : r.width;
    const W1 = Math.min(that * PT7 / m * 1.01, W, 118 * MM / tl); if (W1 < that * 1.02) continue;
    nPhong++; s.style.cssText += `;width:${(W1 / Z).toFixed(1)}px;max-width:100%;height:auto;max-height:none;display:block;margin-left:auto;margin-right:auto`; s.removeAttribute('height'); s.removeAttribute('width');
    for (let p = s.parentElement; p && !p.matches('.pr-a'); p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'grid' && c.gridTemplateColumns.split(' ').length > 1 && !p.matches('.num')) canCot.set(p, Math.max(canCot.get(p) || 0, W1)); else p.style.maxWidth = 'none'; if (/flex/.test(c.display) && c.flexDirection === 'row') p.style.flexWrap = 'wrap'; }
  }
  for (const [g, w] of canCot) { const m = getComputedStyle(g).gridTemplateColumns.split(' ').length, n = Math.max(1, Math.min(m, Math.floor((W + 8) / (w + 6)))); if (n < m || w > W / m) g.style.setProperty('grid-template-columns', `repeat(${n},minmax(0,1fr))`, 'important'); }
  for (const s of $$('svg', pr)) {
    const ts = $$('text', s).filter(t => t.textContent.trim()); if (!ts.length) continue; let nho = 0;
    for (const x of kt(s, ts)) if (x.px < PT7 - .05) { nho++; x.e.style.fontSize = (PT7 / x.k).toFixed(2) + 'px'; }
    if (nho) noi(s);
    const bb = ts.map(rong); let ch = 0; for (let i = 0; i < bb.length; i++) for (let j = i + 1; j < bb.length; j++) { const x = Math.min(bb[i].right, bb[j].right) - Math.max(bb[i].left, bb[j].left), y = Math.min(bb[i].bottom, bb[j].bottom) - Math.max(bb[i].top, bb[j].top); if (x > 1.5 && y > 4) ch++; }
    if (ch || nho) log.push(`SVG ${s.closest('.pr-a').id}: phóng riêng ${nho}/${ts.length} chữ, cặp chữ chồng nhau ${ch}`);
  }
  log.push(`SVG: nới khung cho chữ khỏi bị cắt ${nNoi}, phóng cả hình ${nPhong}, dựng lại dải ECG ${nDai}`);
  for (const a of $$('.pr-a', pr)) { const ra = rong(a); for (const e of $$('*', a)) { if (e.closest('svg') && e.tagName !== 'svg') continue; const r = rong(e); if (r.width && r.right > ra.right + 1.5) { log.push(`TRÀN NGANG ${(r.right - ra.right).toFixed(0)}px: ${a.id} <${e.tagName.toLowerCase()} ${e.className.baseVal ?? e.className}>`); break; } } }
  // số thứ tự danh sách ba chữ số không thò ra lề
  for (const o of $$('ol', pr)) if (Math.max(o.start + o.children.length - 1, ...[...o.children].map(l => l.value || 0)) > 99) o.style.setProperty('padding-left', '40px', 'important');
  // khối thấp giữ nguyên khối
  for (const e of $$('.box,.bed,.warn,.note,.card,.flow,.grid2,.grid3,.gfig,.case,.formula,table,ul,ol,.mu', pr)) { const h = rong(e).height; if (h < H * .42 || (e.matches('.gfig,.flow') && h < H * .95)) e.classList.add('giu'); }
  // tiêu đề đi cùng khối giữ ngay sau
  let lien = 0; for (const h of $$('h2,h3,h4,.gth,p.gn', pr)) { const k = h.nextElementSibling; if (k && !h.parentElement.matches('.giu-doi') && (rong(k).height < H * .42)) { const d = document.createElement('div'); d.className = 'giu giu-doi'; h.before(d); d.append(h, k); lien++; } }
  for (const a of $$('.pr-a', pr)) {                                                          // tên bài không đứng lẻ: đi cùng khối đầu
    const h = a.querySelector(':scope > .pr-dau'), k = h && (h.nextElementSibling?.matches('.paper') ? h.nextElementSibling.firstElementChild : h.nextElementSibling);
    if (k && rong(k).height < H * .42) k.classList.add('giu'); }
  const sanSVG = a => { for (const s of $$('svg', a)) for (const x of kt(s, $$('text', s).filter(t => t.textContent.trim()))) if (x.px < PT7 - .05) x.e.style.fontSize = (PT7 / x.k).toFixed(2) + 'px'; };
  // từng bài: vừa một trang thì không cắt; dôi ≤ 14% thì thu nhẹ; dài hơn thì sang trang mới
  let co = 0, dai = 0;
  for (const a of $$('.pr-a', pr)) {
    let h = rong(a).height;
    for (const t of $$('img.the', a)) t.style.cssText += `;width:${128 * MM / Z}px;max-width:none`;      // thẻ in đúng cỡ thật 128 mm
    if (h > H && h < H * 1.16 && !a.querySelector('img.the')) for (const z of [.97, .94, .91, .88]) { a.style.zoom = z; san(a); sanSVG(a); h = rong(a).height; if (h <= H) { co++; break; } }
    if (h > H && a.style.zoom) { a.style.zoom = ''; $$('[style*="important"]', a).forEach(e => e.style.removeProperty('font-size')); san(a); h = rong(a).height; }
    if (h <= H) a.classList.add('vua'); else dai++;
  }
  let nho = 0; for (const e of $$('.pr-a *', pr)) if (!e.closest('svg') && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())) { let z = Z; for (let p = e; p && p !== pr; p = p.parentElement) z *= parseFloat(p.style.zoom) || 1; if (parseFloat(getComputedStyle(e).fontSize) * z * .75 < 6.95) nho++; }
  log.push(`bài: ${$$('.pr-a').length}; thu nhẹ cho vừa trang: ${co}; dài hơn một trang: ${dai}; chữ < 7 pt: ${nho}`);
  document.body.style.width = '';
  for (const a of $$('.pr-a', pr)) { a.querySelector(':scope > .pr-dau').id = a.id; a.removeAttribute('id'); }   // đích đặt ở tiêu đề, để số trang đúng khi khối bị đẩy sang trang sau
  return log;
}

const datSo = m => { for (const e of document.querySelectorAll('.so-trang')) if (m[e.dataset.toi]) e.textContent = m[e.dataset.toi]; };

/* ====== đọc đích đặt tên trong PDF ====== */
function docDich(doc) {
  const ds = doc.catalog.lookup(PDFName.of('Dests')) , o = {}, so = new Map(); doc.getPages().forEach((p, i) => so.set(p.ref.toString(), i + 1));
  const them = (k, v) => { v = v instanceof PDFRef ? doc.context.lookup(v) : v; if (v instanceof PDFDict) v = v.lookup(PDFName.of('D')); if (v instanceof PDFArray) o[k] = { trang: so.get(v.get(0).toString()), ref: v.get(0), x: v.get(2), y: v.get(3) }; };
  if (ds instanceof PDFDict) for (const [k, v] of ds.entries()) them(k.decodeText(), v);
  const nm = doc.catalog.lookup(PDFName.of('Names')), dt = nm instanceof PDFDict && nm.lookup(PDFName.of('Dests'));
  const di = n => { const N = n.lookup(PDFName.of('Names')), K = n.lookup(PDFName.of('Kids')); if (N) for (let i = 0; i < N.size(); i += 2) them(N.lookup(i).decodeText(), N.get(i + 1)); if (K) for (let i = 0; i < K.size(); i++) di(K.lookup(i)); };
  if (dt) di(dt); return o;
}
function danhDau(doc, tt, dd) {
  const cx = doc.context, goc = cx.nextRef(), muc = [['Bìa', null, { ref: doc.getPages()[0].ref }], ['Mục lục', null, { ref: doc.getPages()[1].ref }], ...tt.chuong.map(c => [(c.ma ? c.ma + '. ' : '') + c.ten, c.bai, dd[c.bai[0].id]])];
  const nut = (ds, cha) => {
    const rs = ds.map(() => cx.nextRef());
    ds.forEach(([t, con, d], i) => {
      const o = { Title: PDFHexString.fromText(t), Parent: cha, Dest: cx.obj([d.ref, PDFName.of('XYZ'), PDFNumber.of(0), d.y || PDFNumber.of(596), PDFNumber.of(0)]) };
      if (i) o.Prev = rs[i - 1]; if (i < ds.length - 1) o.Next = rs[i + 1];
      if (con && con.length) { const k = nut(con.map(b => [b.ten, null, dd[b.id]]).filter(x => x[2]), rs[i]); o.First = k[0]; o.Last = k.at(-1); o.Count = PDFNumber.of(-k.length); }
      cx.assign(rs[i], cx.obj(o));
    }); return rs;
  };
  const r = nut(muc, goc); cx.assign(goc, cx.obj({ Type: 'Outlines', First: r[0], Last: r.at(-1), Count: r.length }));
  doc.catalog.set(PDFName.of('Outlines'), goc); doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
}

(async () => {
  const t0 = Date.now(), buoc = x => opt.do && console.error(((Date.now()-t0)/1000).toFixed(1), x), br = await chromium.launch(), html = fs.readFileSync(src, 'utf8');
  const js = /const B=\{"V"|const TERMS=/.test(html);                  // hai sổ dựng nội dung bằng JS; còn lại tắt JS
  const pg = await br.newPage({ viewport: { width: 1000, height: 1400 }, colorScheme: 'light', javaScriptEnabled: js, serviceWorkers: 'block' });
  await pg.route('**/*', r => r.request().isNavigationRequest() ? r.fulfill({ body: html.replace(/<link\b[^>]*https?:[^>]*>/g, ''), contentType: 'text/html; charset=utf-8' }) : r.abort());   // không ra mạng, chữ Inter trên máy
  await pg.goto('file://' + src, { waitUntil: 'load' });
  buoc('nạp');
  const tt = await pg.evaluate(dung, { url: URL_WEB, ngay: NGAY });
  buoc('dựng');
  await pg.evaluate(c => { const s = document.createElement('style'); s.textContent = c; document.head.append(s); }, CSS + (opt.zoom ? `:root{--pz:${opt.zoom}}` : ''));
  await pg.emulateMedia({ media: 'print' });
  await pg.evaluate(() => Promise.all([...document.fonts].map(f => f.load())).then(() => 1));
  buoc('css');
  tt.log.push(...await pg.evaluate(dan));
  buoc('dàn');
  let so = {}, buf, doc, dd, i = 0;
  for (; i < 6; i++) {
    buf = await pg.pdf({ preferCSSPageSize: true, printBackground: true, tagged: false, outline: false });
    buoc('in');
    doc = await PDFDocument.load(buf); dd = docDich(doc);
    const moi = {}; for (const c of tt.chuong) for (const b of c.bai) { if (!dd[b.id]?.trang) throw Error('không thấy trang của ' + b.id); moi[b.id] = dd[b.id].trang; }
    const doi = Object.keys(moi).filter(k => moi[k] !== so[k]).length; so = moi; if (!doi) break;
    await pg.evaluate(datSo, so);
  }
  if (i === 6) throw Error('số trang không ổn định sau 6 lượt');
  if (opt.giu) fs.writeFileSync(out.replace(/\.pdf$/, '.html'), await pg.content());
  await br.close();
  danhDau(doc, tt, dd);
  doc.setTitle(tt.tenbia, { showInWindowTitleBar: true }); doc.setAuthor('BS. Thái Bình Dương'); doc.setSubject(`Theo bản web ngày ${NGAY}`); doc.setProducer('web2pdf'); doc.setCreator('web2pdf'); doc.setLanguage('vi');
  const fin = await doc.save({ useObjectStreams: true }); fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out + '.tam', fin); fs.renameSync(out + '.tam', out);
  const kq = { so: path.basename(out, '.pdf'), ten: tt.tenbia, kieu: tt.kieu, trang: doc.getPageCount(), mb: +(fin.length / 1048576).toFixed(2), giay: Math.round((Date.now() - t0) / 1000), luot: i + 1, url: URL_WEB, soTrang: so, chuong: tt.chuong, log: tt.log };
  fs.writeFileSync(out.replace(/\.pdf$/, '.json'), JSON.stringify(kq, null, 1));
  console.log(`${kq.so}: ${kq.trang} trang, ${kq.mb} MB, ${kq.giay}s, ${kq.luot} lượt`);
})().catch(e => { console.error('LỖI', path.basename(out), e.stack); process.exit(1); });
