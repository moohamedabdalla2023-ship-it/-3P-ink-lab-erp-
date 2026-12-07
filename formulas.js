console.log("FORMULAS JS LOADED");
// INK LAB ERP - formulas.js
// Professional Color Match Engine

const COLORS = [
    "cyan","magenta","yellow","black","white",
    "reflex_blue","violet","green","silver","gold",
    "varnish","transparent_base","fluor_pink","fluor_yellow","rubine_red"
];

const COLOR_LABELS = {
    cyan:"Cyan", magenta:"Magenta", yellow:"Yellow",
    black:"Black", white:"White", reflex_blue:"Reflex Blue",
    violet:"Violet", green:"Green", silver:"Silver", gold:"Gold",
    varnish:"Varnish", transparent_base:"Transparent Base",
    fluor_pink:"Fluor Pink", fluor_yellow:"Orange", rubine_red:"Warm Red"
};

// 16 spectral bands: 400, 420, ... 700 nm (20 nm steps).
// Absorption (K) curves are built from physically-shaped edges/peaks so each ink
// absorbs where the real pigment does (cyan = red light, magenta = green, yellow = blue ...).
const BAND_NM = Array.from({ length: 16 }, (_, i) => 400 + i * 20);
const _sig = x => 1 / (1 + Math.exp(-x));
const _gau = (l, c, w) => Math.exp(-Math.pow((l - c) / w, 2));
const _mk = (kf, sf) => ({ K: BAND_NM.map(l => +kf(l).toFixed(3)), S: BAND_NM.map(l => +(sf ? sf(l) : 1.0).toFixed(3)) });
const _flat = (k, s) => ({ K: new Array(16).fill(k), S: new Array(16).fill(s) });

// ┌───────────────────────────────────────────────────────────────┐
// │ TINT STRENGTH — how strongly each ink changes the final colour │
// │ (higher = a small amount shifts the colour more).              │
// │ Edit these numbers to calibrate to your real inks.             │
// └───────────────────────────────────────────────────────────────┘
const TINT_STRENGTH = {
    black: 6.0,
    reflex_blue: 2.3, rubine_red: 2.3, violet: 2.1, fluor_pink: 2.0,
    magenta: 1.9, cyan: 1.8, green: 1.7,
    yellow: 1.5, fluor_yellow: 1.5, gold: 1.1
};

// A match is only shown when its colour difference is at or below this value.
const MAX_MATCH_DELTA_E = 3;

const INK_KS = {
    cyan:         _mk(l => 0.03 + TINT_STRENGTH.cyan * _sig((l - 585) / 18)),
    magenta:      _mk(l => 0.04 + TINT_STRENGTH.magenta * _gau(l, 545, 38) + 0.1 * _sig((l - 660) / 20)),
    yellow:       _mk(l => 0.02 + TINT_STRENGTH.yellow * _sig((490 - l) / 16)),
    black:        _flat(TINT_STRENGTH.black, 0.05),
    white:        _flat(0.01, 1.5),
    reflex_blue:  _mk(l => 0.04 + TINT_STRENGTH.reflex_blue * _gau(l, 610, 70) + 0.15 * _gau(l, 520, 30)),
    violet:       _mk(l => 0.04 + TINT_STRENGTH.violet * _gau(l, 570, 48)),
    green:        _mk(l => 0.04 + TINT_STRENGTH.green * _sig((470 - l) / 14) + TINT_STRENGTH.green * _sig((l - 595) / 16)),
    silver:       _flat(0.05, 0.8),
    gold:         _mk(l => 0.05 + TINT_STRENGTH.gold * _sig((520 - l) / 25), () => 0.9),
    varnish:      _flat(0.01, 0.05),
    transparent_base: _flat(0.01, 0.08),
    fluor_pink:   _mk(l => 0.03 + TINT_STRENGTH.fluor_pink * _gau(l, 540, 42) + 0.08 * _sig((l - 660) / 20)),
    fluor_yellow: _mk(l => 0.02 + TINT_STRENGTH.fluor_yellow * _sig((545 - l) / 16)),   // "Orange"
    rubine_red:   _mk(l => 0.03 + TINT_STRENGTH.rubine_red * _sig((595 - l) / 16))    // "Warm Red"
};

// CIE 1931 2° observer & D65, sampled at 400…700 nm / 20 nm to match the 16 bands above.
const CMF_X = [0.0143,0.1344,0.3483,0.2908,0.0956,0.0049,0.0633,0.2904,0.5945,0.9163,1.0622,0.8544,0.4479,0.1649,0.0468,0.0114];
const CMF_Y = [0.0004,0.0040,0.0230,0.0600,0.1390,0.3230,0.7100,0.9540,0.9950,0.8700,0.6310,0.3810,0.1750,0.0610,0.0170,0.0041];
const CMF_Z = [0.0679,0.6456,1.7471,1.6692,0.8130,0.2720,0.0782,0.0203,0.0039,0.0017,0.0008,0.0002,0,0,0,0];
const D65 = [82.75,93.43,104.87,117.81,115.92,109.35,104.79,104.41,100.00,95.79,90.01,87.70,83.70,80.21,78.28,71.61];
const SUBSTRATE_R = [0.88,0.89,0.90,0.90,0.91,0.91,0.92,0.92,0.92,0.92,0.92,0.91,0.91,0.91,0.91,0.91];

const COLOR_WEIGHT = {
    cyan:1.8, magenta:1.9, yellow:1.2, black:3.5, white:0.6,
    reflex_blue:2.2, violet:2.1, green:1.7, silver:0.4, gold:0.4,
    varnish:0.1, transparent_base:0.1, fluor_pink:2.0, fluor_yellow:1.4, rubine_red:2.3
};
const INK_STRENGTH = COLOR_WEIGHT;

// Delta E acceptance threshold used by the Delta E match engine.
// Any candidate whose Delta E is greater than this value is excluded.
const MAX_ACCEPTABLE_DELTA_E = 3;

let allFormulas = [];

// ── QUANTITY IN ARCHIVE ───────────────────────────────────────
// Quantity of a formula = sum of Returned KG over its batches (ink physically left).
// A formula with no quantity is NOT hidden or excluded; it only triggers a warning next to the match.
let qtyById = {}, qtyByCode = {}, qtyReady = false, showNoQty = false;
function buildQty(batches) {
    qtyById = {}; qtyByCode = {}; qtyReady = Array.isArray(batches);
    if (!qtyReady) return;
    const add = (map, k, b) => {
        const q = map[k] || (map[k] = { count: 0, returned: 0, pending: 0 });
        q.count++; q.returned += Number(b.returned_kg || 0); if (b.status === "pending") q.pending++;
    };
    batches.forEach(b => {
        if (b.status === "cancelled") return;
        if (b.formula_id != null) add(qtyById, b.formula_id, b);
        const c = String(b.formula_code || "").trim(); if (c) add(qtyByCode, c, b);
    });
}
const qtyOf = f => qtyById[f.id] || qtyByCode[String(f.code || "").trim()] || null;
const hasQty = f => !qtyReady || ((qtyOf(f) || {}).returned || 0) > 0.0001;
// archive table: hide only formulas that were produced, have nothing left and no pending batch waiting
// NOTE: nothing is hidden or excluded any more. A formula with quantity 0 still matches; it only raises an alarm.
const archiveVisible = () => true;
const matchPool = () => allFormulas;

function ensureNoQtyToggle() { document.getElementById("noqty-toggle")?.remove(); }
let formOpen = false;
let matchTimer = null;
let matchMode = "ratio";

if (typeof startClock === "function") startClock();

function htmlEscape(value) {
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}

function jsString(value) {
    return JSON.stringify(String(value ?? ""));
}

function supabaseValue(value) {
    return encodeURIComponent(String(value ?? ""));
}

function numberOr(value, fallback = 0) {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : fallback;
}

function kmMix(f) {
    const drum = f.drum_kg || 20;
    const R = new Array(16).fill(0);

    for (let band = 0; band < 16; band++) {
        let Km = 0, Sm = 0, totalConc = 0;

        COLORS.forEach(c => {
            const kg = f[c] || 0;
            if (kg <= 0) return;
            const conc = kg / drum;
            const ks = INK_KS[c];
            if (!ks) return;
            Km += conc * ks.K[band];
            Sm += conc * ks.S[band];
            totalConc += conc;
        });

        const subConc = Math.max(0, 1 - totalConc);
        Km += subConc * 0.01;
        Sm += subConc * 1.5;

        if (Sm > 0) {
            const ratio = Km / Sm;
            R[band] = 1 + ratio - Math.sqrt(ratio * ratio + 2 * ratio);
            R[band] = Math.max(0.001, Math.min(0.999, R[band]));
        } else {
            R[band] = SUBSTRATE_R[band];
        }
    }

    return R;
}

function reflectanceToLab(R) {
    let X = 0, Y = 0, Z = 0;
    let Xn = 0, Yn = 0, Zn = 0;

    for (let i = 0; i < 16; i++) {
        X += R[i] * D65[i] * CMF_X[i];
        Y += R[i] * D65[i] * CMF_Y[i];
        Z += R[i] * D65[i] * CMF_Z[i];
        Xn += SUBSTRATE_R[i] * D65[i] * CMF_X[i];
        Yn += SUBSTRATE_R[i] * D65[i] * CMF_Y[i];
        Zn += SUBSTRATE_R[i] * D65[i] * CMF_Z[i];
    }

    const xr = X / Xn, yr = Y / Yn, zr = Z / Zn;
    const f3 = v => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116;
    const fx = f3(xr), fy = f3(yr), fz = f3(zr);

    return {
        L: Math.max(0, 116 * fy - 16),
        a: Math.max(-128, 500 * (fx - fy)),
        b: Math.max(-128, 200 * (fy - fz))
    };
}

function simulateMixedLab(f) {
    try {
        return reflectanceToLab(kmMix(f));
    } catch (e) {
        return { L: 50, a: 0, b: 0 };
    }
}

function toggleForm() {
    formOpen = !formOpen;
    document.getElementById("formula-form").style.display = formOpen ? "block" : "none";
    document.getElementById("toggle-btn").textContent = formOpen ? "x Close" : "+ Add Formula";
    if (!formOpen) resetForm();
}

function resetForm() {
    ["f-code","f-name","f-notes"].forEach(id => document.getElementById(id).value = "");
    document.getElementById("f-drum").value = "20";
    document.getElementById("f-lab_l").value = "";
    document.getElementById("f-lab_a").value = "";
    document.getElementById("f-lab_b").value = "";
    COLORS.forEach(c => document.getElementById("f-" + c).value = "0");
    document.getElementById("match-box").style.display = "none";
}

function readForm() {
    const f = {
        code: document.getElementById("f-code").value.trim().toUpperCase(),
        name: document.getElementById("f-name").value.trim(),
        drum_kg: parseFloat(document.getElementById("f-drum").value) || 20,
        pantone: document.getElementById("pantoneNumber")?.value.trim().toUpperCase() || "",
        notes: document.getElementById("f-notes").value.trim(),
        lab_l: (v => Number.isFinite(v) ? v : null)(parseFloat(document.getElementById("f-lab_l").value)),
        lab_a: (v => Number.isFinite(v) ? v : null)(parseFloat(document.getElementById("f-lab_a").value)),
        lab_b: (v => Number.isFinite(v) ? v : null)(parseFloat(document.getElementById("f-lab_b").value))
    };
    COLORS.forEach(c => f[c] = parseFloat(document.getElementById("f-" + c).value) || 0);
    return f;
}
function checkPantoneMatch() {
    const pantone = document.getElementById("pantoneNumber").value.trim().toUpperCase();
    const box = document.getElementById("pantone-match-box");

    if (!pantone) { box.style.display = "none"; return; }

    const found = allFormulas.find(f => (f.pantone || "").toUpperCase() === pantone);

    if (!found) { box.style.display = "none"; return; }

    box.style.display = "block";
    box.innerHTML = `
        <div style="margin-top:10px;padding:12px;border-radius:10px;border:2px solid #22c55e;background:#0f172a">
            <b>🎯 Pantone Match Found</b><br><br>
            Code: ${found.code}<br>
            Name: ${found.name}<br><br>
            <button class="btn btn-primary" onclick="viewFormula(${found.id})">Open Formula</button>
        </div>
    `;
}



function getWeightedProfile(f) {
    const drum = f.drum_kg || 20;
    const profile = {};
    let totalWeight = 0;

    COLORS.forEach(c => {
        const kg = f[c] || 0;
        const pct = kg / drum;
        const w = COLOR_WEIGHT[c] || 1;
        profile[c] = pct * w;
        totalWeight += profile[c];
    });

    if (totalWeight > 0) {
        COLORS.forEach(c => profile[c] /= totalWeight);
    }

    return profile;
}

function cosineSimilarity(A, B) {
    let dot = 0, magA = 0, magB = 0;
    COLORS.forEach(c => {
        dot += A[c] * B[c];
        magA += A[c] * A[c];
        magB += B[c] * B[c];
    });
    if (magA === 0 || magB === 0) return 0;
    return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

function magnitudePenalty(f1, f2) {
    const d1 = f1.drum_kg || 20;
    const d2 = f2.drum_kg || 20;
    let penalty = 0;
    let totalWeight = 0;

    COLORS.forEach(c => {
        const r1 = (f1[c] || 0) / d1;
        const r2 = (f2[c] || 0) / d2;
        const w = COLOR_WEIGHT[c] || 1;
        const maxR = Math.max(r1, r2);
        if (maxR > 0.001) {
            penalty += Math.abs(r1 - r2) / maxR * w;
            totalWeight += w;
        } else if (r1 > 0 || r2 > 0) {
            penalty += w;
            totalWeight += w;
        }
    });

    return totalWeight > 0 ? Math.min(1, penalty / totalWeight) : 0;
}

function structureMatch(f1, f2) {
    const a1 = new Set(COLORS.filter(c => (f1[c] || 0) > 0));
    const a2 = new Set(COLORS.filter(c => (f2[c] || 0) > 0));
    if (a1.size === 0 && a2.size === 0) return 1;
    const union = new Set([...a1, ...a2]);
    const intersection = [...a1].filter(c => a2.has(c));
    return intersection.length / union.size;
}

function deltaE2000(L1, a1, b1, L2, a2, b2) {
    const kL = 1, kC = 1, kH = 1;
    const C1 = Math.sqrt(a1*a1 + b1*b1);
    const C2 = Math.sqrt(a2*a2 + b2*b2);
    const Cb = (C1 + C2) / 2;
    const Cb7 = Math.pow(Cb, 7);
    const G = 0.5 * (1 - Math.sqrt(Cb7 / (Cb7 + 6103515625)));
    const a1p = a1 * (1 + G), a2p = a2 * (1 + G);
    const C1p = Math.sqrt(a1p*a1p + b1*b1);
    const C2p = Math.sqrt(a2p*a2p + b2*b2);
    let h1p = Math.atan2(b1, a1p) * 180 / Math.PI; if (h1p < 0) h1p += 360;
    let h2p = Math.atan2(b2, a2p) * 180 / Math.PI; if (h2p < 0) h2p += 360;
    const dLp = L2 - L1;
    const dCp = C2p - C1p;
    let dhp = 0;
    if (C1p * C2p !== 0) {
        if (Math.abs(h2p - h1p) <= 180) dhp = h2p - h1p;
        else if (h2p - h1p > 180) dhp = h2p - h1p - 360;
        else dhp = h2p - h1p + 360;
    }
    const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(dhp * Math.PI / 360);
    const Lbp = (L1 + L2) / 2;
    const Cbp = (C1p + C2p) / 2;
    let Hbp;
    if (C1p * C2p === 0) Hbp = h1p + h2p;
    else if (Math.abs(h1p - h2p) <= 180) Hbp = (h1p + h2p) / 2;
    else if (h1p + h2p < 360) Hbp = (h1p + h2p + 360) / 2;
    else Hbp = (h1p + h2p - 360) / 2;
    const T = 1 - 0.17 * Math.cos((Hbp - 30) * Math.PI / 180)
        + 0.24 * Math.cos(2 * Hbp * Math.PI / 180)
        + 0.32 * Math.cos((3 * Hbp + 6) * Math.PI / 180)
        - 0.20 * Math.cos((4 * Hbp - 63) * Math.PI / 180);
    const SL = 1 + 0.015 * Math.pow(Lbp - 50, 2) / Math.sqrt(20 + Math.pow(Lbp - 50, 2));
    const SC = 1 + 0.045 * Cbp;
    const SH = 1 + 0.015 * Cbp * T;
    const Cbp7 = Math.pow(Cbp, 7);
    const RC = 2 * Math.sqrt(Cbp7 / (Cbp7 + 6103515625));
    const dTh = 30 * Math.exp(-Math.pow((Hbp - 275) / 25, 2));
    const RT = -Math.sin(2 * dTh * Math.PI / 180) * RC;
    return Math.sqrt(
        Math.pow(dLp / (kL * SL), 2) +
        Math.pow(dCp / (kC * SC), 2) +
        Math.pow(dHp / (kH * SH), 2) +
        RT * (dCp / (kC * SC)) * (dHp / (kH * SH))
    );
}

// ──────────────────────────────────────────────────────────────
// REALISTIC MATCH SCORING
//  • The score is driven by the perceptual colour distance (ΔE2000).
//    Measured Lab is used when BOTH formulas have it, otherwise the
//    K-M simulation is used for both.
//  • Sharing the same ingredients no longer raises the score by itself.
//  • Each differing ingredient is tested on its own ("what if only this
//    one changed?") so a small amount of a strong tinter that shifts
//    the colour is detected and shown.
// ──────────────────────────────────────────────────────────────
function toConc(f) {
    const d = f.drum_kg || 20;
    const o = { drum_kg: 1 };
    COLORS.forEach(c => o[c] = (f[c] || 0) / d);
    return o;
}

function hasLabValues(f) {
    return Number.isFinite(f.lab_l) && Number.isFinite(f.lab_a) && Number.isFinite(f.lab_b);
}

function colorDistance(newF, ex) {
    if (hasLabValues(newF) && hasLabValues(ex)) {
        return { de: deltaE2000(newF.lab_l, newF.lab_a, newF.lab_b, ex.lab_l, ex.lab_a, ex.lab_b), measured: true };
    }
    const a = simulateMixedLab(newF), b = simulateMixedLab(ex);
    return { de: deltaE2000(a.L, a.a, a.b, b.L, b.a, b.b), measured: false };
}

// colour shift caused by each ingredient difference on its own
function componentImpacts(newF, ex) {
    const n = toConc(newF), e = toConc(ex);
    const base = simulateMixedLab(e);
    const out = [];
    COLORS.forEach(c => {
        if (Math.abs(n[c] - e[c]) < 0.0005) return;
        const t = Object.assign({}, e, { [c]: n[c] });
        const l = simulateMixedLab(t);
        out.push({ color: c, de: deltaE2000(base.L, base.a, base.b, l.L, l.a, l.b) });
    });
    return out.sort((x, y) => y.de - x.de);
}

function deToScore(de) {
    const pts = [[0, 100], [0.5, 100], [1, 95], [2, 85], [3, 72], [4, 60], [6, 38], [8, 20], [12, 5], [15, 0]];
    if (de >= 15) return 0;
    for (let i = 1; i < pts.length; i++) {
        if (de <= pts[i][0]) {
            const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
            return y0 + (y1 - y0) * (de - x0) / (x1 - x0);
        }
    }
    return 0;
}

// strength-weighted overlap of the two recipes (minor modifier only)
function weightedOverlap(newF, ex) {
    const n = toConc(newF), e = toConc(ex);
    let mn = 0, mx = 0;
    COLORS.forEach(c => {
        const w = COLOR_WEIGHT[c] || 1;
        mn += Math.min(n[c], e[c]) * w;
        mx += Math.max(n[c], e[c]) * w;
    });
    return mx > 0 ? mn / mx : 0;
}

function calcRatioDetail(newF, ex) {
    const { de, measured } = colorDistance(newF, ex);
    const colorScore = deToScore(de);
    const overlap = weightedOverlap(newF, ex) * 100;

    // overlap can only nudge the score, never rescue a distant colour
    let score = Math.min(colorScore * 0.85 + overlap * 0.15, colorScore + 5);

    // different colour family and clearly different colour -> not a real match
    if (de > 4 && getCluster(newF).name !== getCluster(ex).name) score = Math.min(score, 35);

    return {
        score: Math.max(0, Math.min(100, Math.round(score))),
        de, measured,
        impacts: componentImpacts(newF, ex)
    };
}

function calcRatioScore(newF, existing) {
    return calcRatioDetail(newF, existing).score;
}

function getSimulatedLabString(f) {
    const lab = simulateMixedLab(f);
    return `L* ${lab.L.toFixed(1)}  a* ${lab.a.toFixed(1)}  b* ${lab.b.toFixed(1)}`;
}

function getCorrections(newF, targetF) {
    const d1 = newF.drum_kg || 20;
    const d2 = targetF.drum_kg || 20;
    const corrections = [];

    COLORS.forEach(c => {
        const r1 = (newF[c] || 0) / d1;
        const r2 = (targetF[c] || 0) / d2;
        const diff = r2 - r1;
        if (Math.abs(diff) > 0.001) corrections.push({ color: c, diff: diff * d1, r1, r2 });
    });

    return corrections.sort((a,b) => Math.abs(b.diff) - Math.abs(a.diff));
}

function getCluster(f) {
    const drum = f.drum_kg || 20;
    const ratios = {};
    COLORS.forEach(c => ratios[c] = (f[c] || 0) / drum);

    const chromatic = ["cyan","magenta","yellow","reflex_blue","violet","green","fluor_pink","fluor_yellow","rubine_red"];
    let dominant = null, maxVal = 0;
    chromatic.forEach(c => {
        if (ratios[c] > maxVal) { maxVal = ratios[c]; dominant = c; }
    });

    const hasBlack = ratios.black > 0.15;
    const hasWhite = ratios.white > 0.15;
    const isNeutral = !dominant || maxVal < 0.05;

    if (isNeutral && hasBlack) return { name: "Black Family", icon: "Black", color: "#666" };
    if (isNeutral && hasWhite) return { name: "White / Pastel", icon: "White", color: "#aaa" };
    if (ratios.silver > 0.2) return { name: "Metallic Silver", icon: "Silver", color: "#94a3b8" };
    if (ratios.gold > 0.2) return { name: "Metallic Gold", icon: "Gold", color: "#f59e0b" };

    const clusterMap = {
        cyan: { name: "Cyan Family", icon: "Cyan", color: "#06b6d4" },
        magenta: { name: "Magenta Family", icon: "Magenta", color: "#ec4899" },
        yellow: { name: "Yellow Family", icon: "Yellow", color: "#eab308" },
        reflex_blue: { name: "Blue Family", icon: "Blue", color: "#3b82f6" },
        violet: { name: "Violet Family", icon: "Violet", color: "#8b5cf6" },
        green: { name: "Green Family", icon: "Green", color: "#22c55e" },
        fluor_pink: { name: "Fluorescent Pink", icon: "Pink", color: "#f472b6" },
        fluor_yellow: { name: "Orange Family", icon: "Orange", color: "#facc15" },
        rubine_red: { name: "Warm Red Family", icon: "Warm Red", color: "#ef4444" }
    };

    return clusterMap[dominant] || { name: "Mixed", icon: "Mixed", color: "#6393ff" };
}

function setMatchMode(mode) {
    matchMode = mode;

    const rBtn = document.getElementById("btn-match-ratio");
    const dBtn = document.getElementById("btn-match-deltae");

    if (rBtn && dBtn) {
        rBtn.classList.toggle("btn-primary", mode === "ratio");
        rBtn.classList.toggle("btn-ghost", mode !== "ratio");

        dBtn.classList.toggle("btn-primary", mode === "deltae");
        dBtn.classList.toggle("btn-ghost", mode !== "deltae");
    }

    runMatch();
}

// ALARM only (nothing is hidden): tells the user when a matching formula has quantity 0 (Returned = 0)
function zeroQtyHits(newF, mode) {
    const empty = allFormulas.filter(ex => !hasQty(ex) && ex.code !== newF.code);
    const hits = new Map();
    const hasInk = COLORS.some(c => newF[c] > 0);
    if (mode !== "deltae" && hasInk) empty.forEach(ex => {
        const r = calcRatioDetail(newF, ex);
        if (r.de <= MAX_MATCH_DELTA_E) hits.set(ex.code, { f: ex, de: r.de });
    });
    const L = parseFloat(document.getElementById("f-lab_l")?.value), A = parseFloat(document.getElementById("f-lab_a")?.value), B = parseFloat(document.getElementById("f-lab_b")?.value);
    if (mode !== "ratio" && [L, A, B].every(Number.isFinite)) empty.forEach(ex => {
        if (ex.lab_l === null || ex.lab_l === undefined) return;
        const de = deltaE2000(L, A, B, ex.lab_l, ex.lab_a, ex.lab_b);
        if (de <= MAX_ACCEPTABLE_DELTA_E && (!hits.has(ex.code) || de < hits.get(ex.code).de)) hits.set(ex.code, { f: ex, de });
    });
    return [...hits.values()].sort((x, y) => x.de - y.de);
}

function showZeroQtyAlarm(newF, box, mode) {
    box.querySelectorAll(".qty0-alarm").forEach(e => e.remove());
    if (!box || box.style.display === "none") return;
    const hits = zeroQtyHits(newF, mode).slice(0, 3);
    if (!hits.length) return;
    const list = hits.map(h => `<div><b>${htmlEscape(h.f.code)}</b> — ${htmlEscape(h.f.name)} (ΔE ${Number(h.de).toFixed(1)})</div>`).join("");
    box.insertAdjacentHTML("afterbegin", `<div class="qty0-alarm" style="padding:12px 14px;margin-bottom:10px;border:1.5px solid var(--warn);border-radius:10px;background:rgba(255,170,0,.1);font-size:.85rem;color:var(--text)">⚠️ <b>ALARM — matched formula has quantity 0</b> (Returned = 0, nothing left in archive).${list}</div>`);
}

function runMatch() {
    const box = document.getElementById("match-box");
    if (!box) return;

    const currentInputFormula = readForm();

    if (matchMode === "ratio") {
        runRatioMatch(currentInputFormula, box);
        showZeroQtyAlarm(currentInputFormula, box, "ratio");
    }
    if (matchMode === "deltae") {
        runDeltaEMatch(currentInputFormula, box);
        showZeroQtyAlarm(currentInputFormula, box, "deltae");
    }
}

function onColorInput() {
    clearTimeout(matchTimer);
    matchTimer = setTimeout(runMatch, 350);
}

async function getFormulaStock(formulaId) {
    try {
        const batches = await dbGet("batches",
            `?formula_id=eq.${formulaId}&select=target_kg,returned_kg`
        );
        if (!Array.isArray(batches) || !batches.length) {
            return null;
        }
        let target = 0, returned = 0;
        batches.forEach(b => {
            target   += parseFloat(b.target_kg   || 0);
            returned += parseFloat(b.returned_kg || 0);
        });
        return {
            count:         batches.length,
            totalTarget:   target,
            totalProduced: target,
            totalReturned: returned,
            totalNet:      Math.max(0, target - returned)
        };
    } catch(e) {
        console.error("getFormulaStock:", e);
        return null;
    }
}

function renderStockBadge(formulaId, containerId) {
    const el = document.getElementById(containerId);
    if (!el) return;

    el.innerHTML = `<span style="color:var(--text-3);font-size:0.8rem">Checking stock...</span>`;
    getFormulaStock(formulaId).then(stock => {
        if (!stock) {
            el.innerHTML = `<span style="color:var(--text-3);font-size:0.8rem">Unable to load batches</span>`;
            return;
        }
        if (stock.count === 0) {
            el.innerHTML = `<span style="font-weight:700;font-size:0.85rem;color:var(--text-3)">No production yet</span>`;
            return;
        }

        const isModal = containerId.startsWith("modal-stock-");
        if (isModal) {
            const netColor = "var(--accent)";
            const netIcon = "";
            el.innerHTML = `
                <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;width:100%">
                    <div style="background:var(--bg2);padding:10px 12px;border-radius:8px;border:1px solid var(--border);text-align:center">
                        <div style="font-size:0.68rem;font-weight:700;color:var(--text-3);text-transform:uppercase;margin-bottom:4px">Total Production</div>
                        <div style="font-size:1.1rem;font-weight:800;color:var(--accent)">${stock.totalProduced.toFixed(2)} KG</div>
                        <div style="font-size:0.7rem;color:var(--text-3);margin-top:2px">${stock.count} completed batches</div>
                    </div>
                    <div style="background:var(--bg2);padding:10px 12px;border-radius:8px;border:1px solid var(--border);text-align:center">
                        <div style="font-size:0.68rem;font-weight:700;color:var(--text-3);text-transform:uppercase;margin-bottom:4px">Returned</div>
                        <div style="font-size:1.1rem;font-weight:800;color:var(--warn)">${stock.totalReturned.toFixed(2)} KG</div>
                        <div style="font-size:0.7rem;color:var(--text-3);margin-top:2px">returned KG</div>
                    </div>
                    <div style="background:var(--bg2);padding:10px 12px;border-radius:8px;border:1px solid var(--border);text-align:center">
                        <div style="font-size:0.68rem;font-weight:700;color:var(--text-3);text-transform:uppercase;margin-bottom:4px">Net Used</div>
                        <div style="font-size:1.1rem;font-weight:800;color:${netColor}">${netIcon} ${stock.totalNet.toFixed(2)} KG</div>
                        <div style="font-size:0.7rem;color:var(--text-3);margin-top:2px">Target − Returned</div>
                    </div>
                </div>`;
        } else {
            el.innerHTML = `<span style="font-weight:700;font-size:0.85rem;color:var(--accent)">Net used: ${stock.totalNet.toFixed(2)} KG</span>`
                + `<span style="color:var(--text-3);font-size:0.78rem;margin-left:8px">| Returned: ${stock.totalReturned.toFixed(2)} KG | ${stock.count} batches</span>`;
        }
    });
}

// ──────────────────────────────────────────────────────────────
// RATIO MATCH ENGINE
// Compares ink component ratios (weighted by perceptual strength)
// between the formula being entered and every existing formula,
// and surfaces the closest one. Independent of Delta E threshold.
// ──────────────────────────────────────────────────────────────
function runRatioMatch(newF, box) {
    const hasInk = COLORS.some(c => newF[c] > 0);
    if (!hasInk || !allFormulas.length) { box.style.display = "none"; return null; }

    const results = matchPool()
        .filter(ex => ex.code !== newF.code)
        .map(ex => Object.assign({ f: ex }, calcRatioDetail(newF, ex)))
        .filter(r => r.de <= MAX_MATCH_DELTA_E)
        .sort((a,b) => (b.score - a.score) || (a.de - b.de));

    if (!results.length) {
        box.style.display = "block";
        box.innerHTML = `<div style="padding:20px;border:1.5px solid var(--border);border-radius:12px;background:var(--surface2);text-align:center">
            <div style="font-weight:700;color:var(--green);margin-bottom:6px">No similar formula found</div>
            <div style="color:var(--text-3);font-size:0.86rem">No saved formula is within ΔE ${MAX_MATCH_DELTA_E} of this one — it is a new colour.</div></div>`;
        return null;
    }

    const best = results[0];
    const score = best.score;
    const color = score >= 85 ? "var(--danger)" : score >= 65 ? "var(--warn)" : "var(--accent)";
    const label = score >= 85 ? "Very High - Consider Reusing"
        : score >= 65 ? "High Similarity"
        : score >= 40 ? "Possible Match"
        : "Low Similarity";
    const d1 = newF.drum_kg || 20;
    const d2 = best.f.drum_kg || 20;
    const simNew = simulateMixedLab(newF);
    const simBest = simulateMixedLab(best.f);
    const simDE = best.de;
    const impactMap = {};
    best.impacts.forEach(i => impactMap[i.color] = i.de);

    const compRows = COLORS
        .filter(c => (newF[c] || 0) > 0 || (best.f[c] || 0) > 0)
        .map(c => {
            const r1 = (newF[c] || 0) / d1 * 100;
            const r2 = (best.f[c] || 0) / d2 * 100;
            const diff = Math.abs(r1 - r2);
            const exact = diff < 0.5;
            const ok = diff <= 5;
            const bg = exact ? "rgba(34,197,94,0.15)" : ok ? "rgba(99,147,255,0.12)" : "rgba(234,179,8,0.15)";
            const impHi = (impactMap[c] || 0) >= 2;
            const col = exact ? "var(--green)" : impHi ? "var(--danger)" : ok ? "var(--accent)" : "var(--warn)";
            const imp = impactMap[c] || 0;
            const txt = exact ? "Match" : `Δ ${diff.toFixed(1)}%` + (imp >= 1 ? ` · shifts colour ΔE ${imp.toFixed(1)}` : "");
            return `
            <div style="background: rgba(255,255,255,0.02); border: 1px solid var(--border); border-radius: 10px; padding: 12px; margin-bottom: 8px; display: flex; flex-direction: column; gap: 8px;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="font-weight: 700; color: #fff; font-size: 0.9rem;">${COLOR_LABELS[c]}</span>
                    <span style="font-size: 0.72rem; padding: 2px 8px; border-radius: 99px; font-weight: 600; background:${bg}; color:${col}">${txt}</span>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; background: rgba(0,0,0,0.15); padding: 8px; border-radius: 6px; font-size: 0.8rem;">
                    <div>
                        <span style="color: var(--text-3); display: block; font-size: 0.68rem; margin-bottom: 2px;">NEW FORMULA</span>
                        <strong style="color: var(--accent); font-family: var(--mono);">${r1.toFixed(2)}%</strong>
                    </div>
                    <div style="border-left: 1px solid var(--border); padding-left: 8px;">
                        <span style="color: var(--text-3); display: block; font-size: 0.68rem; margin-bottom: 2px;">TARGET</span>
                        <strong style="color: var(--text-2); font-family: var(--mono);">${r2.toFixed(2)}%</strong>
                    </div>
                </div>
            </div>`;
        }).join("");

    const corrHTML = getCorrections(newF, best.f).slice(0, 5).map(c => {
        const sign = c.diff > 0 ? "+" : "";
        const col = c.diff > 0 ? "var(--green)" : "var(--danger)";
        return `<div style="display:flex;align-items:center;justify-content:space-between;padding:7px 12px;border-radius:6px;background:var(--surface2);border:1px solid var(--border);margin-bottom:6px">
            <span style="font-weight:600;font-size:0.88rem">${COLOR_LABELS[c.color]}</span>
            <span style="font-family:var(--mono);font-size:0.85rem;color:${col};font-weight:700">${sign}${c.diff.toFixed(3)} KG</span>
        </div>`;
    }).join("");

    const others = results.slice(1, 3).map(r => `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-radius:8px;border:1px solid var(--border);background:var(--surface2);margin-top:8px">
            <div><span style="color:var(--accent);font-weight:700">${htmlEscape(r.f.code)}</span><span style="color:var(--text-2);margin-left:8px">${htmlEscape(r.f.name)}</span></div>
            <div style="display:flex;align-items:center;gap:10px">
                <span style="font-weight:800;color:var(--text-2)">${r.score}%</span>
                <button class="btn btn-ghost" style="font-size:0.8rem;padding:5px 10px" onclick="viewFormula(${r.f.id})">View</button>
            </div>
        </div>`).join("");

    box.style.display = "block";
    box.innerHTML = `
        <div style="border:1.5px solid ${color};border-radius:12px;overflow:hidden">
            <div style="padding:12px 18px;background:rgba(0,0,0,0.2);display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--border)">
                <span style="font-weight:700;font-size:0.95rem;color:${color}">Ratio Match Engine</span>
                <span style="font-size:0.8rem;color:var(--text-3)">${label}</span>
            </div>
            <div style="padding:12px 18px;border-bottom:1px solid var(--border);display:flex;gap:16px;align-items:center;flex-wrap:wrap">
                <div style="flex:1;min-width:200px">
                    <div style="font-size:0.72rem;font-weight:700;color:var(--text-3);text-transform:uppercase;margin-bottom:6px">Simulated Mix Result</div>
                    <div style="font-family:var(--mono);font-size:0.8rem;color:var(--text-3)">New: L*${simNew.L.toFixed(1)} a*${simNew.a.toFixed(1)} b*${simNew.b.toFixed(1)}</div>
                    <div style="font-family:var(--mono);font-size:0.8rem;color:var(--text-3)">${htmlEscape(best.f.code)}: L*${simBest.L.toFixed(1)} a*${simBest.a.toFixed(1)} b*${simBest.b.toFixed(1)}</div>
                </div>
                <div style="text-align:center;padding:0 10px">
                    <div style="font-size:0.72rem;color:var(--text-3);margin-bottom:4px">${best.measured ? "Delta E (measured Lab)" : "Delta E (simulated)"}</div>
                    <div style="font-size:1.4rem;font-weight:900;color:${color}">${simDE.toFixed(2)}</div>
                </div>
            </div>
            <div style="padding:16px 18px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;border-bottom:1px solid var(--border);background:var(--surface2)">
                <div>
                    <div style="font-size:1.1rem;font-weight:800;color:var(--accent)">${htmlEscape(best.f.code)}</div>
                    <div style="color:var(--text-2);margin-top:3px">${htmlEscape(best.f.name)}</div>
                    <div style="color:var(--text-3);font-size:0.82rem;margin-top:3px">Drum: ${Number(best.f.drum_kg).toFixed(1)} KG</div>
                </div>
                <div style="text-align:center">
                    <div style="font-size:3rem;font-weight:900;color:${color};line-height:1">${score}%</div>
                    <div style="font-size:0.75rem;color:${color};font-weight:600;margin-top:2px">Match Score</div>
                    <button class="btn btn-primary" style="margin-top:10px;font-size:0.82rem;padding:6px 14px" onclick="viewFormula(${best.f.id})">View Formula</button>
                </div>
            </div>
            <div style="padding:14px 18px;border-bottom:1px solid var(--border)">
                <div style="font-size:0.75rem;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:10px">Weighted Component Comparison</div>
                ${compRows}
            </div>
            ${corrHTML ? `<div style="padding:14px 18px;border-bottom:1px solid var(--border)"><div style="font-size:0.75rem;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:10px">Auto-Suggest: Adjust to match ${htmlEscape(best.f.code)}</div>${corrHTML}</div>` : ""}
            ${others ? `<div style="padding:14px 18px"><div style="font-size:0.75rem;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:8px">Other Matches</div>${others}</div>` : ""}
            <div style="padding:12px 18px;border-top:1px solid var(--border);background:rgba(0,0,0,0.15);display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                <span style="font-size:0.72rem;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:0.5px;white-space:nowrap">Stock:</span>
                <span id="match-stock-ratio"></span>
            </div>
        </div>`;
    renderStockBadge(best.f.id, "match-stock-ratio");

    return { best: { f: best.f, score: best.score } };
}

// ──────────────────────────────────────────────────────────────
// DELTA E MATCH ENGINE
// Reads L*a*b* values live from the form inputs, compares against
// every formula in the database that has Lab values stored, and
// only shows matches with Delta E <= MAX_ACCEPTABLE_DELTA_E (4).
// If nothing qualifies, the box shows a clear "no match" message
// instead of staying empty/dead.
// ──────────────────────────────────────────────────────────────
function runDeltaEMatch(newF, box) {
    const inputL = parseFloat(document.getElementById("f-lab_l")?.value);
    const inputA = parseFloat(document.getElementById("f-lab_a")?.value);
    const inputB = parseFloat(document.getElementById("f-lab_b")?.value);
    const currentCode = document.getElementById("f-code")?.value.trim().toUpperCase() || "";

    const hasLab = Number.isFinite(inputL) && Number.isFinite(inputA) && Number.isFinite(inputB);

    if (!hasLab) {
        box.style.display = "block";
        box.innerHTML = `
            <div style="padding:24px;border:1.5px solid var(--border);border-radius:12px;background:var(--surface2);text-align:center">
                <div style="font-weight:700;color:var(--text);margin-bottom:6px;font-size:1rem">Enter L* a* b* Values</div>
                <div style="color:var(--text-3);font-size:0.88rem;line-height:1.6">Measure the mixed ink with your spectrophotometer<br>and enter the Lab values to use Delta E 2000</div>
            </div>`;
        return null;
    }

    const results = matchPool()
        .filter(ex => ex.code !== currentCode && ex.lab_l !== null)
        .map(ex => {
            const calculatedDE = parseFloat(deltaE2000(inputL, inputA, inputB, ex.lab_l, ex.lab_a, ex.lab_b).toFixed(2));
            return { f: ex, de: calculatedDE };
        })
        .filter(result => result.de <= MAX_ACCEPTABLE_DELTA_E)
        .sort((a, b) => a.de - b.de);

    if (!results.length) {
        box.style.display = "block";
        box.innerHTML = `
            <div style="padding:24px;border:1.5px solid var(--border);border-radius:12px;background:var(--surface2);text-align:center">
                <div style="font-weight:700;margin-bottom:6px;font-size:1rem;color:var(--warn)">No Acceptable Match Found</div>
                <div style="color:var(--text-3);font-size:0.88rem;line-height:1.6">All formulas in the database have a color difference greater than ΔE ${MAX_ACCEPTABLE_DELTA_E}</div>
            </div>`;
        return null;
    }

    const best = results[0];
    const de = best.de;

    const color = de < 1.0 ? "var(--green)" : de < 2.0 ? "var(--accent)" : "var(--warn)";
    const label = de < 1.0 ? "Nearly Identical Color" : de < 2.0 ? "Very Close Match" : "Acceptable Match";
    const pct = Math.max(0, Math.round(100 - de * 12));

    const labComp = [
        { label: "L*", v1: inputL, v2: best.f.lab_l },
        { label: "a*", v1: inputA, v2: best.f.lab_a },
        { label: "b*", v1: inputB, v2: best.f.lab_b }
    ].map(item => {
        const diff = (item.v1 - item.v2).toFixed(1);
        const sign = item.v1 - item.v2 > 0 ? "+" : "";
        return `
            <div style="background:rgba(255,255,255,0.02);padding:10px;border-radius:8px;border:1px solid var(--border);text-align:center">
                <div style="font-size:0.72rem;color:var(--text-3);margin-bottom:4px;text-transform:uppercase">${item.label}</div>
                <div style="font-size:0.95rem;font-weight:700;color:var(--text)">${item.v1.toFixed(1)}</div>
                <div style="font-size:0.8rem;color:var(--text-2);margin:2px 0">${item.v2.toFixed(1)}</div>
                <div style="font-size:0.72rem;font-family:var(--mono);color:var(--text-3)">(${sign}${diff})</div>
            </div>`;
    }).join("");

    const others = results.slice(1, 4).map(r => `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-radius:8px;border:1px solid var(--border);background:var(--surface2);margin-top:8px">
            <div>
                <span style="color:var(--accent);font-weight:700">${htmlEscape(r.f.code)}</span>
                <span style="color:var(--text-2);margin-left:8px">${htmlEscape(r.f.name)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:12px">
                <span style="font-family:var(--mono);font-weight:700;color:var(--text-2)">ΔE ${r.de}</span>
                <button class="btn btn-ghost" style="font-size:0.8rem;padding:5px 10px" onclick="viewFormula(${r.f.id})">View</button>
            </div>
        </div>`).join("");

    box.style.display = "block";
    box.innerHTML = `
        <div style="border:1.5px solid ${color};border-radius:12px;overflow:hidden;background:#0f172a">
            <div style="padding:12px 18px;background:rgba(0,0,0,0.2);display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--border)">
                <span style="font-weight:700;font-size:0.95rem;color:${color}">Spectro Delta E Engine</span>
                <span style="font-size:0.8rem;color:var(--text-3)">${label}</span>
            </div>

            <div style="padding:16px 18px;border-bottom:1px solid var(--border)">
                <div style="font-size:0.75rem;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:10px">Lab Value Comparison (Current vs Target)</div>
                <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
                    ${labComp}
                </div>
            </div>

            <div style="padding:16px 18px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;border-bottom:1px solid var(--border);background:var(--surface2)">
                <div>
                    <div style="font-size:1.1rem;font-weight:800;color:var(--accent)">${htmlEscape(best.f.code)}</div>
                    <div style="color:var(--text-2);margin-top:3px">${htmlEscape(best.f.name)}</div>
                    <div style="color:var(--text-3);font-size:0.82rem;margin-top:3px">Confidence: ${pct}%</div>
                </div>
                <div style="text-align:center">
                    <div style="font-size:2.6rem;font-weight:900;color:${color};line-height:1">ΔE ${de.toFixed(2)}</div>
                    <button class="btn btn-primary" style="margin-top:10px;font-size:0.82rem;padding:6px 14px" onclick="viewFormula(${best.f.id})">Open Target Formula</button>
                </div>
            </div>

            ${others ? `<div style="padding:14px 18px"><div style="font-size:0.75rem;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:8px">Other Acceptable Matches (ΔE ≤ ${MAX_ACCEPTABLE_DELTA_E})</div>${others}</div>` : ""}

            <div style="padding:12px 18px;border-top:1px solid var(--border);background:rgba(0,0,0,0.15);display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                <span style="font-size:0.72rem;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:0.5px;white-space:nowrap">Stock Badge:</span>
                <span id="match-stock-deltae"></span>
            </div>
        </div>`;

    renderStockBadge(best.f.id, "match-stock-deltae");

    return { best: { f: best.f, deltaE: de } };
}

// ==========================================
// Flexo ink consumption calculator
// ==========================================
//
// FIXED:
//  1) Added "linear" mode (was missing entirely — the HTML's
//     default/first tab called switchCalcMode('linear') but the
//     JS only knew about 'pieces' and 'weight', so the calculator
//     did nothing on page load).
//  2) filmDensities now covers all 6 options in the HTML <select>
//     (bopp, cpp, ldpe, hdpe, pet, pvc) — previously only 3 of
//     them were defined (ldpe, petg, pvc) and petg isn't even an
//     option in the dropdown, while pet/bopp/cpp/hdpe silently
//     fell back to a wrong density.
//  3) Ink weight formula replaced with the factory's Excel formula:
//     ink(g) = area(m²) × coverage% × (anilox volume ÷ 2.5).
//     This fully replaces the previous area × coverage × anilox ×
//     density formula — Ink Density and Transfer % fields were
//     both removed since the ÷2.5 factor already accounts for them.
// ==========================================

const FILM_DENSITIES = {
    bopp: 0.91,
    cpp:  0.90,
    ldpe: 0.92,
    hdpe: 0.95,
    pet:  1.39,
    pvc:  1.35
};

function calculateFlexoInkAdvanced(mode, params) {
    let totalAreaM2 = 0;
    let singlePieceAreaM2 = null; // only set in 'pieces' mode
    let orderFilmWeightKg = null; // only set in 'weight' mode

    if (mode === 'linear') {
        const lengthM = parseFloat(params.lengthM) || 0;
        const widthM = (parseFloat(params.widthMm) || 0) / 1000;
        totalAreaM2 = lengthM * widthM;

    } else if (mode === 'pieces') {
        const repeatM = (parseFloat(params.lengthMm) || 0) / 1000;
        const widthM = (parseFloat(params.widthMm) || 0) / 1000;
        const count = parseInt(params.pieces) || 0;
        singlePieceAreaM2 = repeatM * widthM;
        totalAreaM2 = singlePieceAreaM2 * count;

    } else if (mode === 'weight') {
        const filmWeightKg = parseFloat(params.filmWeightKg) || 0;
        const widthMm = parseFloat(params.widthMm) || 0;
        const micron = parseFloat(params.micron) || 0;
        const filmType = params.filmType || 'ldpe';
        const filmDensity = FILM_DENSITIES[filmType] || 0.92;

        if (!filmWeightKg || !widthMm || !micron) return null;

        orderFilmWeightKg = filmWeightKg;

        // length (m) = weight(kg) * 1,000,000 / (width(mm) * thickness(µm) * density(g/cm³))
        const lengthM = (filmWeightKg * 1000000) / (widthMm * micron * filmDensity);
        totalAreaM2 = lengthM * (widthMm / 1000);
    }

    if (!totalAreaM2 || totalAreaM2 <= 0) return null;

    // ── Clamp inputs to physically sane ranges so a typo can't
    //    silently produce a nonsense result ──
    const coverageDecimal  = Math.min(Math.max(parseFloat(params.coveragePct) || 0, 0), 100) / 100;
    const aniloxVolume     = Math.max(parseFloat(params.aniloxVolume) || 0, 0);          // cm³/m²
    const solventPct       = Math.min(Math.max(parseFloat(params.solventPct) || 0, 0), 95);

    if (coverageDecimal <= 0 || aniloxVolume <= 0) return null;

    // ── Ink weight formula (matches the factory's Excel sheet) ──
    // Ink (grams) = area(m²) × coverage% × (anilox volume ÷ 2.5)
    // The "÷ 2.5" is the factory's fixed anilox-to-ink-weight conversion
    // factor (it already accounts for transfer efficiency and ink density,
    // so neither is applied separately here — this fully replaces the old
    // area × coverage × anilox × density formula).
    const ANILOX_CONVERSION_FACTOR = 2.5;
    const dilutedInkGrams = totalAreaM2 * coverageDecimal * (aniloxVolume / ANILOX_CONVERSION_FACTOR);
    const dilutedInkKg = dilutedInkGrams / 1000;

    // The diluted ink is concentrate + solvent. Subtracting the solvent
    // fraction leaves just the concentrated stock-ink weight required —
    // this is the number the calculator reports.
    let inkKg = dilutedInkKg * (1 - solventPct / 100);

    const inkPerM2Grams = (inkKg * 1000) / totalAreaM2;

    // Grams of concentrated ink per single label/piece (Pieces mode only) —
    // derived from the same per-m² rate so it stays consistent with
    // coverage, anilox, and solvent settings.
    const inkPerPieceGrams = singlePieceAreaM2 !== null
        ? parseFloat((inkPerM2Grams * singlePieceAreaM2).toFixed(5))
        : null;

    // Grams of concentrated ink per 1 kg of film weight (Weight mode only) —
    // i.e. how much ink this order consumes per kilogram of substrate.
    const inkPerKgFilmGrams = orderFilmWeightKg !== null && orderFilmWeightKg > 0
        ? parseFloat(((inkKg * 1000) / orderFilmWeightKg).toFixed(4))
        : null;

    return {
        totalAreaM2:        parseFloat(totalAreaM2.toFixed(2)),
        inkRequiredKg:      parseFloat(inkKg.toFixed(4)),
        inkPerM2Grams:      parseFloat(inkPerM2Grams.toFixed(3)),
        dilutedInkKg:       parseFloat(dilutedInkKg.toFixed(4)),
        inkPerPieceGrams:   inkPerPieceGrams,
        inkPerKgFilmGrams:  inkPerKgFilmGrams
    };
}

let currentFlexoMode = 'linear';

function switchCalcMode(mode) {
    currentFlexoMode = mode;

    const tabs = {
        linear: document.getElementById('tab-linear'),
        weight: document.getElementById('tab-weight'),
        pieces: document.getElementById('tab-pieces')
    };
    const sections = {
        linear: document.getElementById('section-linear'),
        weight: document.getElementById('section-weight'),
        pieces: document.getElementById('section-pieces')
    };

    Object.keys(tabs).forEach(key => {
        const tab = tabs[key];
        const sec = sections[key];
        if (!tab || !sec) return;

        const active = key === mode;
        tab.style.background = active ? '#3b82f6' : 'transparent';
        tab.style.color = active ? '#fff' : '#94a3b8';
        tab.style.boxShadow = active ? '0 2px 4px rgba(0,0,0,0.2)' : 'none';
        sec.style.display = active ? 'block' : 'none';
    });

    runLiveCalculation();
}

function runLiveCalculation() {
    const coveragePct = parseFloat(document.getElementById('in-coverage')?.value) || 0;
    const aniloxVolume = parseFloat(document.getElementById('in-anilox-volume')?.value) || 0;
    const solventPct = parseFloat(document.getElementById('in-solvent')?.value) || 0;

    let params = {
        coveragePct: coveragePct,
        aniloxVolume: aniloxVolume,
        solventPct: solventPct
    };

    if (currentFlexoMode === 'linear') {
        params.lengthM = document.getElementById('in-length-meter')?.value || 0;
        params.widthMm = document.getElementById('in-width-meter')?.value || 0;

    } else if (currentFlexoMode === 'pieces') {
        params.pieces = document.getElementById('in-pieces')?.value || 0;
        params.lengthMm = document.getElementById('in-length')?.value || 0;
        params.widthMm = document.getElementById('in-width')?.value || 0;

    } else if (currentFlexoMode === 'weight') {
        params.filmWeightKg = document.getElementById('in-film-weight')?.value || 0;
        // Weight mode uses its own dedicated width field (#in-width-weight).
        // Previously this silently fell back to the Linear or Pieces tab's
        // width field, which meant switching tabs could change a Weight-mode
        // result without the user touching anything in that tab.
        params.widthMm = document.getElementById('in-width-weight')?.value || 0;
        params.micron = document.getElementById('in-micron')?.value || 0;
        params.filmType = document.getElementById('in-film-type')?.value || 'ldpe';
    }

    const result = calculateFlexoInkAdvanced(currentFlexoMode, params);

    const outInkWeight = document.getElementById('out-ink-weight');
    const outTotalArea = document.getElementById('out-total-area');
    const outPerM2 = document.getElementById('out-ink-per-m2');
    const outDiluted = document.getElementById('out-ink-diluted');
    const outWarning = document.getElementById('out-calc-warning');
    const outPerPieceRow = document.getElementById('out-ink-per-piece-row');
    const outPerPiece = document.getElementById('out-ink-per-piece');
    const outPerKgFilmRow = document.getElementById('out-ink-per-kg-film-row');
    const outPerKgFilm = document.getElementById('out-ink-per-kg-film');

    if (!outInkWeight || !outTotalArea) return;

    // ── Surface a clear hint when required fields are missing,
    //    instead of just silently showing zero ──
    let warningMsg = '';
    if (!result) {
        if (aniloxVolume <= 0) warningMsg = 'Enter an Anilox volume greater than 0.';
        else if (coveragePct <= 0) warningMsg = 'Enter a Coverage % greater than 0.';
        else if (currentFlexoMode === 'weight') warningMsg = 'Fill in Film Weight, Width and Thickness.';
        else warningMsg = 'Fill in the dimensions above.';
    }

    if (result) {
        outInkWeight.innerText = `${result.inkRequiredKg.toFixed(3)} KG`;
        outTotalArea.innerText = `${result.totalAreaM2.toLocaleString()} m²`;
        if (outPerM2) outPerM2.innerText = `${result.inkPerM2Grams.toFixed(2)} g/m²`;
        if (outDiluted) outDiluted.innerText = `${result.dilutedInkKg.toFixed(3)} KG`;
        if (outWarning) outWarning.style.display = 'none';

        // Per-label/piece row only applies in Pieces mode
        if (outPerPieceRow && outPerPiece) {
            if (currentFlexoMode === 'pieces' && result.inkPerPieceGrams !== null) {
                outPerPiece.innerText = `${result.inkPerPieceGrams.toFixed(4)} g`;
                outPerPieceRow.style.display = 'flex';
            } else {
                outPerPieceRow.style.display = 'none';
            }
        }

        // Per-kg-of-film row only applies in Weight mode
        if (outPerKgFilmRow && outPerKgFilm) {
            if (currentFlexoMode === 'weight' && result.inkPerKgFilmGrams !== null) {
                outPerKgFilm.innerText = `${result.inkPerKgFilmGrams.toFixed(3)} g/kg`;
                outPerKgFilmRow.style.display = 'flex';
            } else {
                outPerKgFilmRow.style.display = 'none';
            }
        }
    } else {
        outInkWeight.innerText = `0.000 KG`;
        outTotalArea.innerText = `0 m²`;
        if (outPerM2) outPerM2.innerText = `— g/m²`;
        if (outDiluted) outDiluted.innerText = `0.000 KG`;
        if (outWarning) {
            outWarning.textContent = warningMsg;
            outWarning.style.display = 'block';
        }
        if (outPerPieceRow) outPerPieceRow.style.display = 'none';
        if (outPerKgFilmRow) outPerKgFilmRow.style.display = 'none';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    switchCalcMode('linear');
});

async function saveFormula() {
    const f = readForm();
    if (!f.code) { showToast("Formula code is required", "warn"); return; }
    if (!f.name) { showToast("Formula name is required", "warn"); return; }

    const btn = document.getElementById("save-btn");
    btn.disabled = true;
    btn.textContent = "Saving...";
    // empty Pantone must be stored as NULL (an empty string "" collides with the unique index on pantone)
    if (!(f.pantone || "").trim()) f.pantone = null;
    const duplicatePantone = f.pantone && allFormulas.find(x => (x.pantone || "").toUpperCase() === f.pantone.toUpperCase());
    if (duplicatePantone) showToast(`Note: Pantone ${f.pantone} is also used by ${duplicatePantone.code}`, "warn");

    const result = await dbPost("formulas", f);

    btn.disabled = false;
    btn.textContent = "Save Formula";

    if (result.ok) {
        const saved = Array.isArray(result.data) ? result.data[0] : result.data;
        if (saved?.id) {
            await dbPost("batches", {
                batch_no: f.code + "-001",
                formula_id: saved.id,
                formula_code: f.code,
                target_kg: f.drum_kg,
                returned_kg: 0,
                status: "pending",
                notes: "Auto from formula: " + f.name,
                qr_code: f.code + "-001",
                barcode: f.code + "-001"
            });
            showToast("Formula saved + Batch created", "success");
        } else {
            showToast("Formula saved", "success");
        }
        resetForm();
        toggleForm();
        loadFormulas();
    } else {
        const msg = result.data?.message || "Unknown";
        showToast(/pantone_unique/.test(msg)
            ? "Database blocks a repeated Pantone number — run drop-pantone-unique.sql in Supabase to allow it"
            : "Error: " + msg, "error");
    }
}

async function loadFormulas() {
    const tbody = document.getElementById("formulas-tbody");
    tbody.innerHTML = `<tr class="empty-row"><td colspan="8">Loading...</td></tr>`;

    const data = await dbGet("formulas", "?order=created_at.desc");
    if (!Array.isArray(data)) {
        showToast("Failed to load", "error");
        return;
    }

    allFormulas = data;

    const batches = await dbGet("batches");

    buildQty(batches);
    renderTable(data.filter(archiveVisible));
    ensureNoQtyToggle(data.filter(f => !archiveVisible(f)).length);
    updateStats(data);
    loadTableStockBadges(data);
}

function updateStats(data) {
    const s = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    s("stat-total", data.length);
    s("stat-cyan", data.filter(f => f.cyan > 0).length);
    s("stat-magenta", data.filter(f => f.magenta > 0).length);
    s("stat-black", data.filter(f => f.black > 0).length);
}
function renderTable(data) {
    const tbody = document.getElementById("formulas-tbody");

    if (!data.length) {
        tbody.innerHTML = `<tr class="empty-row"><td colspan="7">No formulas yet</td></tr>`;
        return;
    }

    let rows = "";

    for (const f of data) {

        const comps = COLORS
            .filter(c => (f[c] || 0) > 0)
            .map(c => COLOR_LABELS[c])
            .join(", ");

        rows += `
<tr>
    <td class="td-code">${f.code}</td>
    <td style="font-weight:600">${f.name}</td>
    <td>${Number(f.drum_kg || 20).toFixed(1)} KG</td>
    <td style="color:var(--text-2)">
        ${comps || "-"}
    </td>
    <td id="tbl-return-${f.id}" style="font-weight:600;color:var(--warn)">
        Loading...
    </td>
    <td style="color:var(--text-3)">
        ${f.created_at ? new Date(f.created_at).toLocaleDateString() : "-"}
    </td>
    <td class="td-actions">
        <button class="btn btn-ghost" onclick="viewFormula(${f.id})">View</button>
        <button class="btn btn-danger" onclick="deleteFormula(${f.id}, '${f.code}')">Delete</button>
    </td>
</tr>
`;
    }

    tbody.innerHTML = rows;

    requestAnimationFrame(() => {
        loadReturnedValues(data);
        console.log(
            "RETURN CELLS:",
            document.querySelectorAll("[id^='tbl-return']").length
        );
    });
}
async function loadReturnedValues(formulas) {

    const batches = await dbGet("batches");

    formulas.forEach(f => {

        const related = batches.filter(b =>
            String(b.formula_code).trim() === String(f.code).trim()
        );

        const totalReturned = related.reduce((sum, b) =>
            sum + Number(b.returned_kg || 0)
        , 0);

        const el = document.getElementById(`tbl-return-${f.id}`);
        if (el) {
            el.innerHTML = `
                <div style="color:var(--warn);font-weight:700">
                    ${totalReturned.toFixed(2)} KG
                </div>
            `;
        }
    });
}
async function loadReturnValues(data) {
    for (const f of data) {
        const batches = await getFormulaBatchesByCode(f.code);

        const total = batches.reduce(
            (sum, b) => sum + Number(b.returned_kg || 0),
            0
        );

        const el = document.getElementById(`tbl-return-${f.id}`);
        if (el) el.textContent = `${total.toFixed(2)} KG`;
    }
}
function getSkuAction(batch) {
    if ((parseFloat(batch.returned_kg) || 0) > 0) return "Returned From Machine";
    if (batch.status === "done") return "Production Completed";
    if (batch.status === "mixing") return "Mixing In Progress";
    if (batch.status === "pending") return "Waiting Production";
    if (batch.status === "in_production") return "In Production";
    return "No Action";
}

function getBatchMovementLabel(batch) {
    const returned = numberOr(batch.returned_kg, 0);
    if (returned > 0) return `Returned ${returned.toFixed(1)} KG`;
    if (batch.status === "done") return "Production completed";
    if (batch.status === "mixing") return "Mixing in progress";
    if (batch.status === "in_production") return "In production";
    if (batch.status === "pending") return "Waiting production";
    return "No movement";
}

function loadTableStockBadges(data) {
    data.forEach(f => {
        const el = document.getElementById(`tbl-stock-${f.id}`);
        if (!el) return;

        getFormulaStock(f.id).then(stock => {
            if (!stock || stock.count === 0) {
                el.innerHTML = `<div style="color:#9aa4b2">No Production</div>`;
                return;
            }

            el.innerHTML = `
                <div style="color:var(--accent);font-weight:800">${stock.totalNet.toFixed(1)} KG</div>
                <div style="font-size:0.7rem;color:var(--text-3);margin-top:2px">Net Used · Returned ${stock.totalReturned.toFixed(1)} KG</div>`;
        });
    });
}

function loadTableBatchInfo(data) {
    data.forEach(f => {
        const el = document.getElementById(`tbl-batches-${f.id}`);
        if (!el) return;

        getFormulaBatchesByCode(f.code).then(batches => {
            if (!Array.isArray(batches) || !batches.length) {
                el.innerHTML = `<div style="color:var(--text-3);font-weight:700">No batches</div>`;
                return;
            }

            const totalProduced = batches.reduce((sum, b) => sum + numberOr(b.target_kg, 0), 0);
            const totalReturned = batches.reduce((sum, b) => sum + numberOr(b.returned_kg, 0), 0);
            const totalNet = totalProduced - totalReturned;
            const latest = batches[batches.length - 1];
            const status = latest.status || "no_status";
            const statusColor = batchStatusColor(status);
            const latestMovement = getBatchMovementLabel(latest);
            const lastDate = latest.updated_at || latest.created_at;
            const lastDateText = lastDate ? new Date(lastDate).toLocaleDateString() : "-";

            el.innerHTML = `
                <button type="button"
                    onclick="viewFormula(${f.id})"
                    title="Open formula batches"
                    style="width:100%;background:none;border:0;padding:0;margin:0;text-align:left;cursor:pointer;color:inherit">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px">
                        <span style="font-weight:800;color:var(--accent);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${htmlEscape(latest.batch_no || latest.id)}</span>
                        <span style="font-size:0.72rem;font-weight:800;color:${statusColor};white-space:nowrap">${htmlEscape(status.replace("_", " "))}</span>
                    </div>
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 8px;color:var(--text-3);font-size:0.74rem">
                        <span>${batches.length} batch(es)</span>
                        <span style="font-family:var(--mono);text-align:right;color:var(--accent)">${totalNet.toFixed(1)} KG used</span>
                        <span style="font-family:var(--mono);color:var(--accent)">${totalProduced.toFixed(1)} KG prod.</span>
                        <span style="font-family:var(--mono);text-align:right;color:${totalReturned > 0 ? "var(--warn)" : "var(--text-3)"}">${totalReturned.toFixed(1)} KG ret.</span>
                    </div>
                    <div style="margin-top:5px;padding-top:5px;border-top:1px solid var(--border);display:flex;justify-content:space-between;gap:8px;color:var(--text-2);font-size:0.72rem">
                        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${htmlEscape(latestMovement)}</span>
                        <span style="color:var(--text-3);white-space:nowrap">${htmlEscape(lastDateText)}</span>
                    </div>
                </button>`;
        }).catch(err => {
            console.error(err);
            el.innerHTML = `<div style="color:#ff4d6a;font-weight:700">Batch load error</div>`;
        });
    });
}

async function patchBatch(batchId, body) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${supabaseValue(batchId)}`, {
        method: "PATCH",
        headers: {
            ...HEADERS,
            "Content-Type": "application/json",
            "Prefer": "return=representation"
        },
        body: JSON.stringify(body)
    });

    let data = null;
    try { data = await res.json(); } catch (e) {}
    return { ok: res.ok, data };
}

async function getFormulaBatchesByCode(code) {
    const rows = await dbGet("batches", `?formula_code=eq.${encodeURIComponent(String(code))}&select=*&order=created_at.asc`);
    return Array.isArray(rows) ? rows : [];
}

async function getFormulaBatchesById(formulaId) {
    const query = [
        `formula_id=eq.${formulaId}`,
        "select=*",
        "order=created_at.asc"
    ].join("&");

    const res = await fetch(`${SUPABASE_URL}/rest/v1/batches?${query}`, {
        headers: HEADERS
    });

    const data = await res.json();
    return Array.isArray(data) ? data : [];
}

function closeReturnModal(e) {
    if (e && e.target !== e.currentTarget) return;

    const modal = document.getElementById("return-modal");
    if (modal) modal.style.display = "none";
}
async function getBatchById(batchId) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${supabaseValue(batchId)}&select=*`, { headers: HEADERS });
    const data = await res.json();
    return Array.isArray(data) && data.length ? data[0] : null;
}

function batchStatusColor(status) {
    if (status === "done") return "var(--green)";
    if (status === "mixing" || status === "in_production") return "var(--warn)";
    if (status === "pending") return "var(--accent)";
    return "var(--text-3)";
}

async function renderFormulaBatchList(formulaCode, containerId, detailsId) {
    const el = document.getElementById(containerId);
    if (!el) return;

    el.innerHTML = `
        <div style="color:var(--text-3);font-size:0.82rem;padding:10px">
            Loading batches...
        </div>
    `;

    try {
        const batches = await getFormulaBatchesByCode(formulaCode);

        if (!batches.length) {
            el.innerHTML = `
                <div style="
                    color:var(--text-3);
                    font-size:0.82rem;
                    padding:10px;
                    border:1px solid var(--border);
                    border-radius:8px;
                    background:var(--bg2)">
                    No batches found for this formula
                </div>
            `;
            return;
        }

        const totalProduced = batches.reduce(
            (sum, b) => sum + Number(b.target_kg || b.produced_kg || 0),
            0
        );

        const totalReturned = batches.reduce(
            (sum, b) => sum + Number(b.returned_kg || 0),
            0
        );

        const availableKg = totalProduced - totalReturned;

        const fm = (typeof allFormulas !== "undefined" ? allFormulas : []).find(x => String(x.code).trim() === String(formulaCode).trim());
        const fmName = fm ? fm.name : "";

        let html = `
            <div class="batch-summary-grid">
                <div class="summary-card">
                    <div class="summary-value">${batches.length}</div>
                    <div class="summary-label">Batches</div>
                </div>
                <div class="summary-card">
                    <div class="summary-value">${totalProduced.toFixed(1)}</div>
                    <div class="summary-label">Produced KG</div>
                </div>
                <div class="summary-card">
                    <div class="summary-value">${totalReturned.toFixed(1)}</div>
                    <div class="summary-label">Returned KG</div>
                </div>
                <div class="summary-card">
                    <div class="summary-value">${availableKg.toFixed(1)}</div>
                    <div class="summary-label">Net Used KG</div>
                </div>
            </div>
        `;

        batches.forEach(batch => {

            const target = parseFloat(batch.target_kg || 0);
            const returned = parseFloat(batch.returned_kg || 0);
            const net = Math.max(0, target - returned);

            const statusColor = batchStatusColor(batch.status);

            html += `
<button
    type="button"
    class="btn btn-ghost"
    style="
        width:100%;
        display:flex;
        flex-direction:column;
        align-items:flex-start;
        gap:6px;
        padding:12px;
        margin-bottom:8px;
        border-radius:8px;
        border:1px solid var(--border);
        background:var(--surface2)
    "
    onclick="viewBatchFromFormula('${batch.id}', '${detailsId}')">

    <div style="font-weight:800;color:var(--accent)">
        ${htmlEscape(batch.batch_no || batch.id)}
    </div>
    <div style="font-size:0.8rem;color:var(--text-2)">
        Code: <b>${htmlEscape(batch.formula_code || formulaCode)}</b>${fmName ? " — " + htmlEscape(fmName) : ""}
    </div>
    <div style="font-size:0.82rem;color:var(--text-2)">
        Produced: ${target.toFixed(1)} KG
    </div>
    <div style="font-size:0.82rem;color:var(--warn)">
        Returned: ${returned.toFixed(1)} KG
    </div>
    <div style="font-size:0.82rem;color:var(--accent)">
        Net Used: ${net.toFixed(1)} KG
    </div>
    <div style="font-size:0.75rem;font-weight:700;color:${statusColor}">
        ${htmlEscape(batch.status || "No Status")}
    </div>
</button>
`;

        });

        el.innerHTML = html;

    } catch (err) {
        console.error(err);

        el.innerHTML = `
            <div style="
                color:#ff4d6a;
                font-size:0.82rem;
                padding:10px;
                border:1px solid var(--border);
                border-radius:8px;
                background:var(--bg2)">
                Failed to load batches
            </div>
        `;
    }
}
async function viewBatchFromFormula(batchId, detailsId) {
    const el = document.getElementById(detailsId);
    if (!el) return;

    el.innerHTML = `<div style="color:var(--text-3);font-size:0.82rem;padding:10px">Loading batch details...</div>`;

    try {
        const batch = await getBatchById(batchId);
        if (!batch) {
            el.innerHTML = `<div style="color:#ff4d6a;font-size:0.82rem;padding:10px">Batch not found</div>`;
            return;
        }

        const target = parseFloat(batch.target_kg || 0);
        const returned = parseFloat(batch.returned_kg || 0);
        const net = Math.max(0, target - returned);
        const statusColor = batchStatusColor(batch.status);
        const created = batch.created_at ? new Date(batch.created_at).toLocaleString() : "-";
        const updated = batch.updated_at ? new Date(batch.updated_at).toLocaleString() : "-";

        el.innerHTML = `
            <div style="padding:14px;border-radius:10px;border:1px solid var(--border);background:var(--bg2)">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px">
                    <div>
                        <div style="font-size:0.72rem;font-weight:700;color:var(--text-3);text-transform:uppercase;margin-bottom:3px">Selected Batch</div>
                        <div style="font-size:1rem;font-weight:900;color:var(--accent)">${htmlEscape(batch.batch_no || batch.id)}</div>
                    </div>
                    <span style="font-size:0.78rem;font-weight:800;color:${statusColor};border:1px solid ${statusColor};border-radius:999px;padding:4px 10px">${htmlEscape(batch.status || "No Status")}</span>
                </div>
                <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px">
                    <div style="padding:10px;border:1px solid var(--border);border-radius:8px;background:rgba(255,255,255,0.03);text-align:center">
                        <div style="font-size:0.7rem;color:var(--text-3);font-weight:700;text-transform:uppercase">Target</div>
                        <div style="font-family:var(--mono);font-weight:900;color:var(--accent);margin-top:4px">${target.toFixed(2)} KG</div>
                    </div>
                    <div style="padding:10px;border:1px solid var(--border);border-radius:8px;background:rgba(255,255,255,0.03);text-align:center">
                        <div style="font-size:0.7rem;color:var(--text-3);font-weight:700;text-transform:uppercase">Returned</div>
                        <div style="font-family:var(--mono);font-weight:900;color:var(--warn);margin-top:4px">${returned.toFixed(2)} KG</div>
                    </div>
                    <div style="padding:10px;border:1px solid var(--border);border-radius:8px;background:rgba(255,255,255,0.03);text-align:center">
                        <div style="font-size:0.7rem;color:var(--text-3);font-weight:700;text-transform:uppercase">Net Used</div>
                        <div style="font-family:var(--mono);font-weight:900;color:var(--accent);margin-top:4px">${net.toFixed(2)} KG</div>
                    </div>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:0.82rem;color:var(--text-2);margin-bottom:12px">
                    <div><strong style="color:var(--text-3)">Formula:</strong> ${htmlEscape(batch.formula_code || "-")}</div>
                    <div><strong style="color:var(--text-3)">Batch ID:</strong> ${htmlEscape(batch.id)}</div>
                    <div><strong style="color:var(--text-3)">Created:</strong> ${htmlEscape(created)}</div>
                    <div><strong style="color:var(--text-3)">Updated:</strong> ${htmlEscape(updated)}</div>
                    <div><strong style="color:var(--text-3)">QR:</strong> ${htmlEscape(batch.qr_code || "-")}</div>
                    <div><strong style="color:var(--text-3)">Barcode:</strong> ${htmlEscape(batch.barcode || "-")}</div>
                </div>
                ${batch.notes ? `<div style="font-size:0.82rem;color:var(--text-2);padding:10px;border-radius:8px;background:rgba(255,255,255,0.03);border:1px solid var(--border);margin-bottom:12px">${htmlEscape(batch.notes)}</div>` : ""}
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                    <button class="btn btn-ghost" style="font-size:0.82rem;padding:6px 12px" onclick="window.location.href='batches.html?batch=${encodeURIComponent(batch.batch_no || batch.id)}'">Open in Batches Page</button>
                    <button class="btn btn-ghost" style="font-size:0.82rem;padding:6px 12px;color:var(--warn);border-color:var(--warn)" onclick="convertFromLeftover('${batch.formula_id}', '${batch.id}')">♻ Use leftover for new order</button>
                </div>
            </div>`;
    } catch (err) {
        console.error(err);
        el.innerHTML = `<div style="color:#ff4d6a;font-size:0.82rem;padding:10px">Failed to load batch details</div>`;
    }
}

// ── CONVERT TO PRODUCTION FROM LEFTOVER ───────────────────────
// Leftover of a batch = its Returned KG. When moved to a new order, the old batch's Returned drops by that amount.
// New batch = reused (leftover) + fresh ink (Target − reused).
async function getLeftoverBatches(formulaId) {
    const all = await dbGet("batches", "?select=*&order=created_at.asc");
    const list = Array.isArray(all) ? all : [];
    const taken = {};
    list.forEach(b => { if (b.source_batch_id) taken[b.source_batch_id] = (taken[b.source_batch_id] || 0) + Number(b.reused_kg || 0); });
    return list
        .filter(b => b.status !== "cancelled")
        .map(b => ({ ...b, leftover: Math.max(0, Number(b.returned_kg || 0)) }))
        .filter(b => b.leftover > 0.0001)
        // same formula first, then any other (similar ink may sit in another formula's batch)
        .sort((x, y) => (String(y.formula_id) === String(formulaId)) - (String(x.formula_id) === String(formulaId)));
}

let _lo = null;

async function convertFromLeftover(id, srcId) {
    const f = allFormulas.find(x => String(x.id) === String(id));
    if (!f) return;
    let batches = await getLeftoverBatches(f.id);
    if (srcId != null) {
        batches = batches.filter(b => String(b.id) === String(srcId));
        if (!batches.length) { showToast("This batch has no leftover — record its Returned KG first", "warn"); return; }
    }
    if (!batches.length) { showToast("No leftover ink found in any batch (record Returned KG on the old batch first)", "warn"); return; }
    _lo = { f, batches };

    document.getElementById("lo-modal")?.remove();
    const m = document.createElement("div");
    m.id = "lo-modal"; m.className = "modal-overlay open";
    m.innerHTML = `<div class="modal" style="max-width:520px">
        <div class="modal-header"><span class="modal-title">Production from leftover — ${htmlEscape(f.code)}</span>
        <button class="modal-close" onclick="document.getElementById('lo-modal').remove()">✕</button></div>
        <div style="padding:20px;display:grid;gap:12px">
            <div class="form-group"><label>New order name * <span style="font-weight:400;color:var(--text-3)">(serial no. is added automatically)</span></label><input id="lo-name" autocomplete="off" placeholder="e.g. ORDER-1234"></div>
            <div class="form-group"><label>Target KG *</label><input id="lo-target" type="number" min="0" step="0.1" value="${Number(f.drum_kg) || ""}" oninput="loCalc()"></div>
            <div class="form-group"><label>Leftover from</label>
                <select id="lo-src" onchange="loCalc()">${batches.map(b =>
                    `<option value="${b.id}">${htmlEscape(b.batch_no)} (${htmlEscape(b.formula_code || "-")}) — leftover ${b.leftover.toFixed(2)} KG</option>`).join("")}</select></div>
            <div class="form-group"><label>Leftover used KG</label><input id="lo-reuse" type="number" min="0" step="0.1" oninput="loCalc(true)"></div>
            <div id="lo-err" style="display:none;color:#b00020;background:#fdecea;border:1px solid #f5c2c0;border-radius:8px;padding:10px;font-size:.82rem;white-space:pre-wrap"></div>
            <div id="lo-sum" style="font-size:.85rem;padding:10px;border-radius:8px;border:1px solid var(--border)"></div>
            <div class="btn-row"><button class="btn btn-primary" onclick="saveLeftoverBatch()">💾 Create batch</button>
            <button class="btn btn-ghost" onclick="document.getElementById('lo-modal').remove()">Cancel</button></div>
        </div></div>`;
    document.body.appendChild(m);
    loCalc();
}

function loCalc(manual) {
    if (!_lo) return;
    const target = parseFloat(document.getElementById("lo-target").value) || 0;
    const src = _lo.batches.find(b => String(b.id) === document.getElementById("lo-src").value);
    const reuseEl = document.getElementById("lo-reuse");
    const max = src ? Math.min(src.leftover, target) : 0;
    if (!manual) reuseEl.value = max ? max.toFixed(2) : "";
    const reuse = Math.min(parseFloat(reuseEl.value) || 0, max);
    const fresh = Math.max(0, target - reuse), f = _lo.f, drum = Number(f.drum_kg) || 0;
    const comps = drum > 0 ? COLORS.filter(c => f[c] > 0).map(c =>
        `<div style="display:flex;justify-content:space-between"><span>${COLOR_LABELS[c]}</span><b style="font-family:var(--mono)">${(f[c] * fresh / drum).toFixed(3)} KG</b></div>`).join("") : "";
    const left = src ? src.leftover - reuse : 0;
    document.getElementById("lo-sum").innerHTML =
        `<div>Leftover used: <b>${reuse.toFixed(2)} KG</b> · Fresh ink to mix: <b style="color:var(--accent)">${fresh.toFixed(2)} KG</b></div>
         <div style="color:var(--text-3);margin:4px 0 8px">${src ? (left > 0.0001 ? `Old batch will be closed (Done) — ${left.toFixed(2)} KG not used here` : "Old batch will be closed (Done)") : ""}</div>${comps}`;
}

function loErr(msg) {
    const e = document.getElementById("lo-err");
    if (e) { e.textContent = msg; e.style.display = msg ? "block" : "none"; }
}

async function saveLeftoverBatch() {
  try {
    loErr("");
    const { f, batches } = _lo;
    const order = document.getElementById("lo-name").value.trim();
    const target = parseFloat(document.getElementById("lo-target").value) || 0;
    const src = batches.find(b => String(b.id) === document.getElementById("lo-src").value);
    const reuse = Math.min(parseFloat(document.getElementById("lo-reuse").value) || 0, src ? src.leftover : 0, target);
    if (!order) { showToast("Enter the new order name", "warn"); return; }
    if (target <= 0) { showToast("Enter Target KG", "warn"); return; }
    if (reuse <= 0) { showToast("Leftover used must be above 0", "warn"); return; }

    const rows = await dbGet("batches", "?select=batch_no");
    const used = new Set((Array.isArray(rows) ? rows : []).map(x => String(x.batch_no).trim().toLowerCase()));
    let n = 1, name, res;
    for (let attempt = 0; attempt < 25; attempt++) {
        do { name = `${order}-${String(n++).padStart(3, "0")}`; } while (used.has(name.toLowerCase()));
        res = await dbPost("batches", {
            batch_no: name, formula_id: f.id, formula_code: f.code,
            target_kg: target, returned_kg: 0, status: "in_production",
            source_batch_id: src.id, reused_kg: Number(reuse.toFixed(3)),
            notes: `From leftover of ${src.batch_no}: ${reuse.toFixed(2)} KG reused + ${(target - reuse).toFixed(2)} KG fresh`,
            qr_code: name, barcode: name
        });
        if (res.ok) break;
        if (res.data?.code === "23505") { used.add(name.toLowerCase()); continue; }
        loErr("Create failed (" + (res.data?.code || "?") + "): " + (res.data?.message || JSON.stringify(res.data)) + (/source_batch_id|reused_kg/.test(res.data?.message || "") ? "\n→ run add-leftover-columns.sql in Supabase" : ""));
        return;
    }
    if (!res.ok) { loErr("Could not find a free batch number. Last name tried: " + name + "\nExisting names loaded: " + used.size); return; }
    // the reused ink leaves the old batch: its Returned drops by that amount (0 when fully moved)
    // drop the empty auto-created pending placeholder of this formula so only one new batch remains
    try {
        const pend = await dbGet("batches", `?formula_id=eq.${f.id}&status=eq.pending&select=id,returned_kg,source_batch_id,notes`);
        for (const b of (Array.isArray(pend) ? pend : [])) {
            if (!(Number(b.returned_kg) > 0) && !b.source_batch_id && String(b.notes || "").startsWith("Auto from formula")) await dbDelete("batches", b.id);
        }
    } catch (e) { console.error(e); }
    const closed = await patchBatch(src.id, { status: "done", returned_kg: Number(Math.max(0, src.leftover - reuse).toFixed(3)) });
    if (!closed.ok) { loErr("Batch " + name + " was created, but closing the old batch failed: " + JSON.stringify(closed.data)); return; }

    document.getElementById("lo-modal")?.remove();
    showToast(`Batch ${name} created — ${reuse.toFixed(2)} KG reused, ${(target - reuse).toFixed(2)} KG fresh`, "success");
    closeModal();
    setTimeout(() => { window.location.href = `batches.html?formula=${encodeURIComponent(f.code)}`; }, 1200);
  } catch (err) { console.error(err); loErr("Error: " + (err && err.message ? err.message : err)); }
}

function filterFormulas() {
    const q = (document.getElementById("search-input")?.value || "").toLowerCase();
    const filtered = allFormulas.filter(f => archiveVisible(f) && (
        String(f.code || "").toLowerCase().includes(q) ||
        String(f.name || "").toLowerCase().includes(q)
    ));
    ensureNoQtyToggle(allFormulas.filter(f => !archiveVisible(f)).length);
    renderTable(filtered);
}

function viewFormula(id) {
    const f = allFormulas.find(x => x.id === id);
    if (!f) return;

    const cluster = getCluster(f);
    document.getElementById("modal-title").textContent = f.code + " - " + f.name;

    const rows = COLORS.filter(c => f[c] > 0).map(c => `
        <tr>
            <td style="font-weight:600">${COLOR_LABELS[c]}</td>
            <td style="font-family:var(--mono);color:var(--accent)">${Number(f[c]).toFixed(3)} KG</td>
            <td style="color:var(--text-3)">${((f[c] / f.drum_kg) * 100).toFixed(2)}%</td>
            <td style="color:var(--text-3);font-size:0.78rem">w: ${COLOR_WEIGHT[c]}</td>
        </tr>`).join("");

    const labSection = f.lab_l !== null ? `
        <div style="margin-bottom:16px">
            <div style="font-size:0.75rem;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:8px">Lab Values (CIE L*a*b*)</div>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
                ${["L*","a*","b*"].map((ch,i) => {
                    const v = [f.lab_l, f.lab_a, f.lab_b][i];
                    return `<div style="background:var(--bg2);padding:12px;border-radius:8px;border:1px solid var(--border);text-align:center">
                        <div style="font-size:0.7rem;color:var(--text-3);margin-bottom:4px">${ch}</div>
                        <div style="font-size:1.4rem;font-weight:800;color:var(--accent)">${v}</div>
                    </div>`;
                }).join("")}
            </div>
        </div>` : "";

    const qrId = "qr-" + id;
    const barId = "bar-" + id;
    const batchListId = "formula-batches-" + id;
    const batchDetailsId = "formula-batch-details-" + id;

    document.getElementById("modal-body").innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:16px;padding:10px 14px;background:${cluster.color}11;border-radius:8px;border:1px solid ${cluster.color}33">
            <span style="font-weight:700;color:${cluster.color}">${htmlEscape(cluster.icon)} - ${htmlEscape(cluster.name)}</span>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px">
            <div style="background:var(--bg2);padding:14px;border-radius:10px;border:1px solid var(--border)">
                <div style="font-size:0.72rem;font-weight:700;color:var(--text-3);margin-bottom:4px;text-transform:uppercase">Drum Size</div>
                <div style="font-size:1.6rem;font-weight:800;color:var(--accent)">${Number(f.drum_kg).toFixed(1)} KG</div>
            </div>
            <div style="background:var(--bg2);padding:14px;border-radius:10px;border:1px solid var(--border)">
                <div style="font-size:0.72rem;font-weight:700;color:var(--text-3);margin-bottom:4px;text-transform:uppercase">Date</div>
                <div>${f.created_at ? new Date(f.created_at).toLocaleDateString() : "-"}</div>
            </div>
        </div>
        ${labSection}
        <div style="margin-bottom:14px">
            <div style="font-size:0.72rem;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:8px">Formula Production</div>
            <span id="modal-stock-${f.id}"><span style="color:var(--text-3);font-size:0.82rem">Loading...</span></span>
        </div>
        <div style="margin-bottom:16px">
            <div style="font-size:0.72rem;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:8px">Related Batches</div>
            <div id="${batchListId}"></div>
            <div id="${batchDetailsId}" style="margin-top:10px"></div>
        </div>
        ${f.notes ? `<div style="padding:12px;background:var(--bg2);border-radius:8px;border:1px solid var(--border);margin-bottom:14px;color:var(--text-2)">${htmlEscape(f.notes)}</div>` : ""}
        <div style="border:1px solid var(--border);border-radius:10px;overflow:hidden;margin-bottom:16px">
            <table>
                <thead><tr><th>Material</th><th>KG</th><th>%</th><th>Weight</th></tr></thead>
                <tbody>${rows || `<tr><td colspan="4" style="text-align:center;color:var(--text-3);padding:20px">No components</td></tr>`}</tbody>
            </table>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px">
            <div style="text-align:center;background:var(--bg2);padding:14px;border-radius:10px;border:1px solid var(--border)">
                <div style="font-size:0.72rem;font-weight:700;color:var(--text-3);margin-bottom:10px;text-transform:uppercase">QR Code</div>
                <div id="${qrId}" style="display:inline-block;background:white;padding:8px;border-radius:6px"></div>
            </div>
            <div style="text-align:center;background:var(--bg2);padding:14px;border-radius:10px;border:1px solid var(--border)">
                <div style="font-size:0.72rem;font-weight:700;color:var(--text-3);margin-bottom:10px;text-transform:uppercase">Barcode</div>
                <div style="background:white;padding:8px;border-radius:6px;display:inline-block"><svg id="${barId}"></svg></div>
            </div>
        </div>
        <div class="btn-row">
           <button class="btn btn-primary" onclick="exportFormulaPDF(${id})">Export PDF</button>
            <button class="btn btn-ghost" style="color:var(--green);border-color:var(--green)" onclick="convertToProduction(${id})">Convert to Production</button>
            <button class="btn btn-ghost" style="color:var(--warn);border-color:var(--warn)" onclick="convertFromLeftover(${id})">♻ From Leftover</button>
            <button class="btn btn-ghost" onclick="closeModal()">Close</button>
        </div>`;

    document.getElementById("view-modal").classList.add("open");
    setTimeout(() => {
        try { new QRCode(document.getElementById(qrId), { text: JSON.stringify({ code: f.code, name: f.name, drum_kg: f.drum_kg }), width: 110, height: 110, colorDark: "#000000", colorLight: "#ffffff" }); } catch (e) {}
        try { JsBarcode("#" + barId, f.code, { format: "CODE128", width: 2, height: 55, displayValue: true, fontSize: 11, background: "#ffffff", lineColor: "#000000" }); } catch (e) {}
    }, 200);
    renderStockBadge(f.id, `modal-stock-${f.id}`);
    renderFormulaBatchList(f.code, batchListId, batchDetailsId);
}

function closeModal() {
    document.getElementById("view-modal").classList.remove("open");
    document.getElementById("modal-body").innerHTML = "";
}
function exportFormulaPDF(id) {
  const formula = allFormulas.find(x => x.id == id);
  if (!formula) return alert("Formula not found");

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();

  // ── Reference palette for swatches (approximate print-safe RGB per ink) ──
  const SWATCH_RGB = {
    cyan:             [0, 159, 218],
    magenta:          [216, 30, 122],
    yellow:           [255, 213, 0],
    black:            [20, 20, 20],
    white:            [245, 245, 245],
    reflex_blue:      [0, 47, 108],
    violet:           [92, 49, 130],
    green:            [0, 133, 81],
    silver:           [176, 179, 181],
    gold:             [188, 152, 70],
    varnish:          [235, 235, 230],
    transparent_base: [240, 240, 240],
    fluor_pink:       [255, 0, 144],
    fluor_yellow:     [221, 255, 0],
    rubine_red:       [206, 0, 62]
  };

  const COLOR_ROWS = [
    ["cyan", "Cyan"], ["magenta", "Magenta"], ["yellow", "Yellow"], ["black", "Black"],
    ["white", "White"], ["reflex_blue", "Reflex Blue"], ["violet", "Violet"], ["green", "Green"],
    ["silver", "Silver"], ["gold", "Gold"], ["varnish", "Varnish"],
    ["transparent_base", "Transparent Base"], ["fluor_pink", "Fluor Pink"],
    ["fluor_yellow", "Orange"], ["rubine_red", "Warm Red"]
  ].filter(([key]) => Number(formula[key]) > 0);

  const drumKg = Number(formula.drum_kg) || 20;
  const pageW = doc.internal.pageSize.getWidth();
  const marginX = 16;
  const contentW = pageW - marginX * 2;

  // ── Helper: flat divider line ──
  function hr(y, color) {
    doc.setDrawColor(...(color || [225, 228, 232]));
    doc.setLineWidth(0.4);
    doc.line(marginX, y, pageW - marginX, y);
  }

  // ════════════════════════════════════════════
  // HEADER BAND
  // ════════════════════════════════════════════
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageW, 28, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text("INK LAB", marginX, 13);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184); // slate-400
  doc.text("FORMULA SPECIFICATION SHEET", marginX, 19.5);

  const now = new Date();
  const dateStr = now.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(`Generated ${dateStr}`, pageW - marginX, 13, { align: "right" });
  doc.setTextColor(96, 165, 250); // blue-400
  doc.setFont("helvetica", "bold");
  doc.text(String(formula.code || "-"), pageW - marginX, 19.5, { align: "right" });

  // ════════════════════════════════════════════
  // TITLE + KEY INFO STRIP
  // ════════════════════════════════════════════
  let y = 40;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(String(formula.name || "Untitled formula"), marginX, y);

  if (formula.pantone) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(`Pantone ${formula.pantone}`, marginX, y + 6);
    y += 6;
  }

  y += 10;

  // Info cards row: Drum size / Components / Date created
  const cardW = (contentW - 8) / 3;
  const cardH = 18;
  const cards = [
    ["DRUM SIZE", `${drumKg.toFixed(1)} KG`],
    ["COMPONENTS", `${COLOR_ROWS.length} ink${COLOR_ROWS.length === 1 ? "" : "s"}`],
    ["CREATED", formula.created_at ? new Date(formula.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "-"]
  ];

  cards.forEach((card, i) => {
    const cx = marginX + i * (cardW + 4);
    doc.setFillColor(248, 250, 252); // slate-50
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(cx, y, cardW, cardH, 2, 2, "FD");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(card[0], cx + 4, y + 6.5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(card[1], cx + 4, y + 14);
  });

  y += cardH + 12;

  // ════════════════════════════════════════════
  // INK COMPONENTS TABLE
  // ════════════════════════════════════════════
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text("INK COMPONENTS", marginX, y);
  y += 5;
  hr(y, [203, 213, 225]);
  y += 6;

  // Table header
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text("COLOUR", marginX + 10, y);
  doc.text("WEIGHT (KG)", marginX + 95, y);
  doc.text("% OF DRUM", marginX + 140, y);
  y += 4;
  hr(y, [226, 232, 240]);
  y += 5;

  if (COLOR_ROWS.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(148, 163, 184);
    doc.text("No ink components recorded for this formula.", marginX + 10, y);
    y += 8;
  } else {
    COLOR_ROWS.forEach(([key, label], i) => {
      const kg = Number(formula[key]) || 0;
      const pct = (kg / drumKg) * 100;

      if (i % 2 === 0) {
        doc.setFillColor(250, 250, 251);
        doc.rect(marginX, y - 4, contentW, 7.2, "F");
      }

      // swatch
      const rgb = SWATCH_RGB[key] || [200, 200, 200];
      doc.setFillColor(...rgb);
      doc.setDrawColor(210, 213, 217);
      doc.setLineWidth(0.25);
      doc.roundedRect(marginX, y - 3.2, 5.5, 5.5, 1, 1, "FD");

      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(30, 41, 59);
      doc.text(label, marginX + 10, y + 1);

      doc.setFont("helvetica", "bold");
      doc.text(kg.toFixed(3), marginX + 95, y + 1);

      doc.setFont("helvetica", "normal");
      doc.setTextColor(100, 116, 139);
      doc.text(`${pct.toFixed(1)}%`, marginX + 140, y + 1);

      y += 7.2;
    });
  }

  y += 4;
  hr(y, [203, 213, 225]);
  y += 8;

  // ════════════════════════════════════════════
  // LAB VALUES (optional)
  // ════════════════════════════════════════════
  const hasLab = formula.lab_l !== null && formula.lab_l !== undefined;

  if (hasLab) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text("CIE L*a*b* VALUES", marginX, y);
    y += 5;
    hr(y, [203, 213, 225]);
    y += 8;

    const labVals = [
      ["L*", formula.lab_l, "Lightness"],
      ["a*", formula.lab_a, "Green \u2194 Red"],
      ["b*", formula.lab_b, "Blue \u2194 Yellow"]
    ];
    const labCardW = (contentW - 8) / 3;

    labVals.forEach((lv, i) => {
      const cx = marginX + i * (labCardW + 4);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.roundedRect(cx, y, labCardW, 16, 2, 2, "FD");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(37, 99, 235);
      doc.text(`${lv[0]} ${Number(lv[1]).toFixed(2)}`, cx + 4, y + 7);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(lv[2], cx + 4, y + 12.5);
    });

    y += 16 + 10;
  }

  // ════════════════════════════════════════════
  // NOTES (optional)
  // ════════════════════════════════════════════
  if (formula.notes) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text("NOTES", marginX, y);
    y += 5;
    hr(y, [203, 213, 225]);
    y += 6;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    const noteLines = doc.splitTextToSize(String(formula.notes), contentW);
    doc.text(noteLines, marginX, y);
    y += noteLines.length * 4.5 + 6;
  }

  // ════════════════════════════════════════════
  // CODES SECTION (barcode + QR) — pinned near bottom
  // ════════════════════════════════════════════
  const codesY = Math.max(y + 4, 235);

  hr(codesY, [203, 213, 225]);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text("TRACEABILITY", marginX, codesY + 8);

  const barcodeCanvas = document.createElement("canvas");
  JsBarcode(barcodeCanvas, formula.code || "NOCODE", {
    format: "CODE128",
    displayValue: true,
    width: 2,
    height: 50,
    margin: 4
  });
  const barcodeImg = barcodeCanvas.toDataURL("image/png");
  doc.addImage(barcodeImg, "PNG", marginX, codesY + 13, 70, 18);

  const qrDiv = document.createElement("div");
  new QRCode(qrDiv, {
    text: JSON.stringify({ code: formula.code, name: formula.name, drum_kg: formula.drum_kg }),
    width: 160,
    height: 160
  });

  setTimeout(() => {
    const qrImg = qrDiv.querySelector("img")?.src;
    if (qrImg) {
      doc.addImage(qrImg, "PNG", pageW - marginX - 24, codesY + 6, 24, 24);
    }

    // ── Footer ──
    const footerY = 285;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(marginX, footerY - 6, pageW - marginX, footerY - 6);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text("Ink Lab ERP \u2014 Quality First", marginX, footerY);

    doc.setTextColor(100, 116, 139);
    doc.text("Approved by: ______________________", pageW - marginX, footerY, { align: "right" });

    doc.save(`${formula.code || "formula"}.pdf`);
  }, 300);
}
async function convertToProduction(id) {
    const f = allFormulas.find(x => x.id === id);
    if (!f) return;

    const input = prompt(`Convert "${f.code} - ${f.name}" to Production\n\nEnter target KG (drum size: ${f.drum_kg} KG):`, f.drum_kg);
    if (!input) return;

    const targetKg = parseFloat(input);
    if (!targetKg || targetKg <= 0) {
        showToast("Invalid KG value", "warn");
        return;
    }

    // a pending batch already exists (auto-created when the formula was saved): promote it, don't make a second copy
    const pend = await dbGet("batches", `?formula_id=eq.${f.id}&status=eq.pending&order=created_at.asc&select=*`);
    const pending = Array.isArray(pend) ? pend.find(b => !(Number(b.returned_kg) > 0) && !b.source_batch_id) : null;
    if (pending) {
        const up = await patchBatch(pending.id, { target_kg: targetKg, status: "in_production", notes: `Production run for: ${f.name}` });
        if (up.ok) {
            showToast(`Batch ${pending.batch_no} is now In Production`, "success");
            closeModal();
            setTimeout(() => { window.location.href = `batches.html?formula=${encodeURIComponent(f.code)}`; }, 1000);
        } else {
            showToast("Error: " + (up.data?.message || "Unknown"), "error");
        }
        return;
    }

    const now = new Date();
    const dateStr = now.getFullYear().toString()
        + String(now.getMonth() + 1).padStart(2, "0")
        + String(now.getDate()).padStart(2, "0");
    const existing = await dbGet("batches", `?formula_code=eq.${f.code}&select=id`);
    const count = Array.isArray(existing) ? existing.length + 1 : 1;
    const batchNo = `${f.code}-${dateStr}-${String(count).padStart(3, "0")}`;

    const result = await dbPost("batches", {
        batch_no: batchNo,
        formula_id: f.id,
        formula_code: f.code,
        target_kg: targetKg,
        returned_kg: 0,
        status: "in_production",
        notes: `Production run for: ${f.name}`,
        qr_code: batchNo,
        barcode: batchNo
    });

    if (result.ok) {
        showToast(`Batch ${batchNo} created - In Production`, "success");
        closeModal();
        setTimeout(() => {
            window.location.href = `batches.html?formula=${encodeURIComponent(f.code)}`;
        }, 1000);
    } else {
        showToast("Error: " + (result.data?.message || "Unknown"), "error");
    }
}

function goConvertToProduction(id, code, drumKg) {
    convertToProduction(id);
}

function handleOverlayClick(e) {
    if (e.target === document.getElementById("view-modal")) closeModal();
}
function calculateFormulaCorrection(formulaId) {

    const actualL = parseFloat(document.getElementById("corr-l").value);
    const actualA = parseFloat(document.getElementById("corr-a").value);
    const actualB = parseFloat(document.getElementById("corr-b").value);

    if (isNaN(actualL) || isNaN(actualA) || isNaN(actualB)) {
        document.getElementById("correction-result").innerHTML =
            `<div style="color:red;padding:10px">Please enter valid LAB values</div>`;
        return;
    }

    let baseL = 0, baseA = 0, baseB = 0;
    if (formulaId) {
        const formula = allFormulas.find(f => f.id == formulaId);
        if (formula) {
            baseL = Number(formula.lab_l ?? 0);
            baseA = Number(formula.lab_a ?? 0);
            baseB = Number(formula.lab_b ?? 0);
        }
    }

    const deltaL = actualL - baseL;
    const deltaA = actualA - baseA;
    const deltaB = actualB - baseB;
    const deltaE = Math.sqrt(deltaL**2 + deltaA**2 + deltaB**2);

    let correction = [];
    if (deltaL > 0.5)  correction.push("⬛ Add Black (too light)");
    if (deltaL < -0.5) correction.push("⬜ Add White (too dark)");
    if (deltaA > 0.5)  correction.push("🟢 Add Green (too red)");
    if (deltaA < -0.5) correction.push("🔴 Add Warm Red (too green)");
    if (deltaB > 0.5)  correction.push("🔵 Add Reflex Blue (too yellow)");
    if (deltaB < -0.5) correction.push("🟡 Add Yellow (too blue)");

    document.getElementById("correction-result").innerHTML = `
        <div class="batch-summary-grid">
            <div class="summary-card">
                <div class="summary-value">${deltaL.toFixed(2)}</div>
                <div class="summary-label">ΔL</div>
            </div>
            <div class="summary-card">
                <div class="summary-value">${deltaA.toFixed(2)}</div>
                <div class="summary-label">Δa</div>
            </div>
            <div class="summary-card">
                <div class="summary-value">${deltaB.toFixed(2)}</div>
                <div class="summary-label">Δb</div>
            </div>
            <div class="summary-card">
                <div class="summary-value" style="color:${deltaE < 2 ? 'var(--green)' : deltaE < 5 ? 'var(--warn)' : 'var(--danger)'}">
                    ${deltaE.toFixed(2)}
                </div>
                <div class="summary-label">ΔE</div>
            </div>
        </div>
        <div style="margin-top:12px;padding:12px;background:var(--bg2);border:1px solid var(--border);border-radius:10px">
            ${correction.length ? correction.join("<br>") : "✅ No correction required"}
        </div>
    `;
}
async function deleteFormula(id, code) {
    if (!confirm(`Delete formula "${code}"?`)) return;
    const result = await dbDelete("formulas", id);
    if (result.ok) {
        showToast("Deleted", "success");
        loadFormulas();
    } else {
        showToast("Delete failed", "error");
    }
}

loadFormulas();
setTimeout(() => setMatchMode("ratio"), 200);

setInterval(() => {
    if (document.hidden || !allFormulas.length) return;
    loadTableStockBadges(allFormulas);
    loadTableBatchInfo(allFormulas);
}, 20000);

window.addEventListener("focus", () => {
    if (allFormulas.length) loadTableStockBadges(allFormulas);
});
window.COLORS = window.COLORS || [
    "cyan","magenta","yellow","black","white",
    "reflex_blue","violet","green","silver","gold",
    "varnish","transparent_base","fluor_pink","fluor_yellow","rubine_red"
];

window.COLOR_LABELS = window.COLOR_LABELS || {
    cyan: "Cyan",
    magenta: "Magenta",
    yellow: "Yellow",
    black: "Black",
    white: "White",
    reflex_blue: "Reflex Blue",
    violet: "Violet",
    green: "Green",
    silver: "Silver",
    gold: "Gold",
    varnish: "Varnish",
    transparent_base: "Transparent Base",
    fluor_pink: "Fluor Pink",
    fluor_yellow: "Orange",
    rubine_red: "Warm Red"
};
window.addEventListener("batch-updated", () => {
    loadReturnedValues(allFormulas);
});

// NOTE: removed the line `window.openReturnHistory = openReturnHistory;`
// that previously existed here. It referenced openReturnHistory before
// it was defined (the real definition is the assignment just below),
// which threw "Cannot access before initialization" and silently
// stopped the rest of this script from running -- including the
// setMatchMode("ratio") call above that activates the match buttons
// on page load. This was the root cause of both buttons looking dead.
window.closeReturnModal = closeReturnModal;
window.openReturnHistory = function (formulaId, code) {
    console.log("OPEN OK", formulaId, code);

    const modal = document.getElementById("return-modal");
    const body = document.getElementById("return-modal-body");

    modal.style.display = "flex";
    body.innerHTML = "Loading...";

    getFormulaBatchesById(formulaId).then(batches => {

        if (!batches.length) {
            body.innerHTML = "<div>No data</div>";
            return;
        }

        const total = batches.reduce((s, b) => s + Number(b.returned_kg || 0), 0);

        body.innerHTML = `
            <h3>${code}</h3>
            <p>Total Returned: ${total.toFixed(2)} KG</p>
            ${batches.map(b => `
                <div style="padding:6px;border-bottom:1px solid #333">
                    ${b.batch_no} - ${Number(b.returned_kg || 0).toFixed(2)} KG
                </div>
            `).join("")}
        `;
    });
};

function runAIEngine(newF) {
    const box = document.getElementById("match-box");
    const ratioResult = runRatioMatch(newF, box);
    runDeltaEMatch(newF, box);
    showZeroQtyAlarm(newF, box, "both");

    const best = ratioResult?.best || null;
    if (best) {
        const suggestions = getCorrections(newF, best.f);
        console.log("AI Suggestions:", suggestions);
    }
}