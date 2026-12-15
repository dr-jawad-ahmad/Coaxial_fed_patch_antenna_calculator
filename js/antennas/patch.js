/* Rectangular / square microstrip patch: transmission-line model for dimensions and
   input resistance, cavity-model Q factors, two-slot pattern and directivity. */
"use strict";

/* Core design used by the rectangular, CP and array modules.
   shape: 'rect' (W from the efficiency formula) or 'square' (W = L, solved self-consistently).
   Wfixed: optional fixed width (m). */
function rectPatchDesign(fHz, er, h, tand, shape, Wfixed) {
  var lam = C0 / fHz, k0 = 2 * PI / lam, W, L, ereff, dL, iters = 0;
  if (shape === 'square') {
    L = C0 / (2 * fHz * Math.sqrt(er));
    for (iters = 1; iters <= 200; iters++) {
      ereff = ereffOf(er, h, L); dL = dLOf(h, L, ereff);
      var Ln = C0 / (2 * fHz * Math.sqrt(ereff)) - 2 * dL;
      if (!(Ln > 0)) { L = Ln; break; }
      var done = Math.abs(Ln - L) < 1e-13; L = Ln; if (done) break;
    }
    W = L;
  } else {
    W = Wfixed || (C0 / (2 * fHz)) * Math.sqrt(2 / (er + 1));
    ereff = ereffOf(er, h, W); dL = dLOf(h, W, ereff);
    L = C0 / (2 * fHz * Math.sqrt(ereff)) - 2 * dL;
  }
  var r = { W: W, L: L, lam: lam, k0: k0, f: fHz, er: er, h: h, tand: tand, iters: iters };
  if (!(L > 0)) { r.bad = true; return r; }
  ereff = ereffOf(er, h, W); dL = dLOf(h, W, ereff);
  r.ereff = ereff; r.dL = dL; r.Leff = L + 2 * dL;
  r.frCheck = C0 / (2 * r.Leff * Math.sqrt(ereff));
  var k0W = k0 * W;
  var sp2 = function (t) { var c = Math.cos(t); if (Math.abs(c) < 1e-9) return k0W * k0W / 4; var v = Math.sin(k0W / 2 * c) / c; return v * v; };
  var I1 = simps(function (t) { var s = Math.sin(t); return sp2(t) * s * s * s; }, 0, PI, 2000);
  var I12 = simps(function (t) { var s = Math.sin(t); return sp2(t) * J0(k0 * L * s) * s * s * s; }, 0, PI, 2000);
  r.G1 = I1 / (120 * PI * PI); r.G12 = I12 / (120 * PI * PI);
  r.Rin = 1 / (2 * (r.G1 + r.G12)); r.Rrad = 1 / (2 * r.G1);
  var I2 = simps(function (ph) {
    var s1 = Math.sin(ph);
    return simps(function (t) { var s = Math.sin(t), c = Math.cos(k0 * r.Leff / 2 * s * s1); return sp2(t) * s * s * s * c * c; }, 0, PI, 160);
  }, 0, PI, 160);
  r.D0 = k0W * k0W * PI / I2;
  // Q factors (Jackson): space-wave, surface-wave, conductor, dielectric
  var c1 = 1 - 1 / er + 0.4 / (er * er), a2 = -0.16605, a4 = 0.00761, c2 = -0.0914153, k0L = k0 * L;
  var p = 1 + a2 / 10 * k0W * k0W + (a2 * a2 + 2 * a4) * (3 / 560) * Math.pow(k0W, 4) + c2 / 5 * k0L * k0L + a2 * c2 / 70 * k0W * k0W * k0L * k0L;
  r.Qsp = (3 / 16) * er / (p * c1) * (L / W) * (lam / h);
  r.ehed = 1 / (1 + 0.75 * PI * k0 * h / c1 * Math.pow(1 - 1 / er, 3));
  r.Qrad = r.Qsp * r.ehed;
  r.Qc = h * Math.sqrt(PI * fHz * MU0 * SIG_CU);
  r.Qd = tand > 0 ? 1 / tand : Infinity;
  r.Q = 1 / (1 / r.Qrad + tand + 1 / r.Qc);
  r.BWq = 1 / (Math.SQRT2 * r.Q);
  r.eff = r.Q / r.Qsp;
  r.gain = r.D0 * r.eff;
  r.BW = 3.77 * (er - 1) / (er * er) * (W / L) * (h / lam);
  r.hl = h / lam;
  return r;
}

/* Two-slot far-field power. Patch in the x-y plane, L along x, W along y, broadside +z. */
function rectPatchPower(th, ph, W, Leff, h, k0) {
  var st = Math.sin(th), X = k0 * Leff / 2 * st * Math.cos(ph), Y = k0 * W / 2 * st * Math.sin(ph), Hh = k0 * h / 2 * st * Math.cos(ph);
  var sY = Math.abs(Y) < 1e-9 ? 1 : Math.sin(Y) / Y, sH = Math.abs(Hh) < 1e-9 ? 1 : Math.sin(Hh) / Hh;
  var a = sY * Math.cos(X) * sH, cp = Math.cos(ph), sp = Math.sin(ph), ct = Math.cos(th);
  return a * a * (cp * cp + ct * ct * sp * sp);
}
function patchDecor(L, W) {
  var m = Math.max(L, W), lx = 0.22 * L / m, wy = 0.22 * W / m;
  return [{ pts: [[-lx, -wy, 0], [lx, -wy, 0], [lx, wy, 0], [-lx, wy, 0]] }];
}
var PATCH_CUTS = [
  { name: 'E-plane (φ = 0°)', short: 'E-plane', phi: 0 },
  { name: 'H-plane (φ = 90°)', short: 'H-plane', phi: PI / 2 }
];

/* Resonator S11 model shared by the patch family. */
function resonatorZ(Rf, Q, f0) { return function (f) { var x = Q * (f / f0 - f0 / f); return [Rf / (1 + x * x), -Rf * x / (1 + x * x)]; }; }

function performanceSection(r) {
  return sec('Performance estimates', [
    item('Directivity D₀', fmt(dB10(r.D0), 2), 'dBi', 'two-slot model (numerical)'),
    item('Gain G = eᵣ·D₀', fmt(dB10(r.gain), 2), 'dBi', 'copper, includes tan δ'),
    item('Radiation efficiency eᵣ', fmt(r.eff * 100, 1), '%', 'Q / Q_sp'),
    item('Total quality factor Q', fmt(r.Q, 1), '', '1/Q = 1/Qᵣ + tan δ + 1/Q_c'),
    item('Bandwidth (VSWR ≤ 2)', fmt(r.BWq * 100, 2), '%', '1 / (√2 · Q)'),
    item('Bandwidth, quick estimate', fmt(r.BW * 100, 2), '%', '3.77(εᵣ−1)/εᵣ² · (W/L)(h/λ₀)'),
    item('h / λ₀ ratio', fmt(r.hl, 4), '', 'thickness check (≤ 0.1)'),
    item('Q_sp · Q_c · Q_d', fmt(r.Qsp, 1) + ' · ' + fmt(r.Qc, 0) + ' · ' + (isFinite(r.Qd) ? fmt(r.Qd, 0) : '∞'), '', 'space wave · conductor · dielectric')
  ]);
}
var PATCH_EQS = [
  ['W (rectangle)', 'W = c / (2fᵣ) · √(2 / (εᵣ+1))', 'Width for efficient radiation'],
  ['W = L (square)', 'L = c / (2fᵣ√εᵣₑff(L)) − 2ΔL(L), solved by iteration with W = L', 'Square patch: εᵣₑff and ΔL are evaluated at W = L'],
  ['εᵣₑff', 'εᵣₑff = (εᵣ+1)/2 + (εᵣ−1)/2 · (1 + 12h/W)^(−½)', 'Effective permittivity (Hammerstad, W/h > 1)'],
  ['ΔL', 'ΔL = 0.412h · (εᵣₑff+0.3)(W/h+0.264) / [(εᵣₑff−0.258)(W/h+0.8)]', 'Length extension from fringing fields'],
  ['L', 'L = c / (2fᵣ√εᵣₑff) − 2ΔL', 'Physical resonant length (TM₁₀)'],
  ['G₁', 'G₁ = (1/120π²) ∫₀^π [sin(k₀W cosθ/2) / cosθ]² sin³θ dθ', 'Radiation conductance of one slot'],
  ['G₁₂', 'G₁₂ = (1/120π²) ∫₀^π [sin(k₀W cosθ/2) / cosθ]² J₀(k₀L sinθ) sin³θ dθ', 'Mutual conductance between the radiating slots'],
  ['Rᵢₙ(0)', 'Rᵢₙ = 1 / [2(G₁ + G₁₂)]', 'Input resistance at the radiating edge'],
  ['D₀', 'D₀ = (k₀W)² π / I₂, I₂ = ∫₀^π∫₀^π [sin(k₀W cosθ/2)/cosθ]² sin³θ cos²(k₀Lₑff sinθ sinφ / 2) dθ dφ', 'Broadside directivity of the two-slot array'],
  ['Q_sp', 'Q_sp = (3/16) · εᵣ/(p c₁) · (L/W) · (λ₀/h)', 'Space-wave Q (Jackson); c₁ = 1 − 1/εᵣ + 0.4/εᵣ²'],
  ['Qᵣ', 'Qᵣ = Q_sp · e_hed, e_hed = 1 / [1 + (3/4)π k₀h (1/c₁)(1 − 1/εᵣ)³]', 'Radiation Q including surface-wave loss'],
  ['Q_c, Q_d', 'Q_c = h√(πfμ₀σ), σ = 5.8×10⁷ S/m; Q_d = 1/tan δ', 'Conductor and dielectric Q'],
  ['BW, eᵣ', 'BW = 1/(√2·Q); eᵣ = Q/Q_sp', 'Bandwidth for VSWR ≤ 2 and radiation efficiency'],
  ['Pattern', 'Eθ ∝ cosφ·F, Eφ ∝ −cosθ sinφ·F, F = sinc(k₀W/2·sinθ sinφ)·cos(k₀Lₑff/2·sinθ cosφ)·sinc(k₀h/2·sinθ cosφ)', 'Two radiating slots over an infinite ground plane']
];

registerAntenna({
  id: 'rect', name: 'Rectangular / square patch', group: 'Patch antennas',
  inputs: [
    { id: 'shape', type: 'seg', label: 'Patch shape', options: [['rect', 'Rectangle'], ['square', 'Square']], val: 'rect' },
    { id: 'feed', type: 'seg', label: 'Feed type', options: [['coax', 'Coax'], ['inset', 'Inset'], ['edge', 'Edge + λ/4']], val: 'coax' },
    { id: 'fr', label: 'Resonant frequency fᵣ (GHz)', val: 2.4, step: 0.1, min: 0.01 }
  ].concat(substrateInputs(4.4, 1.6, 0.0013)).concat([
    { id: 'z0', label: 'Feed impedance Z₀ (Ω)', val: 50, step: 1, min: 1 },
    { id: 'dprobe', label: 'Probe (inner pin) diameter d (mm)', val: 1.27, step: 0.01, min: 0.01, show: function (v) { return v.feed === 'coax'; } }
  ]),
  compute: function (v) {
    if (!(v.fr > 0) || !(v.er > 1) || !(v.hh > 0) || !(v.z0 > 0)) return { error: 'Enter positive values (εᵣ > 1).' };
    var h = v.hh * 1e-3, r = rectPatchDesign(v.fr * 1e9, v.er, h, v.tand || 0, v.shape);
    if (r.bad) return { error: 'L ≤ 0 — reduce h or increase εᵣ.' };
    var mm = 1e3, Z0 = v.z0, feed = v.feed, sq = v.shape === 'square';
    var y0 = r.Rin >= Z0 ? (r.L / PI) * Math.acos(Math.sqrt(Z0 / r.Rin)) : NaN;
    var y04 = r.Rin >= Z0 ? (r.L / PI) * Math.acos(Math.pow(Z0 / r.Rin, 0.25)) : NaN;
    var ok = isFinite(y0), out = { warnings: [], tag: (sq ? 'Square' : 'Rectangular') + ' patch · ' + { coax: 'coaxial probe', inset: 'inset microstrip feed', edge: 'edge feed + λ/4 transformer' }[feed] };
    var sections = [
      sec('Patch geometry', [
        item('Width W', fmt(r.W * mm, 2), 'mm', sq ? 'W = L (square)' : 'W = c/(2fᵣ)·√(2/(εᵣ+1))'),
        item('Length L', fmt(r.L * mm, 2), 'mm', 'L = c/(2fᵣ√εᵣₑff) − 2ΔL'),
        item('Eff. permittivity εᵣₑff', fmt(r.ereff, 4), '', 'Hammerstad, at width W'),
        item('Length extension ΔL', fmt(r.dL * mm, 4), 'mm', 'fringing, each edge'),
        item('Effective length Lₑff', fmt(r.Leff * mm, 2), 'mm', 'L + 2ΔL'),
        item('W / λ₀ · L / λ₀', fmt(r.W / r.lam, 4) + ' · ' + fmt(r.L / r.lam, 4), '', 'electrical size'),
        item('Min. ground plane Lg × Wg', fmt((r.L + 6 * h) * mm, 1) + ' × ' + fmt((r.W + 6 * h) * mm, 1), 'mm', 'L + 6h, W + 6h'),
        item('Resonant fᵣ (check)', fmt(r.frCheck / 1e9, 4), 'GHz', 'c / (2Lₑff√εᵣₑff)')
      ]),
      sec('Conductance & impedance', [
        item('Rad. conductance G₁', fmt(r.G1 * 1e3, 4), 'mS', 'single slot (numerical)'),
        item('Mutual conductance G₁₂', fmt(r.G12 * 1e3, 4), 'mS', 'slot coupling, J₀ (numerical)'),
        item('Edge resistance Rᵢₙ(0)', fmt(r.Rin, 1), 'Ω', '1 / [2(G₁ + G₁₂)]'),
        item('Edge resistance, no coupling', fmt(r.Rrad, 1), 'Ω', '1 / (2G₁)')
      ])
    ];
    var k0 = r.k0, Xp = 0, W0 = microstripWidth(Z0, v.er, h), gap = (C0 / Math.sqrt(2 * r.ereff)) * 4.65e-12 / v.fr;
    var eeLine = ereffOf(v.er, h, W0), s11Z, Rf = ok ? Z0 : r.Rin, f0 = r.frCheck / 1e9, fd = {};
    if (feed === 'coax') {
      var k = k0 * Math.sqrt(v.er), r0 = v.dprobe * 1e-3 / 2;
      Xp = (ETA0 * k0 * h / (2 * PI)) * (Math.log(2 / (k * r0)) - EULER);
      sections.push(sec('Coaxial probe feed', [
        item('Probe position y₀ from edge', ok ? fmt(y0 * mm, 2) : 'N/A', 'mm', 'Rᵢₙ(0)·cos²(πy₀/L) = Z₀'),
        item('y₀ from centre (L/2 − y₀)', ok ? fmt((r.L / 2 - y0) * mm, 2) : 'N/A', 'mm', 'on the centre line x = W/2'),
        item('Probe reactance Xₚ', fmt(Xp, 1), 'Ω', '(η₀k₀h/2π)[ln(2/(kr₀)) − γ]'),
        item('Probe position as fraction', ok ? fmt(y0 / r.L, 4) : 'N/A', '× L', 'y₀ / L')
      ]));
      var base = resonatorZ(Rf, r.Q, f0);
      s11Z = function (f) { var z = base(f); return [z[0], z[1] + Xp * f / f0]; };
      out.ok = ok ? Z0 + ' Ω match: probe at y₀ = ' + fmt(y0 * mm, 2) + ' mm from the radiating edge, on the centre line (' + fmt((r.L / 2 - y0) * mm, 2) + ' mm from centre)' : null;
      fd = { y0: y0 };
    } else if (feed === 'inset') {
      sections.push(sec('Inset microstrip-line feed', [
        item('Inset depth y₀ from edge', ok ? fmt(y0 * mm, 2) : 'N/A', 'mm', 'Rᵢₙ(0)·cos²(πy₀/L) = Z₀'),
        item('Inset depth, cos⁴ model', isFinite(y04) ? fmt(y04 * mm, 2) : 'N/A', 'mm', 'Rᵢₙ(0)·cos⁴(πy₀/L) = Z₀'),
        item('Feed line width W₀', fmt(W0 * mm, 3), 'mm', 'microstrip synthesis for Z₀'),
        item('Notch gap g (each side)', fmt(gap * mm, 3), 'mm', 'c/√(2εᵣₑff) · 4.65e-12 / f[GHz]'),
        item('Notch width W₀ + 2g', fmt((W0 + 2 * gap) * mm, 3), 'mm', 'cut width in the patch'),
        item('Feed line εₑff · λg/4', fmt(eeLine, 3) + ' · ' + fmt(r.lam / Math.sqrt(eeLine) / 4 * mm, 2), 'mm', 'line on the same substrate')
      ]));
      s11Z = resonatorZ(Rf, r.Q, f0);
      out.ok = ok ? Z0 + ' Ω match: notch ' + fmt(y0 * mm, 2) + ' mm deep and ' + fmt((W0 + 2 * gap) * mm, 2) + ' mm wide; feed line ' + fmt(W0 * mm, 2) + ' mm wide' : null;
      if (ok && W0 + 2 * gap >= r.W) out.warnings.push('The notch is wider than the patch — use a thinner line or a lower εᵣ.');
      fd = { y0: y0, W0: W0, gap: gap };
    } else {
      var Zt = Math.sqrt(Z0 * r.Rin), Wt = microstripWidth(Zt, v.er, h), eet = ereffOf(v.er, h, Wt), lq = r.lam / Math.sqrt(eet) / 4;
      sections.push(sec('Edge feed with quarter-wave transformer', [
        item('Transformer impedance Z_T', fmt(Zt, 1), 'Ω', '√(Z₀ · Rᵢₙ(0))'),
        item('Transformer width W_T', fmt(Wt * mm, 3), 'mm', 'microstrip synthesis for Z_T'),
        item('Transformer length λg/4', fmt(lq * mm, 2), 'mm', 'λ₀ / (4√εₑff,T)'),
        item('Transformer εₑff', fmt(eet, 3), '', 'line of width W_T'),
        item('Feed line width W₀', fmt(W0 * mm, 3), 'mm', 'microstrip synthesis for Z₀'),
        item('Feed line εₑff', fmt(eeLine, 3), '', 'line of width W₀')
      ]));
      var load = resonatorZ(r.Rin, r.Q, f0);
      s11Z = function (f) {
        var ZL = load(f), t = Math.tan(PI / 2 * f / f0);
        var num = cadd(ZL, [0, Zt * t]), den = cadd([Zt, 0], cmul([0, t], ZL));
        var z = cdiv(num, den); return [Zt * z[0], Zt * z[1]];
      };
      out.ok = Z0 + ' Ω match: λ/4 line of ' + fmt(Zt, 1) + ' Ω, ' + fmt(Wt * mm, 2) + ' mm wide and ' + fmt(lq * mm, 2) + ' mm long, at the centre of the radiating edge';
      if (Wt < 0.1e-3) out.warnings.push('The transformer line is narrower than 0.1 mm, which is hard to etch. Use an inset or coax feed instead.');
      fd = { Wt: Wt, lq: lq, W0: W0 };
      ok = true;
    }
    sections.push(performanceSection(r));
    if (!ok) out.bad = 'Rᵢₙ (' + r.Rin.toFixed(0) + ' Ω) < Z₀ (' + Z0 + ' Ω) — no feed position gives this match.';
    if (r.hl > 0.1) out.warnings.push('h/λ₀ = ' + r.hl.toFixed(3) + ' > 0.1 — thick substrate; the model is less accurate.');
    if (r.W / h < 1) out.warnings.push('W/h < 1 — outside the range of the εᵣₑff formula.');
    var notes = [];
    if (sq) notes.push('Square patch: W = L, so the TM₀₁ mode resonates at the same frequency as TM₁₀. Keep the feed exactly on the centre line so only TM₁₀ is excited and the antenna stays linearly polarized. Rᵢₙ is higher and the bandwidth narrower than for the optimum-width rectangle.');
    if (feed === 'inset') notes.push('Inset feed: the notch shifts the resonance slightly down. The cos² depth is the textbook value; the cos⁴ depth is often closer for notched patches. Start between them and tune.');
    if (feed === 'coax') notes.push('Coax probe: the probe adds a series inductive reactance Xₚ, which moves the best match slightly below fᵣ.');
    if (feed === 'edge') notes.push('Edge feed: the λ/4 transformer matches Rᵢₙ(0) to Z₀ at fᵣ only; the S₁₁ plot includes its frequency dependence.');
    out.note = notes.join(' ');
    out.sections = sections;
    out.diagram = rectPatchSVG(r, feed, fd, v.er);
    out.eqs = PATCH_EQS.concat(feed === 'coax' ? [['y₀', 'Rᵢₙ(y₀) = Rᵢₙ(0) · cos²(πy₀/L)', 'Probe position for a Z₀ match'], ['Xₚ', 'Xₚ = (η₀k₀h / 2π) · [ln(2 / (k r₀)) − 0.5772], k = k₀√εᵣ', 'Probe reactance, r₀ = d/2']]
      : feed === 'inset' ? [['y₀', 'Rᵢₙ(y₀) = Rᵢₙ(0) · cos²(πy₀/L)  (or cos⁴)', 'Inset depth for a Z₀ match'], ['W₀', 'Wheeler/Hammerstad microstrip synthesis', 'Feed-line width for Z₀'], ['g', 'g = c/√(2εᵣₑff) · 4.65×10⁻¹² / f[GHz]', 'Empirical notch gap (Matin & Sayeed)']]
      : [['Z_T', 'Z_T = √(Z₀ Rᵢₙ(0)), length λg/4', 'Quarter-wave transformer'], ['Zᵢₙ(f)', 'Zᵢₙ = Z_T (Z_L + jZ_T tanβl)/(Z_T + jZ_L tanβl), βl = (π/2)(f/f₀)', 'Transformer response used for S₁₁']]);
    out.s11 = { eff: r.eff, f0: f0, span: Math.max(0.04, Math.min(0.5, 5 * r.BWq)), Z: s11Z, Z0: Z0, note: 'Resonator model: total Q, resistance at the feed point' + (feed === 'coax' ? ' and probe reactance' : feed === 'edge' ? ' and the λ/4 transformer' : '') };
    out.pattern = {
      P: function (th, ph) { return rectPatchPower(th, ph, r.W, r.Leff, h, k0); }, hemi: true, cuts: PATCH_CUTS,
      decor: patchDecor(r.L, r.W), peak: dB10(r.gain), dir: r.D0, label: 'Peak gain ' + fmt(dB10(r.gain), 2) + ' dBi · D₀ ' + fmt(dB10(r.D0), 2) + ' dBi',
      note: 'Two-slot model over an infinite ground plane, so nothing radiates below it. A finite ground adds back radiation.'
    };
    out.patternAt = function (fG) { var kf = 2 * PI * fG * 1e9 / C0; return { P: function (th, ph) { return rectPatchPower(th, ph, r.W, r.Leff, h, kf); } }; };
    out.fields = function (fG) { return rectPatchFields(r, h, fG, f0, out.s11, feed, fd); };
    out.geom = (function () {
      var L = r.L * mm, W = r.W * mm, H = v.hh, sp = out.s11.span, g = { name: out.tag + ', ' + v.fr + ' GHz', f0: f0, fa: f0 * (1 - sp), fb: f0 * (1 + sp), z0: Z0, parts: [], port: null, cad: true };
      var x0 = -L / 2 - 3 * H, x1 = L / 2 + 3 * H, yw = W / 2 + 3 * H;
      if (feed === 'coax') {
        g.parts.push({ kind: 'rect', name: 'patch', x0: -L / 2, x1: L / 2, y0: -W / 2, y1: W / 2, z: H });
        if (ok) { var xp = -L / 2 + y0 * mm; g.port = { p1: [xp, 0, 0], p2: [xp, 0, H] }; g.probe = [xp, 0, v.dprobe / 2]; }
        g.note = 'Coax feed: the port is a discrete (lumped) port from the ground to the patch at the probe position.';
      } else if (feed === 'inset') {
        var lf = r.lam / Math.sqrt(eeLine) / 4 * mm, w0 = W0 * mm, gp = gap * mm, d = isFinite(y0) ? y0 * mm : 0;
        x0 = Math.min(x0, -L / 2 - lf);
        g.parts.push({ kind: 'rect', name: 'patch', x0: -L / 2, x1: L / 2, y0: -W / 2, y1: W / 2, z: H, notch: d > 0 ? { x0: -L / 2, x1: -L / 2 + d, y0: -w0 / 2 - gp, y1: w0 / 2 + gp } : null });
        g.parts.push({ kind: 'rect', name: 'feedline', x0: x0, x1: -L / 2 + d, y0: -w0 / 2, y1: w0 / 2, z: H });
        g.port = { p1: [x0, 0, 0], p2: [x0, 0, H] }; g.portWidth = w0;
        g.note = 'Inset feed: the port sits at the start of the feed line on the substrate edge. A waveguide port there is more accurate.';
      } else {
        var lqm = fd.lq * mm, ll = Math.max(3 * H, lqm / 2), wt = fd.Wt * mm, w0e = fd.W0 * mm;
        x0 = -L / 2 - lqm - ll;
        g.parts.push({ kind: 'rect', name: 'patch', x0: -L / 2, x1: L / 2, y0: -W / 2, y1: W / 2, z: H });
        g.parts.push({ kind: 'rect', name: 'transformer', x0: -L / 2 - lqm, x1: -L / 2, y0: -wt / 2, y1: wt / 2, z: H });
        g.parts.push({ kind: 'rect', name: 'feedline', x0: x0, x1: -L / 2 - lqm, y0: -w0e / 2, y1: w0e / 2, z: H });
        g.port = { p1: [x0, 0, 0], p2: [x0, 0, H] }; g.portWidth = w0e;
        g.note = 'Edge feed: the port sits at the start of the 50 Ω line on the substrate edge.';
      }
      g.sub = { er: v.er, tand: v.tand || 0, h: H, x0: x0, x1: x1, y0: -yw, y1: yw };
      g.ground = { x0: x0, x1: x1, y0: -yw, y1: yw };
      return finishGeom(g);
    })();
    return out;
  }
});

/* Field monitor for a rectangular patch: TM₁₀ cavity mode, edge voltage set by the accepted power. */
function patchOutline(L, W, cx, cy) { return { pts: [[cx - L / 2, cy - W / 2], [cx + L / 2, cy - W / 2], [cx + L / 2, cy + W / 2], [cx - L / 2, cy + W / 2]], closed: true }; }
function rectPatchFields(r, h, fG, f0, s11, feed, fd) {
  var p = portAt(fG), x = r.Q * (fG / f0 - f0 / fG), w = 2 * PI * fG * 1e9;
  var V = cscale(cexpj(-Math.atan(x)), Math.sqrt(2 * p.Pacc * r.Rin));
  var L = r.L, W = r.W, m = 0.18 * Math.max(L, W), ol = [patchOutline(L, W, 0, 0)];
  if (feed === 'coax' && isFinite(fd.y0)) ol.push({ pts: [[-L / 2 + fd.y0, 0]], dot: 4.5 });
  if (feed === 'inset' && isFinite(fd.y0)) { var nw = fd.W0 / 2 + fd.gap; ol.push({ pts: [[-L / 2 - m, -fd.W0 / 2], [-L / 2 + fd.y0, -fd.W0 / 2], [-L / 2 + fd.y0, fd.W0 / 2], [-L / 2 - m, fd.W0 / 2]], stroke: 'rgba(15,23,42,.6)' }, { pts: [[-L / 2, -nw], [-L / 2 + fd.y0, -nw], [-L / 2 + fd.y0, nw], [-L / 2, nw]], dash: [4, 3], stroke: 'rgba(15,23,42,.6)' }); }
  if (feed === 'edge') ol.push({ pts: [[-L / 2 - m, -fd.Wt / 2], [-L / 2, -fd.Wt / 2], [-L / 2, fd.Wt / 2], [-L / 2 - m, fd.Wt / 2]], stroke: 'rgba(15,23,42,.6)' });
  function cav(u, v) { return rectCavity(V, L, W, h, w, u, v, 0, 0, false); }
  return {
    model: 'Cavity model, dominant TM₁₀ mode (E_z under the patch, H tangential, J_s = n̂ × H on the patch)',
    note: 'Fringing fields outside the patch edges and the feed discontinuity (probe, notch) are not modelled.',
    info: [['Edge voltage |V₀|', fmt(cabs(V), 2), 'V'], ['Mode detuning Q(f/f₀ − f₀/f)', fmt(x, 3), '']],
    planes: [{
      name: 'Top view, patch plane (x along L, y along W)', ul: 'x', vl: 'y', ext: [-L / 2 - m, L / 2 + m, -W / 2 - m, W / 2 + m], q: ['E', 'H', 'J'],
      E: function (u, v) { var c = cav(u, v); return c && c.E; }, H: function (u, v) { var c = cav(u, v); return c && c.H; }, J: function (u, v) { var c = cav(u, v); return c && c.J; },
      outline: ol
    }]
  };
}

/* Top view of a rectangular patch with its feed (to scale). */
function rectPatchSVG(r, feed, fd, er, extra) {
  var Lmm = r.L * 1e3, Wmm = r.W * 1e3, maxL = 150, maxW = 104;
  var feedLen = feed === 'edge' ? (fd.lq * 1e3 + Lmm * 0.25) : 0;
  var s = Math.min(maxL / (Lmm + feedLen), maxW / Wmm);
  var pw = Lmm * s, ph = Wmm * s, x0 = 62 + (maxL - pw) / 2 + (feedLen * s) / 2, y0 = 30 + (maxW - ph) / 2, cy = y0 + ph / 2;
  var o = [];
  o.push('<rect x="4" y="18" width="232" height="128" rx="4" fill="' + SUBST.fill + '" stroke="' + SUBST.stroke + '" stroke-width=".8"/>');
  o.push('<rect x="' + x0 + '" y="' + y0 + '" width="' + pw + '" height="' + ph + '" rx="1.5" fill="' + COPPER.fill + '" stroke="' + COPPER.stroke + '" stroke-width="1.2"/>');
  var dep = isFinite(fd.y0) ? fd.y0 * 1e3 * s : 0;
  if (feed === 'inset' && isFinite(fd.y0)) {
    var lw = Math.max(fd.W0 * 1e3 * s, 1.2), gw = fd.gap * 1e3 * s, nw = lw + 2 * gw;
    o.push('<rect x="' + (x0 - 0.8) + '" y="' + (cy - nw / 2) + '" width="' + (dep + 0.8) + '" height="' + nw + '" fill="' + SUBST.fill + '" stroke="' + COPPER.stroke + '" stroke-width=".8"/>');
    o.push('<rect x="4" y="' + (cy - lw / 2) + '" width="' + (x0 - 4 + dep) + '" height="' + lw + '" fill="' + COPPER.fill + '" stroke="' + COPPER.stroke + '" stroke-width=".8"/>');
    o.push(svgText(8, cy - lw / 2 - 3, 'W₀ ' + (fd.W0 * 1e3).toFixed(2), { size: 8, fill: '#92400e' }));
  } else if (feed === 'edge') {
    var tw = Math.max(fd.Wt * 1e3 * s, 1), tl = fd.lq * 1e3 * s, fw = Math.max(fd.W0 * 1e3 * s, 1.2);
    o.push('<rect x="' + (x0 - tl) + '" y="' + (cy - tw / 2) + '" width="' + tl + '" height="' + tw + '" fill="' + COPPER.fill + '" stroke="' + COPPER.stroke + '" stroke-width=".8"/>');
    o.push('<rect x="4" y="' + (cy - fw / 2) + '" width="' + (x0 - tl - 4) + '" height="' + fw + '" fill="' + COPPER.fill + '" stroke="' + COPPER.stroke + '" stroke-width=".8"/>');
    o.push(svgText(x0 - tl / 2, cy - Math.max(tw, fw) / 2 - 4, 'λ/4', { size: 8.5, anchor: 'middle', fill: '#92400e' }));
  } else if (isFinite(fd.y0)) {
    var fx = x0 + dep;
    o.push('<line x1="' + fx + '" y1="' + y0 + '" x2="' + fx + '" y2="' + (y0 + ph) + '" stroke="' + COPPER.stroke + '" stroke-width=".7" stroke-dasharray="3,2"/>');
    o.push('<circle cx="' + fx + '" cy="' + cy + '" r="3.5" fill="#dc2626" stroke="#fff" stroke-width="1.2"/>');
    o.push(svgText(fx + 5, cy - 5, 'probe', { size: 8.5, fill: '#991b1b' }));
  }
  o.push('<line x1="' + x0 + '" y1="12" x2="' + (x0 + pw) + '" y2="12" stroke="#64748b" stroke-width=".7"/>');
  o.push(svgText(x0 + pw / 2, 9, 'L = ' + Lmm.toFixed(2) + ' mm', { size: 9, anchor: 'middle' }));
  var wx = x0 + pw + 8;
  o.push('<line x1="' + wx + '" y1="' + y0 + '" x2="' + wx + '" y2="' + (y0 + ph) + '" stroke="#64748b" stroke-width=".7"/>');
  o.push(svgText(wx + 5, cy, 'W = ' + Wmm.toFixed(2) + ' mm', { size: 9, anchor: 'middle', rot: 90 }));
  if (isFinite(fd.y0) && feed !== 'edge') {
    var by = y0 + ph + 8;
    o.push('<line x1="' + x0 + '" y1="' + by + '" x2="' + (x0 + dep) + '" y2="' + by + '" stroke="#b45309" stroke-width=".9"/>');
    o.push(svgText(x0, by + 10, 'y₀ = ' + (fd.y0 * 1e3).toFixed(2) + ' mm', { size: 8.5, fill: '#92400e' }));
  }
  o.push(svgText(232, 143, 'substrate εᵣ = ' + er, { size: 8, anchor: 'end', fill: '#3f7a5c' }));
  if (extra) o.push(extra);
  return svgWrap(240, 160, o.join(''), 'Top view of the patch');
}
