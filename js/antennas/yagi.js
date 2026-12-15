/* Yagi-Uda: induced-EMF solution of N coupled thin dipoles (self and mutual impedances). */
"use strict";

function yagiSolve(lens, xs, a, k) {
  var N = lens.length, Z = [];
  for (var m = 0; m < N; m++) {
    Z.push([]);
    for (var n = 0; n < N; n++) {
      if (m === n) { var z = dipoleZin(lens[m], a, k); Z[m].push([z[0], z[1]]); }
      else if (n < m) Z[m].push(Z[n][m]);
      else Z[m].push(mutualZ(lens[m], lens[n], Math.abs(xs[m] - xs[n]), k));
    }
  }
  return Z;
}

registerAntenna({
  id: 'yagi', name: 'Yagi-Uda', group: 'High gain',
  inputs: [
    { id: 'f', label: 'Frequency f (GHz)', val: 0.3, step: 0.01, min: 0.001 },
    { id: 'dl', label: 'Element diameter d (λ)', val: 0.0085, step: 0.0005, min: 0.0001 },
    { id: 'lr', label: 'Reflector length (λ)', val: 0.482, step: 0.001, min: 0.3, max: 0.7 },
    { id: 'sr', label: 'Reflector spacing (λ)', val: 0.2, step: 0.01, min: 0.05 },
    { id: 'ld', label: 'Driven element length (λ)', val: 0.47, step: 0.001, min: 0.3, max: 0.7 },
    { id: 'nd', label: 'Number of directors', val: 3, step: 1, min: 0, max: 30 },
    { id: 'ldir', label: 'Director length (λ)', val: 0.428, step: 0.001, min: 0.3, max: 0.6 },
    { id: 'sd', label: 'Director spacing (λ)', val: 0.2, step: 0.01, min: 0.05 },
    { id: 'z0', label: 'Reference impedance Z₀ (Ω)', val: 50, step: 1, min: 1 }
  ],
  compute: function (v) {
    var nd = Math.round(v.nd);
    if (!(v.f > 0) || !(v.dl > 0) || !(v.lr > 0) || !(v.ld > 0) || !(v.sr > 0) || !(nd >= 0) || !(v.z0 > 0) || (nd > 0 && !(v.ldir > 0 && v.sd > 0))) return { error: 'Enter positive values.' };
    var f = v.f * 1e9, lam = C0 / f, k = 2 * PI / lam, a = v.dl * lam / 2, mm = 1e3;
    var lens = [v.lr * lam, v.ld * lam], xs = [-v.sr * lam, 0];
    for (var i = 1; i <= nd; i++) { lens.push(v.ldir * lam); xs.push(i * v.sd * lam); }
    var N = lens.length;
    function solveAt(kk) {
      var Z = yagiSolve(lens, xs, a, kk), V = lens.map(function (_, j) { return [j === 1 ? 1 : 0, 0]; });
      var I = csolve(Z, V); return { I: I, Zin: cdiv([1, 0], I[1]) };
    }
    var sol = solveAt(k), I = sol.I, Zin = sol.Zin;
    var E = function (th, ph) {
      var st = Math.sin(th), re = 0, im = 0, u = k * st * Math.cos(ph);
      for (var j = 0; j < N; j++) {
        var e = dipoleField(th, lens[j], k), c = Math.cos(u * xs[j]), s = Math.sin(u * xs[j]);
        re += e * (I[j][0] * c - I[j][1] * s); im += e * (I[j][0] * s + I[j][1] * c);
      }
      return re * re + im * im;
    };
    var D = numDirectivity(E, false, 180, 360);
    var fwd = E(PI / 2, 0), back = E(PI / 2, PI), fb = 10 * Math.log10(fwd / Math.max(back, 1e-30));
    var gam = cdiv([Zin[0] - v.z0, Zin[1]], [Zin[0] + v.z0, Zin[1]]), s11 = 10 * Math.log10(cabs2(gam));
    var boom = (xs[N - 1] - xs[0]);
    var out = {
      tag: 'Yagi-Uda · ' + N + ' elements · boom ' + fmt(boom / lam, 2) + ' λ', warnings: [],
      sections: [
        sec('Performance (induced-EMF solution)', [
          item('Gain (lossless)', fmt(dB10(D.D), 2), 'dBi', fmt(dB10(D.D) - 2.15, 2) + ' dBd'),
          item('Front-to-back ratio', fmt(fb, 1), 'dB', 'φ = 0° vs 180° at θ = 90°'),
          item('Input impedance Zᵢₙ', fmt(Zin[0], 1) + (Zin[1] >= 0 ? ' + j' : ' − j') + fmt(Math.abs(Zin[1]), 1), 'Ω', 'driven element'),
          item('S₁₁ at f (Z₀ = ' + v.z0 + ' Ω)', fmt(s11, 2), 'dB', 'no matching network'),
          item('Beam direction', fmt(D.thMax * 180 / PI, 0) + '°, ' + fmt(D.phMax * 180 / PI, 0) + '°', '', 'θ, φ (should be 90°, 0°)'),
          item('Boom length', fmt(boom * mm, 1), 'mm', fmt(boom / lam, 3) + ' λ')
        ]),
        sec('Element lengths and positions', [
          item('Reflector', fmt(lens[0] * mm, 1), 'mm', 'at x = ' + fmt(xs[0] * mm, 1) + ' mm'),
          item('Driven element', fmt(lens[1] * mm, 1), 'mm', 'at x = 0'),
          item('Directors (each)', nd ? fmt(lens[2] * mm, 1) : '—', 'mm', nd ? 'spaced ' + fmt(v.sd * lam * mm, 1) + ' mm' : ''),
          item('Element diameter', fmt(2 * a * mm, 2), 'mm', fmt(v.dl, 4) + ' λ'),
          item('Wavelength λ', fmt(lam * mm, 1), 'mm', '')
        ]),
        sec('Element currents (relative to the driven element)', I.map(function (c, j) {
          var r = cdiv(c, I[1]);
          return item(j === 0 ? 'Reflector' : j === 1 ? 'Driven' : 'Director ' + (j - 1), fmt(Math.sqrt(cabs2(r)), 3) + ' ∠ ' + fmt(Math.atan2(r[1], r[0]) * 180 / PI, 0) + '°', '', '');
        }))
      ],
      ok: 'Gain ' + fmt(dB10(D.D), 2) + ' dBi (' + fmt(dB10(D.D) - 2.15, 2) + ' dBd), F/B ' + fmt(fb, 1) + ' dB, Zᵢₙ ≈ ' + fmt(Zin[0], 0) + (Zin[1] >= 0 ? ' + j' : ' − j') + fmt(Math.abs(Zin[1]), 0) + ' Ω',
      note: 'The currents on all elements are solved together from their self and mutual impedances (sinusoidal current on each wire), then the pattern is the sum of the element fields. This is the classic induced-EMF Yagi analysis; it is accurate for thin elements. Defaults follow the 0.8 λ-boom design of the standard optimized tables (reflector 0.482 λ, directors about 0.428 λ, spacing 0.2 λ, d = 0.0085 λ). A gamma or hairpin match is normally used to bring Zᵢₙ to 50 Ω.',
      eqs: [
        ['[Z][I] = [V]', 'Z_mn: self (induced-EMF closed form) and mutual impedances; V = 1 on the driven element, 0 on parasitics', 'Coupled-element solution'],
        ['Z₂₁', 'Z₂₁ = jη/(4π sin(kh₁) sin(kh₂)) ∫ [e^{−jkR₁}/R₁ + e^{−jkR₂}/R₂ − 2cos(kh₁)e^{−jkr}/r] sin k(h₂ − |z|) dz', 'Mutual impedance of parallel dipoles (numerical)'],
        ['Zᵢₙ', 'Zᵢₙ = 1 / I_driven', 'Driven-element input impedance'],
        ['Pattern', 'E(θ,φ) ∝ Σₙ Iₙ F(θ, lₙ) e^{jk xₙ sinθ cosφ}, F = [cos(kl/2·cosθ) − cos(kl/2)] / [sinθ sin(kl/2)]', 'Sum of the element fields'],
        ['D', 'D = 4π U_max / ∫∫ U sinθ dθ dφ', 'Directivity by numerical integration'],
        ['dBd', 'G(dBd) = G(dBi) − 2.15', 'Gain over a half-wave dipole']
      ].concat(WIRE_EQS.slice(1, 4)),
      s11: {
        f0: v.f, span: 0.12, Z0: v.z0, points: 121, eff: 1, effNote: 'lossless elements assumed',
        Z: function (fG) { var s = solveAt(2 * PI * fG * 1e9 / C0); return s.Zin; },
        note: 'Driven-element impedance from the full coupled solution at each frequency'
      },
      pattern: {
        P: E, hemi: false, Pmax: D.Pmax, res: [72, 144],
        cuts: [{ name: 'E-plane (φ = 0°, x-z)', short: 'E-plane', phi: 0 }, { name: 'H-plane (θ = 90°, x-y)', short: 'H-plane', theta: PI / 2 }],
        decor: (function () { var mx = Math.max(Math.abs(xs[0]), xs[N - 1]) || 1, q = []; for (var j = 0; j < N; j++) { var x = 0.8 * xs[j] / mx, hz = 0.35 * lens[j] / lens[1]; q.push({ pts: [[x, 0, -hz], [x, 0, hz]], line: 2.5, stroke: j === 1 ? '#dc2626' : '#b45309', front: true }); } q.push({ pts: [[0.8 * xs[0] / mx, 0, 0], [0.8 * xs[N - 1] / mx, 0, 0]], line: 1.5, stroke: '#64748b', front: true }); return q; })(),
        peak: dB10(D.D), dir: D.D, label: 'Gain ' + fmt(dB10(D.D), 2) + ' dBi · beam along +x'
      }
    };
    if (fb < 5) out.warnings.push('Low front-to-back ratio: check the reflector length and spacing.');
    if (D.phMax > PI / 2 && D.phMax < 3 * PI / 2) out.warnings.push('The main beam points backward (toward the reflector). Shorten the directors or lengthen the reflector.');
    // diagram
    var o = [], span = boom || lam * 0.3, s = 190 / span, x0 = 25 - xs[0] * s, sy = 120 / (lens[0]);
    o.push('<line x1="' + (x0 + xs[0] * s) + '" y1="82" x2="' + (x0 + xs[N - 1] * s) + '" y2="82" stroke="#94a3b8" stroke-width="3"/>');
    for (var j = 0; j < N; j++) {
      var X = x0 + xs[j] * s, h2 = lens[j] * sy / 2;
      o.push('<line x1="' + X + '" y1="' + (82 - h2) + '" x2="' + X + '" y2="' + (82 + h2) + '" stroke="' + (j === 1 ? '#dc2626' : COPPER.stroke) + '" stroke-width="3" stroke-linecap="round"/>');
    }
    o.push(svgText(x0 + xs[0] * s, 158, 'R', { size: 9, anchor: 'middle' }));
    o.push(svgText(x0, 158, 'DE', { size: 9, anchor: 'middle', fill: '#991b1b' }));
    if (nd) o.push(svgText(x0 + xs[N - 1] * s, 158, 'D' + nd, { size: 9, anchor: 'middle' }));
    o.push(svgText(232, 12, 'beam →', { size: 9, anchor: 'end', fill: '#1d4ed8' }));
    out.diagram = svgWrap(240, 162, o.join(''), 'Yagi-Uda layout');
    function patt(Ic, kk) {
      return function (th, ph) {
        var u = kk * Math.sin(th) * Math.cos(ph), re = 0, im = 0;
        for (var j = 0; j < N; j++) {
          var e = dipoleField(th, lens[j], kk), c = Math.cos(u * xs[j]), s = Math.sin(u * xs[j]);
          re += e * (Ic[j][0] * c - Ic[j][1] * s); im += e * (Ic[j][0] * s + Ic[j][1] * c);
        }
        return re * re + im * im;
      };
    }
    out.patternAt = function (fG) { var kf = 2 * PI * fG * 1e9 / C0; return { P: patt(solveAt(kf).I, kf) }; };
    out.geom = (function () {
      var A = a * mm, gp = Math.max(4 * A, lens[1] * mm / 200), parts = [];
      for (var j = 0; j < N; j++) {
        var x = xs[j] * mm, hl = lens[j] / 2 * mm, nm = j === 0 ? 'reflector' : j === 1 ? 'driven' : 'director_' + (j - 1);
        if (j === 1) parts.push({ kind: 'cylz', name: 'driven_lower', cx: x, cy: 0, r: A, z0: -hl, z1: -gp / 2 }, { kind: 'cylz', name: 'driven_upper', cx: x, cy: 0, r: A, z0: gp / 2, z1: hl });
        else parts.push({ kind: 'cylz', name: nm, cx: x, cy: 0, r: A, z0: -hl, z1: hl });
      }
      return finishGeom({ name: out.tag + ', ' + v.f + ' GHz', f0: v.f, fa: v.f * 0.88, fb: v.f * 1.12, z0: v.z0, cad: true, sub: null, ground: null, parts: parts, portWidth: 2 * A,
        port: { p1: [0, 0, -gp / 2], p2: [0, 0, gp / 2] }, note: 'Elements along z, boom along x (the boom is not drawn). The driven element has a ' + fmt(gp, 2) + ' mm gap with a discrete port.' });
    })();
    out.fields = function (fG) {
      var kf = 2 * PI * fG * 1e9 / C0, lamf = C0 / (fG * 1e9), sol = solveAt(kf), Pacc = portAt(fG).Pacc;
      var sc = Math.sqrt(2 * Pacc / (cabs2(sol.I[1]) * Math.max(sol.Zin[0], 1e-9)));
      var Ims = sol.I.map(function (c, j) { return cscale(c, sc / Math.sin(kf * lens[j] / 2)); });
      var zmax = Math.max.apply(null, lens) / 2 + 0.25 * lamf, ext = [xs[0] - 0.35 * lamf, xs[N - 1] + 0.35 * lamf, -zmax, zmax];
      function ep(u, v, which) {
        var Ex = [0, 0], Ez = [0, 0], Hy = [0, 0];
        for (var j = 0; j < N; j++) {
          var dxj = u - xs[j], rho = Math.abs(dxj); if (rho < a && Math.abs(v) <= lens[j] / 2) return null;
          var f = dipoleNearField(Ims[j], lens[j] / 2, kf, Math.max(rho, a), v), sg = dxj >= 0 ? 1 : -1;
          Ex = cadd(Ex, cscale(f.Erho, sg)); Ez = cadd(Ez, f.Ez); Hy = cadd(Hy, cscale(f.Hphi, sg));
        }
        return which === 'E' ? [Ex, Ez, [0, 0]] : [[0, 0], [0, 0], Hy];
      }
      function hp(u, v, which) {
        var Ex = [0, 0], Ey = [0, 0], Ez = [0, 0], Hx = [0, 0], Hy = [0, 0];
        for (var j = 0; j < N; j++) {
          var dxj = u - xs[j], rho = Math.hypot(dxj, v); if (rho < a) return null;
          var f = dipoleNearField(Ims[j], lens[j] / 2, kf, rho, 0), c = dxj / rho, s = v / rho;
          Ex = cadd(Ex, cscale(f.Erho, c)); Ey = cadd(Ey, cscale(f.Erho, s)); Ez = cadd(Ez, f.Ez);
          Hx = cadd(Hx, cscale(f.Hphi, -s)); Hy = cadd(Hy, cscale(f.Hphi, c));
        }
        return which === 'E' ? [Ex, Ey, Ez] : [Hx, Hy, [0, 0]];
      }
      var wires = [], ol = [], dots = [];
      for (var j = 0; j < N; j++) {
        var pts = [], Jv = [], hl = lens[j] / 2;
        for (var i = 0; i <= 60; i++) { var z = -hl + 2 * hl * i / 60; pts.push([xs[j], z]); Jv.push(cscale(Ims[j], Math.sin(kf * (hl - Math.abs(z))) / (2 * PI * a))); }
        wires.push({ pts: pts, I: Jv, width: 2 * a });
        ol.push({ pts: [[xs[j], -hl], [xs[j], hl]], stroke: j === 1 ? 'rgba(220,38,38,.9)' : 'rgba(15,23,42,.8)', width: 2 });
        dots.push({ pts: [[xs[j], 0]], dot: 3, fill: j === 1 ? '#dc2626' : '#b45309' });
      }
      return {
        model: 'Closed-form fields of the sinusoidal current on every element, with the element currents from the coupled [Z][I] = [V] solution at this frequency',
        note: 'Close to the wires the field follows the 1/ρ singularity, so the auto scale uses the 99th percentile. The beam points along +x.',
        info: [['Driven current |I|', fmt(Math.sqrt(cabs2(sol.I[1])) * sc * 1e3, 2), 'mA']],
        planes: [
          { name: 'E-plane (x-z, plane of the elements)', ul: 'x', vl: 'z', ext: ext, q: ['E', 'H', 'J'], res: 190,
            E: function (u, v) { return ep(u, v, 'E'); }, H: function (u, v) { return ep(u, v, 'H'); }, Jwire: wires, outline: ol },
          { name: 'H-plane (x-y, through the feed)', ul: 'x', vl: 'y', ext: [ext[0], ext[1], -zmax, zmax], q: ['E', 'H'], res: 190,
            E: function (u, v) { return hp(u, v, 'E'); }, H: function (u, v) { return hp(u, v, 'H'); }, outline: dots }
        ]
      };
    };
    out.diagramTitle = 'Layout — side view (to scale)';
    return out;
  }
});
