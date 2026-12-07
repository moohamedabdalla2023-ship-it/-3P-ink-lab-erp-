/* Pantone tools for formulas.html
   A) "Pantone Lookup" panel: type the Pantone number of an order -> closest formulas in the archive
      (same Pantone number first, then nearest Lab by CIEDE2000), with code, name, drum and recipe.
   B) suggestions + colour swatches on the "Pantone Number" field of the add-formula form
   C) live "Colour check" under the Lab fields (your Lab colour, nearest Pantone, closest archive formulas)
   D) deep link from pantone.html:  formulas.html?pantone=185%20C
   Needs: pantone-data.js (window.PANTONE_LIB rows [name, hex, L, a, b]) and config.js (dbGet). */
(function () {
    'use strict';
    var LIB = window.PANTONE_LIB;
    var formEl = document.getElementById('formula-form');
    if (!LIB || !formEl) return;
    var input = document.getElementById('pantoneNumber');
    var inL = document.getElementById('f-lab_l'), inA = document.getElementById('f-lab_a'), inB = document.getElementById('f-lab_b');

    /* ================= colour maths ================= */
    function lab2hex(L, a, b) {            // CIE Lab (D50) -> sRGB hex
        var fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200, e = 216 / 24389, k = 24389 / 27;
        var f = function (t) { return t * t * t > e ? t * t * t : (116 * t - 16) / k; };
        var X = 0.96422 * f(fx), Y = fy * fy * fy > e ? fy * fy * fy : L / k, Z = 0.82521 * f(fz);
        var x = 0.9555766 * X - 0.0230393 * Y + 0.0631636 * Z, y = -0.0282895 * X + 1.0099416 * Y + 0.0210077 * Z, z = 0.0122982 * X - 0.0204830 * Y + 1.3299098 * Z;
        var lin = [3.2404542 * x - 1.5371385 * y - 0.4985314 * z, -0.9692660 * x + 1.8760108 * y + 0.0415560 * z, 0.0556434 * x - 0.2040259 * y + 1.0572252 * z];
        return lin.map(function (c) {
            c = Math.max(0, Math.min(1, c)); c = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
            var h = Math.round(c * 255).toString(16); return h.length < 2 ? '0' + h : h;
        }).join('').toUpperCase();
    }
    function de00(l1, a1, b1, l2, a2, b2) { // CIEDE2000
        var rad = Math.PI / 180, deg = 180 / Math.PI;
        var C1 = Math.sqrt(a1 * a1 + b1 * b1), C2 = Math.sqrt(a2 * a2 + b2 * b2), Cm7 = Math.pow((C1 + C2) / 2, 7);
        var G = 0.5 * (1 - Math.sqrt(Cm7 / (Cm7 + 6103515625)));
        var a1p = (1 + G) * a1, a2p = (1 + G) * a2;
        var C1p = Math.sqrt(a1p * a1p + b1 * b1), C2p = Math.sqrt(a2p * a2p + b2 * b2);
        var h1p = C1p === 0 ? 0 : (Math.atan2(b1, a1p) * deg + 360) % 360, h2p = C2p === 0 ? 0 : (Math.atan2(b2, a2p) * deg + 360) % 360;
        var dLp = l2 - l1, dCp = C2p - C1p, dhp = 0, hpm;
        if (C1p * C2p !== 0) { dhp = h2p - h1p; if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360; }
        var dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(dhp * rad / 2);
        var Lpm = (l1 + l2) / 2, Cpm = (C1p + C2p) / 2;
        if (C1p * C2p === 0) hpm = h1p + h2p;
        else { hpm = h1p + h2p; if (Math.abs(h1p - h2p) > 180) hpm += hpm < 360 ? 360 : -360; hpm /= 2; }
        var T = 1 - 0.17 * Math.cos((hpm - 30) * rad) + 0.24 * Math.cos(2 * hpm * rad) + 0.32 * Math.cos((3 * hpm + 6) * rad) - 0.20 * Math.cos((4 * hpm - 63) * rad);
        var dTh = 30 * Math.exp(-Math.pow((hpm - 275) / 25, 2)), Cpm7 = Math.pow(Cpm, 7);
        var Rc = 2 * Math.sqrt(Cpm7 / (Cpm7 + 6103515625));
        var Sl = 1 + 0.015 * Math.pow(Lpm - 50, 2) / Math.sqrt(20 + Math.pow(Lpm - 50, 2)), Sc = 1 + 0.045 * Cpm, Sh = 1 + 0.015 * Cpm * T;
        var Rt = -Math.sin(2 * dTh * rad) * Rc;
        return Math.sqrt(Math.pow(dLp / Sl, 2) + Math.pow(dCp / Sc, 2) + Math.pow(dHp / Sh, 2) + Rt * (dCp / Sc) * (dHp / Sh));
    }
    window.__de00 = de00;

    /* ================= helpers ================= */
    var norm = function (s) { return String(s).toLowerCase().replace(/pantone|#[0-9a-f]{6}/g, '').replace(/\s+/g, ''); };
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var num = function (v) { return v === null || v === undefined || v === '' ? NaN : Number(v); };
    var fire = function (el) { el.dispatchEvent(new Event('input', { bubbles: true })); };
    var MAX_DE = 3;                          // largest CIEDE2000 difference that is still shown as a match
    var tone = function (d) { return d <= 2 ? 'green' : d <= 5 ? 'warn' : 'danger'; };
    var verdict = function (d) { return d <= 1 ? 'Same colour' : d <= 3 ? 'Very close' : d <= 6 ? 'Close' : 'Different'; };
    var index = LIB.map(function (c) { return norm(c[0]); });
    function exact(q) {                     // "485", "485 c", "PANTONE 485 C" all work (Coated library)
        q = norm(q); if (!q) return null;
        var i = index.indexOf(q); if (i < 0) i = index.indexOf(q + 'c');
        return i < 0 ? null : LIB[i];
    }
    function search(q) {
        q = norm(q); if (!q) return [];
        var starts = [], has = [];
        for (var i = 0; i < LIB.length; i++) {
            var p = index[i].indexOf(q);
            if (p === 0) starts.push(LIB[i]); else if (p > 0) has.push(LIB[i]);
            if (starts.length >= 8) break;
        }
        return starts.concat(has).slice(0, 8);
    }

    /* ---- archive access (table "formulas" via dbGet from config.js) ---- */
    var cache = { t: 0, rows: null };
    function loadArchive() {
        if (cache.rows && Date.now() - cache.t < 30000) return Promise.resolve(cache.rows);
        if (typeof dbGet !== 'function') return Promise.resolve(null);
        // every formula is matched; the ones with no quantity (sum of Returned KG over their batches = 0) only get a warning flag
        return Promise.all([
            Promise.resolve(dbGet('formulas', '?select=*')),
            Promise.resolve(dbGet('batches', '?select=formula_id,formula_code,returned_kg,status')).catch(function () { return null; })
        ]).then(function (res) {
            var rows = Array.isArray(res[0]) ? res[0] : [], b = res[1];
            if (Array.isArray(b)) {
                var byId = {}, byCode = {};
                b.forEach(function (x) {
                    if (x.status === 'cancelled') return;
                    var q = Number(x.returned_kg) || 0;
                    if (x.formula_id != null) byId[x.formula_id] = (byId[x.formula_id] || 0) + q;
                    var c = String(x.formula_code || '').trim(); if (c) byCode[c] = (byCode[c] || 0) + q;
                });
                rows.forEach(function (r) { r.__noqty = !((byId[r.id] || byCode[String(r.code || '').trim()] || 0) > 0.0001); });
            }
            cache = { t: Date.now(), rows: rows }; return cache.rows;
        }).catch(function () { return null; });
    }
    function labOf(r) {
        var keys = Object.keys(r);
        var f = function (re) { var k = keys.filter(function (n) { return re.test(n); })[0]; return k ? num(r[k]) : NaN; };
        var v = [f(/^lab_?l$/i), f(/^lab_?a$/i), f(/^lab_?b$/i)];
        if (v.some(isNaN) && r.lab && typeof r.lab === 'object') v = [num(r.lab.l != null ? r.lab.l : r.lab.L), num(r.lab.a), num(r.lab.b)];
        return v;
    }
    function pantoneOf(r) { var k = Object.keys(r).filter(function (n) { return /pantone/i.test(n); })[0]; return k ? (r[k] || '') : ''; }
    function drumOf(r) { var k = Object.keys(r).filter(function (n) { return /^drum/i.test(n); })[0]; return k ? num(r[k]) : NaN; }
    var COMP = [['cyan', 'Cyan'], ['magenta', 'Magenta'], ['yellow', 'Yellow'], ['black', 'Black'], ['white', 'White'], ['reflex_blue', 'Reflex Blue'],
    ['violet', 'Violet'], ['green', 'Green'], ['silver', 'Silver'], ['gold', 'Gold'], ['varnish', 'Varnish'], ['transparent_base', 'Transparent Base'],
    ['fluor_pink', 'Fluor Pink'], ['fluor_yellow', 'Orange'], ['rubine_red', 'Warm Red']];
    var nk = function (k) { return String(k).toLowerCase().replace(/[^a-z0-9]/g, ''); };
    var COMPMAP = {}; COMP.forEach(function (c) { COMPMAP[nk(c[0])] = c[1]; });
    var NOT_COMP = /^(id|drum|lab|created|updated|date|batch|returned|target|total|used|min|max|threshold|version|tech|user|price|cost|status|formula(id|code)?$|code$|name$|notes?$|pantone)/i;
    var pretty = function (k) { return String(k).replace(/_/g, ' ').replace(/\b\w/g, function (m) { return m.toUpperCase(); }); };
    function compsOf(r) {                    // recipe = the ink components saved with the formula
        var out = [], seen = {};
        var add = function (label, v) { v = num(v); if (v > 0 && !seen[label]) { seen[label] = 1; out.push([label, v]); } };
        // 1) known ink columns, tolerant to names like cyan / cyan_kg / Cyan_Qty
        Object.keys(r).forEach(function (k) {
            var n = nk(k).replace(/(kg|gram|grams|g|qty|amount|weight)$/, '').replace(/^(comp|ink|f)/, function (m, x) { return COMPMAP[nk(k).replace(/(kg|gram|grams|g|qty|amount|weight)$/, '')] ? m : ''; });
            if (COMPMAP[n]) add(COMPMAP[n], r[k]);
        });
        // 2) a JSON / object / array "components" column
        if (!out.length) {
            var cs = r.components || r.recipe || r.ingredients;
            if (typeof cs === 'string') { try { cs = JSON.parse(cs); } catch (e) { cs = null; } }
            if (Array.isArray(cs)) cs.forEach(function (x) { var n = x && (x.name || x.material || x.component || x.ink), v = x && (x.kg != null ? x.kg : x.amount != null ? x.amount : x.qty != null ? x.qty : x.value); if (n) add(COMPMAP[nk(n)] || n, v); });
            else if (cs && typeof cs === 'object') Object.keys(cs).forEach(function (k) { add(COMPMAP[nk(k)] || pretty(k), cs[k]); });
        }
        // 3) last resort: any other positive numeric column that is not an id / drum / Lab / date ...
        if (!out.length) Object.keys(r).forEach(function (k) { if (!NOT_COMP.test(k) && typeof r[k] !== 'object' && !isNaN(num(r[k])) && !/^\d{4}-/.test(String(r[k]))) add(pretty(k), r[k]); });
        return out;
    }
    var kg = function (v) { return (Math.round(v * 1000) / 1000).toString(); };

    /* ================= styles ================= */
    var css = document.createElement('style');
    css.textContent =
        '.pp-list{position:absolute;z-index:300;left:0;right:0;top:100%;margin-top:4px;background:var(--surface,#fff);border:1px solid var(--border2,#99a);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.15);max-height:260px;overflow-y:auto;display:none}' +
        '.pp-item{display:flex;align-items:center;gap:10px;padding:8px 12px;cursor:pointer;font-size:.9rem;color:var(--text,#111)}' +
        '.pp-item:hover,.pp-item.on{background:var(--accent-glow,#eef)}' +
        '.pp-sw{width:22px;height:22px;border-radius:5px;border:1px solid rgba(0,0,0,.2);flex-shrink:0;display:inline-block}' +
        '.pp-hex{margin-inline-start:auto;font-family:var(--mono,monospace);font-size:.75rem;color:var(--text-3,#666)}' +
        '.pp-prev{display:none;align-items:center;gap:10px;flex-wrap:wrap;margin-top:8px;padding:8px 10px;border:1px solid var(--border,#ccd);border-radius:8px;font-size:.82rem;color:var(--text-2,#333)}' +
        '.pp-prev .pp-sw{width:34px;height:34px}.pp-prev button{margin-inline-start:auto;font-size:.75rem;padding:6px 10px}' +
        '#pp-lab{display:none;margin-top:14px;border:1px solid var(--border,#ccd);border-radius:var(--r,12px);padding:14px;background:var(--bg2,#f6f8fb)}' +
        '.pp-h{font-size:.78rem;text-transform:uppercase;letter-spacing:.7px;color:var(--text-3,#666);margin:0 0 10px;font-weight:700}' +
        '.pp-row{display:flex;gap:10px;flex-wrap:wrap}' +
        '.pp-card{flex:1 1 170px;display:flex;align-items:center;gap:10px;padding:10px;border:1px solid var(--border,#ccd);border-radius:10px;background:var(--surface,#fff);font-size:.82rem;color:var(--text,#111)}' +
        '.pp-card .pp-sw{width:46px;height:46px;border-radius:8px}' +
        '.pp-card small{display:block;color:var(--text-3,#666);font-family:var(--mono,monospace);font-size:.72rem}' +
        '.pp-card button{margin-top:4px;font-size:.7rem;padding:3px 8px}' +
        '.pp-de{font-weight:800}' +
        '#pp-arch{margin-top:14px}#pp-arch table{min-width:0 !important;width:100%}#pp-arch td,#pp-arch th{padding:6px 8px !important;font-size:.8rem}' +
        /* lookup */
        '.pl-target{display:flex;align-items:center;gap:14px;padding:12px;border:1px solid var(--border2,#99a);border-radius:12px;background:var(--bg2,#f6f8fb)}' +
        '.pl-target .pp-sw{width:64px;height:64px;border-radius:10px}' +
        '.pl-banner{margin:12px 0;padding:12px 14px;border-radius:10px;font-size:.92rem;font-weight:600;border:1px solid}' +
        '.pl-banner.green{background:var(--green-dim);border-color:var(--green);color:var(--text)}' +
        '.pl-banner.warn{background:var(--warn-dim);border-color:var(--warn);color:var(--text)}' +
        '.pl-banner.danger{background:var(--danger-dim);border-color:var(--danger);color:var(--text)}' +
        '.pl-res{display:flex;gap:12px;padding:12px;margin-bottom:10px;border:1px solid var(--border,#ccd);border-radius:12px;background:var(--surface,#fff)}' +
        '.pl-res.best{border:2px solid var(--green)}' +
        '.pl-sws{display:flex;flex-direction:column;gap:4px;flex-shrink:0}.pl-sws .pp-sw{width:44px;height:30px}' +
        '.pl-main{flex:1;min-width:0}' +
        '.pl-code{font-family:var(--mono,monospace);font-weight:800;color:var(--accent);font-size:1rem}' +
        '.pl-tag{display:inline-block;font-size:.68rem;font-weight:700;padding:2px 8px;border-radius:99px;margin-inline-start:6px;vertical-align:1px;background:var(--green-dim);color:var(--green)}' +
        '.pl-meta{font-size:.8rem;color:var(--text-3,#666);margin-top:2px}' +
        '.pl-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}' +
        '.pl-chip{font-size:.76rem;padding:3px 9px;border-radius:99px;background:var(--surface2,#eef);border:1px solid var(--border,#ccd);color:var(--text,#111)}' +
        '.pl-chip b{font-family:var(--mono,monospace)}' +
        '@media(max-width:768px){#pp-lab input,#pp-lab select,#pp-lab button,#pp-lookup input,#pp-lookup button{width:auto !important}.pl-res{flex-direction:column}.pl-sws{flex-direction:row}}';
    document.head.appendChild(css);

    /* ================= suggestion dropdown (shared) ================= */
    function suggest(inp, onChoose) {
        var grp = inp.closest('.form-group') || inp.parentNode;
        grp.style.position = 'relative';
        var list = document.createElement('div'); list.className = 'pp-list'; grp.appendChild(list);
        inp.setAttribute('autocomplete', 'off');
        var matches = [], active = -1;
        function render() {
            list.innerHTML = matches.map(function (c, i) {
                return '<div class="pp-item' + (i === active ? ' on' : '') + '" data-i="' + i + '"><span class="pp-sw" style="background:#' + c[1] + '"></span>' + esc(c[0]) + '<span class="pp-hex">#' + c[1] + '</span></div>';
            }).join('');
            list.style.display = matches.length ? 'block' : 'none';
        }
        function pick(c) { matches = []; active = -1; render(); onChoose(c); }
        inp.addEventListener('input', function () { matches = search(inp.value); active = -1; render(); });
        inp.addEventListener('focus', function () { if (inp.value) { matches = search(inp.value); render(); } });
        inp.addEventListener('keydown', function (e) {
            if (!matches.length) return;
            if (e.key === 'ArrowDown') { active = Math.min(active + 1, matches.length - 1); render(); e.preventDefault(); }
            else if (e.key === 'ArrowUp') { active = Math.max(active - 1, 0); render(); e.preventDefault(); }
            else if (e.key === 'Enter' && active >= 0) { pick(matches[active]); e.preventDefault(); }
            else if (e.key === 'Escape') { matches = []; render(); }
        });
        list.addEventListener('mousedown', function (e) { var it = e.target.closest('.pp-item'); if (!it) return; e.preventDefault(); pick(matches[+it.dataset.i]); });
        document.addEventListener('click', function (e) { if (!grp.contains(e.target)) { matches = []; render(); } });
        return { group: grp, close: function () { matches = []; render(); } };
    }

    /* ================= A) Pantone Lookup panel ================= */
    var addPanel = formEl.closest('.panel') || formEl;
    var lookup = document.createElement('div');
    lookup.className = 'panel'; lookup.id = 'pp-lookup';
    lookup.innerHTML =
        '<div class="panel-header"><span class="panel-title">🎯 Pantone Lookup — closest formula in archive</span>' +
        '<a href="pantone.html" class="btn btn-ghost" style="font-size:0.65rem;padding:6px 14px;">PANTONE LIBRARY</a></div>' +
        '<div class="panel-body"><div class="form-group" style="max-width:360px"><label>Pantone number (from the order)</label>' +
        '<input id="pl-input" placeholder="e.g. 485 C" autocomplete="off"></div><div id="pl-out" style="margin-top:14px"></div></div>';
    addPanel.parentNode.insertBefore(lookup, addPanel);
    var plIn = lookup.querySelector('#pl-input'), plOut = lookup.querySelector('#pl-out'), lseq = 0, ltimer = null;

    plOut.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-new]'); if (!b) return;
        var c = exact(b.getAttribute('data-new')); if (c) newFormulaFrom(c);
    });
    function runLookup(c) {
        var my = ++lseq, hex = c[1];
        plOut.innerHTML =
            '<div class="pl-target"><span class="pp-sw" style="background:#' + hex + '"></span><div><strong style="font-size:1.05rem">PANTONE ' + esc(c[0]) + '</strong>' +
            '<div class="pl-meta" style="font-family:var(--mono,monospace)">#' + hex + ' · L ' + c[2] + ' · a ' + c[3] + ' · b ' + c[4] + '</div></div></div>' +
            '<div id="pl-res" class="pl-meta" style="margin-top:12px">Searching archive…</div>';
        loadArchive().then(function (rows) {
            if (my !== lseq) return;
            var box = plOut.querySelector('#pl-res');
            if (rows === null) { box.innerHTML = 'Could not read the formulas archive (database not reachable).'; return; }
            var pn = norm(c[0]);
            var scored = rows.map(function (r) {
                var lab = labOf(r), hasLab = !lab.some(isNaN), p = pantoneOf(r), np = norm(p);
                var same = !!np && (np === pn || np + 'c' === pn);
                return { r: r, same: same, p: p, hex: hasLab ? lab2hex(lab[0], lab[1], lab[2]) : '', d: hasLab ? de00(c[2], c[3], c[4], lab[0], lab[1], lab[2]) : NaN };
            }).filter(function (s) { return s.same || !isNaN(s.d); });
            var label = function (s) { return '<b>' + esc(s.r.code || s.r.formula_code) + '</b> — ' + esc(s.r.name || s.r.formula_name) + (s.r.__noqty ? ' ⚠️ QUANTITY 0' : ''); };
            // only formulas within MAX_DE are matches (a same-number formula with no Lab saved can't be measured, so it stays)
            var ok = scored.filter(function (s) { return isNaN(s.d) ? s.same : s.d <= MAX_DE; })
                .sort(function (x, y) {
                    if (x.same !== y.same) return x.same ? -1 : 1;
                    if (isNaN(x.d) !== isNaN(y.d)) return isNaN(x.d) ? 1 : -1;
                    return x.d - y.d;
                }).slice(0, 5);
            var measured = scored.filter(function (s) { return !isNaN(s.d); }).sort(function (x, y) { return x.d - y.d; });
            var sameFar = measured.filter(function (s) { return s.same && s.d > MAX_DE; })[0];
            var note = sameFar ? '<div class="pl-meta" style="margin:-4px 0 10px">⚠️ ' + label(sameFar) + ' is saved with this Pantone number, but its Lab is ΔE ' + sameFar.d.toFixed(1) + ' away (over ' + MAX_DE + ').</div>' : '';
            box.className = '';
            if (!ok.length) {
                var n0 = measured[0];
                box.innerHTML = '<div class="pl-banner danger">🔴 No formula in the archive within ΔE ' + MAX_DE + ' of this Pantone.' +
                    (n0 ? ' Nearest is ' + label(n0) + ' (ΔE ' + n0.d.toFixed(1) + ').' : ' No archived formula has Lab values yet.') + '</div>' + note + newBtn(c);
                return;
            }
            var b = ok[0], cls, msg;
            if (b.same || b.d <= 2) { cls = 'green'; msg = '✅ Use formula ' + label(b) + (b.same ? ' (saved with this Pantone number)' : ' (ΔE ' + b.d.toFixed(1) + ')'); }
            else { cls = 'warn'; msg = '🟡 Closest is ' + label(b) + ' (ΔE ' + b.d.toFixed(1) + '). Within tolerance — check with a drawdown.'; }
            box.innerHTML = '<div class="pl-banner ' + cls + '">' + msg + '</div>' + note + ok.map(function (s, i) { return card(s, i === 0, c); }).join('') + (cls === 'warn' ? newBtn(c) : '');
        });
    }
    function newBtn(c) { return '<button type="button" class="btn btn-primary" data-new="' + esc(c[0]) + '">+ New formula for PANTONE ' + esc(c[0]) + '</button>'; }
    function card(s, best, c) {
        var r = s.r, comps = compsOf(r), drum = drumOf(r), de = s.d;
        return '<div class="pl-res' + (best ? ' best' : '') + '"><div class="pl-sws"><span class="pp-sw" title="Pantone" style="background:#' + c[1] + '"></span>' +
            (s.hex ? '<span class="pp-sw" title="Formula (from its Lab)" style="background:#' + s.hex + '"></span>' : '') + '</div><div class="pl-main">' +
            '<div><span class="pl-code">' + esc(r.code || r.formula_code) + '</span>' + (best ? '<span class="pl-tag">CLOSEST</span>' : '') + (s.same ? '<span class="pl-tag">SAME PANTONE NO.</span>' : '') + (r.__noqty ? '<span class="pl-tag" style="background:#fff4e0;color:#b45309;border-color:#f5c26b">⚠️ QUANTITY 0</span>' : '') + '</div>' +
            '<div style="font-weight:600">' + esc(r.name || r.formula_name) + '</div>' +
            '<div class="pl-meta">' + (s.p ? 'Pantone ' + esc(s.p) + ' · ' : '') + (isNaN(drum) ? '' : 'Drum ' + kg(drum) + ' KG · ') +
            (isNaN(de) ? 'no Lab saved' : '<span class="pp-de" style="color:var(--' + tone(de) + ')">ΔE ' + de.toFixed(1) + '</span> · ' + verdict(de)) + '</div>' +
            (comps.length ? '<div class="pl-chips">' + comps.map(function (x) { return '<span class="pl-chip">' + esc(x[0]) + ' <b>' + kg(x[1]) + '</b></span>'; }).join('') + '</div>' +
                '<div class="pl-meta" style="margin-top:4px">Recipe' + (isNaN(drum) ? '' : ' — per ' + kg(drum) + ' KG drum') + '</div>' : '<div class="pl-meta">No components saved.</div>') +
            (r.notes ? '<div class="pl-meta">📝 ' + esc(r.notes) + '</div>' : '') + '</div></div>';
    }
    var plSuggest = suggest(plIn, function (c) { plIn.value = c[0]; runLookup(c); });
    plIn.addEventListener('input', function () {
        clearTimeout(ltimer);
        ltimer = setTimeout(function () {
            var c = exact(plIn.value);
            if (c) { plSuggest.close(); runLookup(c); }
            else { lseq++; plOut.innerHTML = plIn.value.trim() ? '<div class="pl-meta">Pick a Pantone number from the list…</div>' : ''; }
        }, 250);
    });

    /* ================= B) Pantone Number field in the add form ================= */
    var current = null, prev = null;
    function applyLab(c) { [[inL, 2], [inA, 3], [inB, 4]].forEach(function (p) { if (p[0]) { p[0].value = c[p[1]]; fire(p[0]); } }); }
    function newFormulaFrom(c) {
        if (getComputedStyle(formEl).display === 'none') { if (typeof window.toggleForm === 'function') window.toggleForm(); else formEl.style.display = 'block'; }
        if (input) { input.value = c[0]; showPreview(c); fire(input); }
        applyLab(c);
        setTimeout(function () { (input || formEl).scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 150);
    }
    function showPreview(c) {
        current = c;
        if (!prev) return;
        if (!c) { prev.style.display = 'none'; return; }
        prev.innerHTML = '<span class="pp-sw" style="background:#' + c[1] + '"></span><span><strong>PANTONE ' + esc(c[0]) + '</strong> · #' + c[1] + '<br>L ' + c[2] + ' · a ' + c[3] + ' · b ' + c[4] + '</span>' +
            '<button type="button" class="btn btn-ghost">Use Lab values</button>';
        prev.style.display = 'flex';
    }
    var choose = function () { };
    if (input) {
        var sg = suggest(input, function (c) { input.value = c[0]; showPreview(c); fire(input); });
        choose = function (c) { input.value = c[0]; sg.close(); showPreview(c); fire(input); };
        prev = document.createElement('div'); prev.className = 'pp-prev'; sg.group.appendChild(prev);
        input.addEventListener('input', function () { showPreview(exact(input.value)); });
        prev.addEventListener('click', function (e) {
            if (!e.target.closest('button') || !current) return;
            applyLab(current);
            if (typeof window.toast === 'function') window.toast('Lab values filled from PANTONE ' + current[0]);
        });
        var lbl = sg.group.querySelector('label');
        if (lbl) {
            var br = document.createElement('a'); br.href = 'pantone.html'; br.target = '_blank'; br.rel = 'noopener'; br.textContent = 'Browse Pantone ›';
            br.style.cssText = 'font-size:.74rem;font-weight:600;margin-inline-start:8px;color:var(--accent);text-decoration:none'; lbl.appendChild(br);
        }
    }

    /* ================= C) live colour check under the Lab fields ================= */
    if (inL && inA && inB) {
        var labGrid = inL.closest('.form-grid') || inL.parentNode;
        var panel = document.createElement('div'); panel.id = 'pp-lab';
        panel.innerHTML = '<div class="pp-h">Colour check</div><div class="pp-row" id="pp-near"></div><div id="pp-arch"></div>';
        labGrid.parentNode.insertBefore(panel, labGrid.nextSibling);
        var nearBox = panel.querySelector('#pp-near'), archBox = panel.querySelector('#pp-arch'), timer = null, seq = 0;
        var nearestPantone = function (L, a, b, n) {
            var best = [];
            for (var i = 0; i < LIB.length; i++) {
                var c = LIB[i]; if (Math.abs(c[2] - L) > 25) continue;
                var d = de00(L, a, b, c[2], c[3], c[4]);
                if (best.length < n || d < best[best.length - 1].d) { best.push({ c: c, d: d }); best.sort(function (x, y) { return x.d - y.d; }); if (best.length > n) best.pop(); }
            }
            return best;
        };
        var update = function () {
            var L = num(inL.value), a = num(inA.value), b = num(inB.value), my = ++seq;
            if (inL.value === '' || inA.value === '' || inB.value === '' || isNaN(L) || isNaN(a) || isNaN(b)) { panel.style.display = 'none'; return; }
            var hex = lab2hex(L, a, b), near = nearestPantone(L, a, b, 3);
            var close = near.filter(function (n) { return n.d <= MAX_DE; });
            nearBox.innerHTML = '<div class="pp-card"><span class="pp-sw" style="background:#' + hex + '"></span><div><strong>Your Lab</strong><small>L ' + L + ' · a ' + a + ' · b ' + b + '</small><small>#' + hex + '</small></div></div>' +
                (close.length ? '' : '<div class="pp-card" style="flex:2 1 260px"><div><strong>No Pantone within ΔE ' + MAX_DE + '</strong><small>Nearest: PANTONE ' + esc(near[0].c[0]) + ' (ΔE ' + near[0].d.toFixed(1) + ')</small></div></div>') +
                close.map(function (n, i) {
                    return '<div class="pp-card"><span class="pp-sw" style="background:#' + n.c[1] + '"></span><div><strong>' + (i === 0 ? 'Nearest · ' : '') + 'PANTONE ' + esc(n.c[0]) + '</strong>' +
                        '<small><span class="pp-de" style="color:var(--' + tone(n.d) + ')">ΔE ' + n.d.toFixed(1) + '</span> · ' + verdict(n.d) + '</small><button type="button" class="btn btn-ghost" data-pp="' + esc(n.c[0]) + '">Use this Pantone</button></div></div>';
                }).join('');
            panel.style.display = 'block';
            loadArchive().then(function (rows) {
                if (my !== seq || !rows) return;
                var scored = rows.map(function (r) {
                    var lab = labOf(r); if (lab.some(isNaN)) return null;
                    return { r: r, hex: lab2hex(lab[0], lab[1], lab[2]), d: de00(L, a, b, lab[0], lab[1], lab[2]), p: pantoneOf(r) };
                }).filter(function (x) { return x && x.d <= MAX_DE; }).sort(function (x, y) { return x.d - y.d; }).slice(0, 5);
                if (!scored.length) { archBox.innerHTML = '<div class="pl-meta">No archived formula within ΔE ' + MAX_DE + ' of these Lab values.</div>'; return; }
                archBox.innerHTML = '<div class="pp-h">Closest formulas in archive (ΔE ≤ ' + MAX_DE + ')</div><div class="table-wrap"><table><thead><tr><th></th><th>Code</th><th>Name</th><th>Pantone</th><th>ΔE00</th></tr></thead><tbody>' +
                    scored.map(function (s) {
                        return '<tr><td><span class="pp-sw" style="background:#' + s.hex + '"></span></td><td class="td-code">' + esc(s.r.code || s.r.formula_code) + '</td><td>' + esc(s.r.name || s.r.formula_name) + '</td><td>' + esc(s.p) + '</td>' +
                            '<td class="pp-de" style="color:var(--' + tone(s.d) + ')">' + s.d.toFixed(1) + ' <span style="font-weight:500;color:var(--text-3)">' + verdict(s.d) + '</span></td></tr>';
                    }).join('') + '</tbody></table></div>';
            });
        };
        [inL, inA, inB].forEach(function (el) { el.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(update, 250); }); });
        nearBox.addEventListener('click', function (e) { var btn = e.target.closest('button[data-pp]'); if (!btn) return; var c = exact(btn.getAttribute('data-pp')); if (c) choose(c); });
        if (inL.value && inA.value && inB.value) update();
    }

    /* ================= D) deep link: formulas.html?pantone=185%20C ================= */
    try {
        var c0 = exact(new URLSearchParams(location.search).get('pantone') || '');
        if (c0) {
            plIn.value = c0[0]; runLookup(c0);
            setTimeout(function () { lookup.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 150);
        }
    } catch (e) { }
})();