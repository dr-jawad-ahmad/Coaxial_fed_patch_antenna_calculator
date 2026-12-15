/* Linear and planar arrays of rectangular patches: element pattern × array factor. */
"use strict";

/* Symmetric Dolph–Chebyshev weights for N elements and side-lobe level sll (dB, positive). */
function chebyWeights(N, sll) {
  if (N < 3) return Array(N).fill(1);
  var R = Math.pow(10, sll / 20), x0 = Math.cosh(Math.acosh(R) / (N - 1)), M = Math.ceil(N / 2), c = (N - 1) / 2;
  function T(n, x) { return Math.abs(x) <= 1 ? Math.cos(n * Math.acos(x)) : Math.cosh(n * Math.acosh(Math.abs(x))) * (x < 0 && n % 2 ? -1 : 1); }
  var A = [], b = [];
  for (var j = 0; j < M; j++) {
    var psi = (j + 0.5) * PI / M, row = [];
    for (var i = 0; i < M; i++) {
      var m = i - c, mult = (N % 2 === 1 && i === M - 1) ? 1 : 2; // pair i with N-1-i
      row.push([mult * Math.cos(m * psi), 0]);
    }
    A.push(row); b.push([T(N - 1, x0 * Math.cos(psi / 2)), 0]);
  }
  var w = csolve(A, b).map(function (z) { return z[0]; }), full = [];
  for (var i2 = 0; i2 < N; i2++) full.push(w[Math.min(i2, N - 1 - i2)]);
  var mx = Math.max.apply(null, full);
  return full.map(function (x) { return x / mx; });
}
function arrayFactor1D(w, d, k, u) {   // u = sinθcosφ − u0 (or the y equivalent)
  var re = 0, im = 0, c = (w.length - 1) / 2;
  for (var n = 0; n < w.length; n++) { var p = k * (n - c) * d * u; re += w[n] * Math.cos(p); im += w[n] * Math.sin(p); }
  return re * re + im * im;
}

registerAntenna({
  id: 'array', name: 'Patch array (linear / planar)', group: 'Arrays',
  inputs: [
    { id: 'fr', label: 'Frequency f (GHz)', val: 28, step: 0.1, min: 0.01 }
  ].concat(substrateInputs(2.2, 0.254, 0.0009)).concat([
    { id: 'nx', label: 'Elements along x, Nₓ', val: 8, step: 1, min: 1 },
    { id: 'ny', label: 'Elements along y, N_y (1 = linear array)', val: 8, step: 1, min: 1 },
    { id: 'dx', label: 'Spacing dₓ (λ₀)', val: 0.5, step: 0.05, min: 0.05 },
    { id: 'dy', label: 'Spacing d_y (λ₀)', val: 0.5, step: 0.05, min: 0.05 },
    { id: 'th0', label: 'Beam steering θ₀ (deg)', val: 0, step: 1, min: 0, max: 89 },
    { id: 'ph0', label: 'Beam steering φ₀ (deg)', val: 0, step: 1 },
    { id: 'taper', type: 'seg', label: 'Amplitude taper', options: [['uni', 'Uniform'], ['cheb', 'Chebyshev']], val: 'uni' },
    { id: 'sll', label: 'Chebyshev side-lobe level (dB below peak)', val: 25, step: 1, min: 5, show: function (v) { return v.taper === 'cheb'; } }
  ]),
  compute: function (v) {
    var Nx = Math.round(v.nx), Ny = Math.round(v.ny);
    if (!(v.fr > 0) || !(v.er > 1) || !(v.hh > 0) || !(Nx >= 1) || !(Ny >= 1) || !(v.dx > 0) || !(v.dy > 0)) return { error: 'Enter positive values (εᵣ > 1, at least one element each way).' };
    if (Nx * Ny > 4096) return { error: 'Use at most 4096 elements.' };
    var f = v.fr * 1e9, h = v.hh * 1e-3, el = rectPatchDesign(f, v.er, h, v.tand || 0, 'rect');
    if (el.bad) return { error: 'Element: L ≤ 0 — reduce h or increase εᵣ.' };
    var lam = el.lam, k = el.k0, dx = v.dx * lam, dy = v.dy * lam, th0 = (v.th0 || 0) * PI / 180, ph0 = (v.ph0 || 0) * PI / 180;
    var cheb = v.taper === 'cheb';
    var wx = cheb ? chebyWeights(Nx, v.sll) : Array(Nx).fill(1), wy = cheb ? chebyWeights(Ny, v.sll) : Array(Ny).fill(1);
    var u0 = Math.sin(th0) * Math.cos(ph0), v0 = Math.sin(th0) * Math.sin(ph0);
    var P = function (th, ph) {
      var st = Math.sin(th), ax = arrayFactor1D(wx, dx, k, st * Math.cos(ph) - u0), ay = arrayFactor1D(wy, dy, k, st * Math.sin(ph) - v0);
      return rectPatchPower(th, ph, el.W, el.Leff, h, k) * ax * ay;
    };
    var PAF = function (th, ph) { var st = Math.sin(th); return arrayFactor1D(wx, dx, k, st * Math.cos(ph) - u0) * arrayFactor1D(wy, dy, k, st * Math.sin(ph) - v0); };
    var nT = Math.min(900, Math.max(180, 14 * Math.max(Nx, Ny))), nP = Math.min(1440, 2 * nT);
    var D = numDirectivity(P, true, nT, nP), Daf = numDirectivity(PAF, true, nT, nP);
    var G = D.D * el.eff;
    // taper efficiency and side-lobe level along the steering plane
    function taperEff(w) { var s = 0, s2 = 0; w.forEach(function (x) { s += x; s2 += x * x; }); return s * s / (w.length * s2); }
    var etaT = taperEff(wx) * taperEff(wy);
    var cutPh = ph0, vals = [], best = -1e9, ib = 0;
    for (var t = -90; t <= 90; t += 0.05) {
      var th = Math.abs(t) * PI / 180, ph = t < 0 ? cutPh + PI : cutPh, val = 10 * Math.log10(Math.max(P(th, ph), 1e-30));
      vals.push(val); if (val > best) { best = val; ib = vals.length - 1; }
    }
    var l = ib, r = ib;
    while (l > 0 && vals[l - 1] < vals[l]) l--;
    while (r < vals.length - 1 && vals[r + 1] < vals[r]) r++;
    var side = -1e9;
    for (var i = 0; i < vals.length; i++) if (i < l || i > r) side = Math.max(side, vals[i]);
    var sllMeas = side - best;
    var gx = 1 / (1 + Math.abs(Math.sin(th0) * Math.cos(ph0))), gy = 1 / (1 + Math.abs(Math.sin(th0) * Math.sin(ph0)));
    var warnings = [];
    if (v.dx > gx) warnings.push('dₓ = ' + v.dx + 'λ is above ' + gx.toFixed(3) + 'λ, so a grating lobe appears at this steering angle.');
    if (Ny > 1 && v.dy > gy) warnings.push('d_y = ' + v.dy + 'λ is above ' + gy.toFixed(3) + 'λ, so a grating lobe appears at this steering angle.');
    if (el.W > dy && Ny > 1) warnings.push('The patch width (' + fmt(el.W * 1e3, 2) + ' mm) is larger than d_y (' + fmt(dy * 1e3, 2) + ' mm): the elements overlap. Increase d_y or use a higher εᵣ.');
    if (el.L > dx && Nx > 1) warnings.push('The patch length (' + fmt(el.L * 1e3, 2) + ' mm) is larger than dₓ: the elements overlap.');
    var betaX = -k * dx * u0 * 180 / PI, betaY = -k * dy * v0 * 180 / PI, mm = 1e3;
    var s11 = { eff: el.eff, f0: el.frCheck / 1e9, span: Math.max(0.04, Math.min(0.5, 5 * el.BWq)), Z0: 50, Z: resonatorZ(50, el.Q, el.frCheck / 1e9), note: 'One isolated, matched element (mutual coupling and the feed network are not included)' };
    var out = {
      tag: (Ny === 1 || Nx === 1 ? 'Linear' : 'Planar') + ' patch array · ' + Nx + ' × ' + Ny + (cheb ? ' · Chebyshev ' + v.sll + ' dB' : ' · uniform'),
      warnings: warnings,
      sections: [
        sec('Array', [
          item('Elements', Nx + ' × ' + Ny + ' = ' + Nx * Ny, '', ''),
          item('Aperture size', fmt(Nx * dx * mm, 1) + ' × ' + fmt(Ny * dy * mm, 1), 'mm', 'N·d each way'),
          item('Spacing dₓ · d_y', fmt(dx * mm, 3) + ' · ' + fmt(dy * mm, 3), 'mm', 'λ₀ = ' + fmt(lam * mm, 3) + ' mm'),
          item('Phase step βₓ · β_y', fmt(betaX, 1) + ' · ' + fmt(betaY, 1), 'deg', 'β = −k d sinθ₀ (cosφ₀ | sinφ₀)'),
          item('Max. spacing, no grating lobe', fmt(gx, 3) + ' · ' + fmt(gy, 3), 'λ₀', 'd/λ < 1 / (1 + |sinθ₀ ·|)'),
          item('Taper efficiency', fmt(etaT * 100, 1), '%', '(Σw)² / (N Σw²)')
        ]),
        sec('Radiation', [
          item('Directivity (array)', fmt(dB10(D.D), 2), 'dBi', 'numerical, element × AF'),
          item('Gain (array)', fmt(dB10(G), 2), 'dBi', 'D × element efficiency, lossless feed'),
          item('Array-factor directivity', fmt(dB10(Daf.D), 2), 'dBi', 'isotropic elements, half space'),
          item('Beam direction θ, φ', fmt(D.thMax * 180 / PI, 1) + '°, ' + fmt(D.phMax * 180 / PI, 0) + '°', '', 'peak of the full pattern'),
          item('Side-lobe level (steering plane)', isFinite(sllMeas) && sllMeas < 0 ? fmt(sllMeas, 1) : 'none', 'dB', 'highest lobe outside the main beam'),
          item('Scan loss vs broadside', fmt(dB10(rectPatchPower(th0, ph0, el.W, el.Leff, h, k)), 2), 'dB', 'element pattern at θ₀')
        ]),
        sec('Element (rectangular patch)', [
          item('Patch W × L', fmt(el.W * mm, 3) + ' × ' + fmt(el.L * mm, 3), 'mm', 'designed at f'),
          item('Element gain', fmt(dB10(el.gain), 2), 'dBi', ''),
          item('Element efficiency', fmt(el.eff * 100, 1), '%', ''),
          item('Element bandwidth', fmt(el.BWq * 100, 2), '%', 'VSWR ≤ 2')
        ])
      ],
      ok: 'Main beam at θ = ' + fmt(D.thMax * 180 / PI, 1) + '°, φ = ' + fmt(D.phMax * 180 / PI, 0) + '°, gain ≈ ' + fmt(dB10(G), 1) + ' dBi',
      note: 'Pattern = patch element pattern × array factor. Mutual coupling, feed-network loss and edge effects are not included, so a real array has somewhat lower gain.' +
        (cheb ? ' Chebyshev weights (normalized): x = [' + wx.map(function (x) { return x.toFixed(3); }).join(', ') + ']' + (Ny > 1 ? ', y = [' + wy.map(function (x) { return x.toFixed(3); }).join(', ') + ']' : '') + '.' : ''),
      eqs: [
        ['AF', 'AF(θ,φ) = Σₘ Σₙ wₘ wₙ e^{jk[xₘ(sinθcosφ − sinθ₀cosφ₀) + yₙ(sinθsinφ − sinθ₀sinφ₀)]}', 'Planar array factor with progressive phase'],
        ['β', 'βₓ = −k dₓ sinθ₀ cosφ₀, β_y = −k d_y sinθ₀ sinφ₀', 'Element-to-element phase for steering'],
        ['Grating lobes', 'd/λ₀ < 1 / (1 + |sinθ₀|)', 'Spacing limit for no grating lobe'],
        ['Chebyshev', 'AF(ψ) = T_{N−1}(x₀ cos(ψ/2)), x₀ = cosh[acosh(R)/(N−1)], R = 10^{SLL/20}', 'Dolph–Chebyshev weights'],
        ['D', 'D = 4π U_max / ∫∫ U sinθ dθ dφ', 'Directivity by numerical integration over the upper half space'],
        ['G', 'G = D · e_element', 'Gain with the patch efficiency, feed network lossless'],
        ['Element', 'Rectangular patch: W, L, εᵣₑff, ΔL, two-slot pattern', 'See the rectangular patch page']
      ],
      s11: s11,
      pattern: {
        P: P, hemi: true, Pmax: D.Pmax, res: [90, 180],
        cuts: [{ name: 'Cut φ = ' + fmt(v.ph0 || 0, 0) + '° (steering plane)', short: 'steering plane', phi: ph0 }, (th0 > 0.01 ? { name: 'Cone θ = ' + fmt(v.th0, 0) + '° through the beam (vs φ)', short: 'cone through the beam', theta: th0 } : { name: 'Cut φ = ' + fmt((v.ph0 || 0) + 90, 0) + '°', short: 'orthogonal plane', phi: ph0 + PI / 2 })],
        peak: dB10(G), dir: D.D, label: 'Gain ≈ ' + fmt(dB10(G), 2) + ' dBi · D ' + fmt(dB10(D.D), 2) + ' dBi'
      }
    };
    // diagram: element grid
    var W = Nx * dx, H = Ny * dy, s = Math.min(200 / W, 130 / H), o = [];
    var ox = 120 - W * s / 2, oy = 82 - H * s / 2;
    o.push('<rect x="' + (ox - 4) + '" y="' + (oy - 4) + '" width="' + (W * s + 8) + '" height="' + (H * s + 8) + '" rx="3" fill="' + SUBST.fill + '" stroke="' + SUBST.stroke + '" stroke-width=".8"/>');
    if (Nx * Ny <= 1024) for (var m = 0; m < Nx; m++) for (var n = 0; n < Ny; n++) {
      var cx = ox + (m + 0.5) * dx * s, cy = oy + (n + 0.5) * dy * s, a = Math.max(0.25, wx[m] * wy[n]);
      o.push('<rect x="' + (cx - el.L * s / 2) + '" y="' + (cy - el.W * s / 2) + '" width="' + el.L * s + '" height="' + el.W * s + '" fill="' + COPPER.fill + '" fill-opacity="' + a + '" stroke="' + COPPER.stroke + '" stroke-width=".5"/>');
    }
    o.push(svgText(120, oy - 8, Nx + ' × ' + Ny + ', dₓ = ' + v.dx + 'λ, d_y = ' + v.dy + 'λ', { size: 9, anchor: 'middle' }));
    out.diagram = svgWrap(240, 165, o.join(''), 'Array layout');
    // steering phases are fixed at the design frequency, so the beam squints at other frequencies
    out.patternAt = function (fG) {
      var kf = 2 * PI * fG * 1e9 / C0, sq = k / kf;
      return { P: function (th, ph) { var st = Math.sin(th); return rectPatchPower(th, ph, el.W, el.Leff, h, kf) * arrayFactor1D(wx, dx, kf, st * Math.cos(ph) - u0 * sq) * arrayFactor1D(wy, dy, kf, st * Math.sin(ph) - v0 * sq); } };
    };
    out.geom = (function () {
      var H = v.hh, Lm = el.L * 1e3, Wm = el.W * 1e3, ex = Nx * dx * 1e3 / 2 + 3 * H, ey = Ny * dy * 1e3 / 2 + 3 * H, f0e = el.frCheck / 1e9, sp = s11.span, parts = [];
      for (var i = 0; i < Nx; i++) for (var j = 0; j < Ny; j++) {
        var cx = (i - (Nx - 1) / 2) * dx * 1e3, cy = (j - (Ny - 1) / 2) * dy * 1e3;
        parts.push({ kind: 'rect', name: 'patch_' + (i + 1) + '_' + (j + 1), x0: cx - Lm / 2, x1: cx + Lm / 2, y0: cy - Wm / 2, y1: cy + Wm / 2, z: H });
      }
      return finishGeom({ name: out.tag + ', ' + v.fr + ' GHz', f0: f0e, fa: f0e * (1 - sp), fb: f0e * (1 + sp), z0: 50, cad: Nx * Ny <= 256, parts: parts, port: null,
        sub: { er: v.er, tand: v.tand || 0, h: H, x0: -ex, x1: ex, y0: -ey, y1: ey }, ground: { x0: -ex, x1: ex, y0: -ey, y1: ey },
        note: 'Patches, substrate and ground only: the feed network and ports are not drawn. ' + (Nx * Ny > 256 ? 'CST and HFSS scripts are limited to 256 elements.' : 'Add a port to each element (with its weight and phase) in the simulator.') });
    })();
    out.fields = function (fG) {
      var f0e = el.frCheck / 1e9, p = portAt(fG), xq = el.Q * (fG / f0e - f0e / fG), w = 2 * PI * fG * 1e9, tot = 0, amp = [];
      for (var mm2 = 0; mm2 < Nx; mm2++) { amp.push([]); for (var nn = 0; nn < Ny; nn++) {
        var xm = (mm2 - (Nx - 1) / 2) * dx, yn = (nn - (Ny - 1) / 2) * dy, wgt = wx[mm2] * wy[nn];
        amp[mm2].push(cscale(cexpj(-k * (xm * u0 + yn * v0)), wgt)); tot += wgt * wgt;
      } }
      var Vel = cscale(cexpj(-Math.atan(xq)), Math.sqrt(2 * p.Pacc * el.Rin / tot));
      function cav(u, v) {
        var im = Math.round(u / dx + (Nx - 1) / 2), jn = Math.round(v / dy + (Ny - 1) / 2);
        if (im < 0 || jn < 0 || im >= Nx || jn >= Ny) return null;
        return rectCavity(cmul(Vel, amp[im][jn]), el.L, el.W, h, w, u, v, (im - (Nx - 1) / 2) * dx, (jn - (Ny - 1) / 2) * dy, false);
      }
      var ol = [], AW = Nx * dx, AH = Ny * dy, mg = 0.04 * Math.max(AW, AH);
      if (Nx * Ny <= 400) for (var a2 = 0; a2 < Nx; a2++) for (var b2 = 0; b2 < Ny; b2++) ol.push(patchOutline(el.L, el.W, (a2 - (Nx - 1) / 2) * dx, (b2 - (Ny - 1) / 2) * dy));
      return {
        model: 'Each element uses the TM₁₀ cavity field of the rectangular patch, scaled by its taper weight and steering phase',
        note: 'Total available power 1 W, split between the elements in proportion to their weight squared. Mutual coupling and the feed network are not modelled.',
        info: [['Edge voltage, strongest element', fmt(cabs(Vel), 3), 'V'], ['Elements', String(Nx * Ny), '']],
        planes: [{
          name: 'Top view, array plane', ul: 'x', vl: 'y', ext: [-AW / 2 - mg, AW / 2 + mg, -AH / 2 - mg, AH / 2 + mg], q: ['E', 'H', 'J'], res: Math.min(400, Math.max(160, 14 * Math.max(Nx, Ny))),
          E: function (u, v) { var c = cav(u, v); return c && c.E; }, H: function (u, v) { var c = cav(u, v); return c && c.H; }, J: function (u, v) { var c = cav(u, v); return c && c.J; },
          outline: ol
        }]
      };
    };
    out.diagramTitle = 'Array layout — top view (to scale; shade = amplitude)';
    return out;
  }
});
