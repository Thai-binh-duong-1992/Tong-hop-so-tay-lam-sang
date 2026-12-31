"""Kiểm PDF so với web. python3 kiem.py <index.html> <ra.pdf> | --bang <thư mục>. Đọc thẳng index.html, không dùng lại DOM của web2pdf."""
import sys, re, json, glob, os, unicodedata
def bang(d):
    print(f"\n{'Sổ':34}|{'trang':>6} |{'MB':>6} |{'khớp chữ':>9} |{'câu':>6} | lỗi khác")
    for f in sorted(glob.glob(d + '/*.kiem.json')):
        k = json.load(open(f)); print(f"{k['so']:34}|{k['trang']:>6} |{k['mb']:>6} |{k['khop']:>8}% |{k['cau']:>6} | {k['tom']}")
if sys.argv[1] == '--bang': bang(sys.argv[2]); sys.exit()
import pymupdf, lxml.html
web, pdf = sys.argv[1:3]; J = json.load(open(pdf[:-4] + '.json')); H = open(web, encoding='utf-8').read()
D = pymupdf.open(pdf); N = len(D)
ch = lambda s: re.sub(r'\s+', '', unicodedata.normalize('NFC', s).replace('\u00ad', '').replace('\u200b', '')).casefold()
so = lambda s: re.sub(r'((?:[Tt]rang|[–-])\s*)\d+', r'\1#', s)          # số trang tham chiếu đổi theo bản mới
# ---- chữ PDF theo trang, bỏ chân trang
MM = 72 / 25.4; T = []; nho = {}; lech = []; mo = []; cam = []
for i, p in enumerate(D):
    t = []; cuoi = None
    for b in p.get_text('dict', flags=pymupdf.TEXT_PRESERVE_WHITESPACE)['blocks']:
        for l in b.get('lines', []):
            for s in l['spans']:
                if not s['text'].strip() or (i and s['bbox'][1] > 197 * MM + 2): continue
                t.append(s['text'])
                if s['size'] < 6.9: nho.setdefault(i + 1, []).append((round(s['size'], 1), s['text'][:25]))
                if i and (s['bbox'][2] > 139 * MM + 2 or s['bbox'][0] < 9 * MM - 2): lech.append((i + 1, s['text'][:30]))
                if cuoi is None or s['bbox'][3] > cuoi[0] + 1: cuoi = (s['bbox'][3], s)
            t.append('\n')
    s = ''.join(t); T.append(s)
    if i and cuoi:
        c = cuoi[1]; r = c['color']; dam = 'Bold' in c['font']
        if dam and len(c['text'].strip()) > 3 and (c['size'] > 9.1 or r == 0xffffff) and i + 1 < N and not re.search(r'[.;:]$', c['text'].strip()): mo.append((i + 1, c['text'][:40]))
    for w in re.findall(r'Hồng Hưng|BVHH|[Cc]laude|bvhh|[Aa]nthropic|(?<![\d.,\u00a0 ])000(?!\d)', s): cam.append((i + 1, w))
# ---- chữ web theo bài
KHOI = set('p div li td th tr h1 h2 h3 h4 h5 table ul ol section article br summary details figure text tspan dt dd dl svg'.split())
BO = 'script style button input select textarea nav'.split()
LOP = 'calc tc calc-hint pn2 crumb fz res qrc qrgrid qrgrid4 consult tai dlb sm-strip gflt gopen sliders fgi pg-no qra'.split()
def cau(root):
    out = []; buf = []
    def xa():
        s = re.sub(r'\s+', ' ', ''.join(buf)).strip(); buf.clear()
        out.extend(x for x in re.split(r'(?<=[.!?;])\s+', s) if len(ch(x)) >= 6)
    def di(e):
        if not isinstance(e.tag, str): 
            if e.tail: buf.append(e.tail)
            return
        cl = (e.get('class') or '').split()
        khoi = e.tag in KHOI or 'lab' in cl
        if e.tag not in BO and not set(cl) & set(LOP) and e.get('id') not in ('gpw', 'hoi-home', 'glist-x'):
            if khoi: xa()
            if e.text: buf.append(e.text)
            for c in e: di(c)
            if khoi: xa()
        if e.tail: buf.append(e.tail)
    di(root); xa(); return out
bai = {}
if J['kieu'] == 'nr':
    s = H[H.index('const B=') + 8:]; B = json.JSONDecoder().raw_decode(s)[0]
    for v in B['V']: bai['v-' + v['id']] = cau(lxml.html.fromstring(f"<div><h1>{v['t']}</h1>{v['h']}<p>{v['f'] or ''}</p></div>"))
elif J['kieu'] == 'ds':
    def lay(ten):
        i = H.index('const ' + ten + '=['); j = H.index('\n];', i) + 3; return re.findall(r'"((?:[^"\\]|\\.)*)"', H[i:j])
    g = lambda s: json.loads('"' + s.replace('\n', '\\n') + '"')
    tat = [g(x) for x in lay('TERMS')]; bai['*'] = [y for x in tat if '|' not in x for z in x.split('\n') for y in re.split(r'(?<=[.!?;])\s+', z) if len(ch(y)) >= 6]
    bai['*'] += [y for x in lay('CL') for y in re.split(r'(?<=[.!?;])\s+', g(x)) if len(ch(y)) >= 6]
else:
    R = lxml.html.fromstring(H)
    for a in R.iter('article'):
        i = a.get('id') or ''
        if J['kieu'] == 'bs': h = a.find('.//h1'); i = 'v-' + ((h.get('id') if h is not None else None) or re.sub('^a-', '', i) or 'gioi-thieu')
        bai[i] = cau(a)
ds = J['soTrang']; thu = sorted(set(ds.values())); tong = dat = 0; thieu = []; mat = []
for i, c in bai.items():
    if i == '*': kho = ch(so(' '.join(T)))
    elif i in ds:
        a = ds[i]; sau = [x for x in thu if x > a]; z = sau[0] if sau else N; kho = ch(so(' '.join(T[a - 1:z])))
    else: mat.append(i); continue
    for x in c:
        if J['kieu'] == 'nr' and re.search('công cụ|Bấm dấu để ra', x): continue   # link công cụ có thêm "(bản web)"
        tong += 1; y = ch(so(x))
        if y in kho: dat += 1
        else: thieu.append((i, x[:140]))
# ---- mục lục, link, dấu trang
saiml = []; ten = {b['id']: b['ten'] for c in J['chuong'] for b in c['bai']}
for i, t in ten.items():
    if ch(t.split(': ')[0])[:30] not in ch(T[ds[i] - 1]): saiml.append((i, ds[i]))
lk = saiso = chet = 0; kl = []; dd = D.resolve_names()
for i, p in enumerate(D):
    ws = p.get_text('words')
    rs = [l['from'] for l in p.get_links()]
    for a, b in zip(ws, ws[1:]):
        if i and re.match(r'^\W*[Tt]rang$', a[4]) and re.match(r'^\d', b[4]) and not any(r.y0 - 1 <= (b[1] + b[3]) / 2 <= r.y1 + 1 and r.x0 - 1 <= b[0] + 2 <= r.x1 for r in rs): kl.append((i + 1, ' '.join(x[4] for x in ws[max(0, ws.index(a) - 5):ws.index(a) + 4])))
    for l in p.get_links():
        if l['kind'] == pymupdf.LINK_URI: continue
        lk += 1; q = l.get('page', -1)
        if q is None or q < 0: q = dd.get(l.get('nameddest') or l.get('name'), {}).get('page', -1)
        if q < 0: chet += 1; continue
        r = l['from']; w = ' '.join(x[4] for x in ws if (x[1] + x[3]) / 2 > r.y0 and (x[1] + x[3]) / 2 < r.y1 and (x[0] + x[2]) / 2 > r.x0 - .5 and (x[0] + x[2]) / 2 < r.x1 + .5)
        m = re.match(r'^\W*[Tt]rang (\d+)\W*$', w) or (re.match(r'^\W*(\d+)\W*$', w) if str(l.get('nameddest') or l.get('name') or '').startswith('v-') else None) or (re.search(r'(\d+)$', w) if 0 < i < min(ds.values()) - 1 and '\n' not in w and len(w) > 6 else None)
        if m and int(m[1]) != q + 1: m = re.search(r'(\d+)\W*$', p.get_textbox(r + (0, 2, 0, -2)).strip())     # số mũ dính sau số trang
        if m and int(m[1]) != q + 1: saiso += 1; saiml.append((f'tr{i+1}', w[-30:], q + 1))
mb = round(os.path.getsize(pdf) / 1048576, 2)
K = dict(so=os.path.basename(pdf)[:-4], trang=N, mb=mb, khop=round(100 * dat / max(tong, 1), 2), cau=tong, thieu=thieu, mat=mat, nho={k: v[:6] for k, v in nho.items()}, lech=lech[:40], mocoi=mo, cam=cam, saiml=saiml, trangkhonglink=kl, lk=lk, chet=chet, dautrang=len(D.get_toc()))
K['tom'] = f"bài bỏ {len(mat)}; chữ<7pt {sum(map(len, nho.values()))}; ra lề {len(lech)}; mồ côi {len(mo)}; sai số trang {len(saiml)}; link chết {chet}/{lk}; chữ 'trang N' không link {len(kl)}; từ cấm {len(cam)}; dấu trang {K['dautrang']}"
json.dump(K, open(pdf[:-4] + '.kiem.json', 'w'), ensure_ascii=False, indent=1); print('  kiểm:', K['khop'], '% |', K['tom'])
