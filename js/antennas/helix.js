/* Axial-mode helix (Kraus design formulas, Hansen–Woodyard array model for the pattern). */
"use strict";

registerAntenna({
  id: 'helix', name: 'Helix (axial mode)', group: 'Wire antennas',
  inputs: [
    { id: 'f', label: 'Frequency f (GHz)', val: 1.575, step: 0.01, min: 0.001 },
    { id: 'n', label: 'Number of turns N', val: 10, step: 1, min: 1 },
    { id: 'cl', label: 'Circumference C (λ)', val: 1.0, step: 0.01, min: 0.5, max: 1.6 },
    { id: 'alpha', label: 'Pitch angle α (deg)', val: 13, step: 0.5, min: 5, max: 30 },
    { id: 'dw', label: 'Wire diameter (mm)', val: 2, step: 0.1, min: 0.01 },
    { id: 'z0', label: 'Reference impedance Z₀ (Ω)', val: 50, step: 1, min: 1 }
  ],
  compute: function (v) {
    var N = Math.round(v.n);
    if (!(v.f > 0) || !(N >= 1) || !(v.cl > 0) || !(v.alpha > 0) || !(v.z0 > 0)) return { error: 'Enter positive values.' };
    var f = v.f * 1e9, lam = C0 / f, k = 2 * PI / lam, C = v.cl * lam, al = v.alpha * PI / 180;
    var S = C * Math.tan(al), L0 = Math.sqrt(S * S + C * C), D = C / PI, mm = 1e3;
    var Dk = 15 * N * Math.pow(C / lam, 2) * (S / lam);
    var nsl = N * S / lam, hp = 52 / ((C / lam) * Math.sqrt(nsl)), fn = 115 / ((C / lam) * Math.sqrt(nsl));
    var AR = (2 * N + 1) / (2 * N), Rin = 140 * C / lam;
    var p = (L0 / lam) / (S / lam + (2 * N + 1) / (2 * N));
    var Pp = function (th) {
      var psi = k * (S * Math.cos(th) - L0 / p), s = Math.sin(psi / 2), af = Math.abs(s) < 1e-9 ? N : Math.sin(N * psi / 2) / s;
      var e = Math.sin(PI / (2 * N)) * Math.cos(th) * af; return e * e;
    };
    var Dn = numDirectivity(function (th) { return Pp(th); }, false, 720, 4);
    var w = [];
    if (v.cl < 0.75 || v.cl > 1.333) w.push('C = ' + v.cl + ' λ is outside 0.75–1.33 λ, where the axial mode and Kraus formulas hold.');
    if (v.alpha < 12 || v.alpha > 14) w.push('Kraus formulas assume a pitch angle of 12°–14°.');
    if (N < 3) w.push('Use at least 3 turns for a clean axial mode.');
    var out = {
      tag: 'Axial-mode helix · ' + N + ' turns · C = ' + v.cl + ' λ', warnings: w,
      sections: [
        sec('Geometry', [
          item('Helix diameter D', fmt(D * mm, 2), 'mm', 'C / π'),
          item('Circumference C', fmt(C * mm, 2), 'mm', fmt(v.cl, 3) + ' λ'),
          item('Turn spacing S', fmt(S * mm, 2), 'mm', 'C tan α = ' + fmt(S / lam, 3) + ' λ'),
          item('Axial length NS', fmt(N * S * mm, 1), 'mm', fmt(nsl, 3) + ' λ'),
          item('Wire length per turn L₀', fmt(L0 * mm, 2), 'mm', '√(S² + C²)'),
          item('Total wire length', fmt(N * L0 * mm, 0), 'mm', 'N L₀'),
          item('Min. ground plane diameter', fmt(0.5 * lam * mm, 0), 'mm', '≥ λ/2 (larger is better)'),
          item('Wire diameter', fmt(v.dw, 2), 'mm', '')
        ]),
        sec('Radiation (Kraus)', [
          item('Directivity D₀', fmt(dB10(Dk), 2), 'dBic', '15 N C² S / λ³ = ' + fmt(Dk, 1)),
          item('Directivity, numerical', fmt(dB10(Dn.D), 2), 'dBic', 'from the array-model pattern'),
          item('Half-power beamwidth', fmt(hp, 1), 'deg', '52 λ^{3/2} / (C √(NS))'),
          item('First-null beamwidth', fmt(fn, 1), 'deg', '115 λ^{3/2} / (C √(NS))'),
          item('Axial ratio (on axis)', fmt(AR, 3) + ' (' + fmt(20 * Math.log10(AR), 2) + ' dB)', '', '(2N + 1) / (2N)'),
          item('Phase velocity p = v/c', fmt(p, 4), '', 'Hansen–Woodyard condition')
        ]),
        sec('Impedance', [
          item('Input resistance', fmt(Rin, 1), 'Ω', '≈ 140 C/λ (±20%)'),
          item('Mismatch to Z₀', fmt(20 * Math.log10(Math.abs((Rin - v.z0) / (Rin + v.z0))), 1), 'dB', 'S₁₁ without matching'),
          item('Matching section Z_T', fmt(Math.sqrt(Rin * v.z0), 1), 'Ω', 'λ/4 transformer √(R Z₀)')
        ])
      ],
      ok: 'Gain ≈ ' + fmt(dB10(Dk), 1) + ' dBic, circular polarization (sense follows the winding: right-hand winding → RHCP).',
      note: 'Kraus formulas are empirical fits for 12° < α < 14°, 3/4 < C/λ < 4/3 and N > 3. The 3D pattern uses the Hansen–Woodyard array model of N turns with a cosθ element pattern.',
      eqs: [
        ['S, L₀', 'S = C tan α, L₀ = √(S² + C²)', 'Turn spacing and wire per turn'],
        ['D₀', 'D₀ ≈ 15 N C² S / λ³', 'Directivity (Kraus)'],
        ['HPBW', 'HPBW ≈ 52 λ^{3/2} / (C √(NS)) deg', 'Half-power beamwidth'],
        ['FNBW', 'FNBW ≈ 115 λ^{3/2} / (C √(NS)) deg', 'First-null beamwidth'],
        ['AR', 'AR = (2N + 1) / (2N)', 'Axial ratio on axis'],
        ['Rᵢₙ', 'Rᵢₙ ≈ 140 C/λ Ω', 'Input resistance, axial feed'],
        ['p', 'p = (L₀/λ) / [S/λ + (2N+1)/(2N)]', 'Relative phase velocity (Hansen–Woodyard)'],
        ['Pattern', 'E ∝ sin(π/2N) cosθ · sin(Nψ/2)/sin(ψ/2), ψ = k(S cosθ − L₀/p)', 'Array of N turns']
      ],
      s11: { eff: 1, effNote: 'lossless wire assumed', f0: v.f, span: 0.25, Z0: v.z0, Z: function (fG) { return [140 * C * fG * 1e9 / C0, 0]; }, note: 'Resistive model Rᵢₙ ≈ 140 C/λ; a matching section is normally used' },
      pattern: {
        P: function (th) { return Pp(th); }, hemi: false, Pmax: Dn.Pmax, res: [90, 72],
        cuts: [{ name: 'Elevation, φ = 0°', short: 'elevation', phi: 0 }, { name: 'Elevation, φ = 90°', short: 'φ = 90°', phi: PI / 2 }],
        decor: [{ pts: (function () { var q = [], tot = Math.min(N, 30); for (var i = 0; i <= tot * 24; i++) { var t = 2 * PI * i / 24; q.push([0.12 * Math.cos(t), 0.12 * Math.sin(t), -0.6 + 0.6 * i / (tot * 24)]); } return q; })(), line: 1.6, stroke: '#b45309', front: true }],
        peak: dB10(Dk), dir: Dk, unit: 'dBic', label: 'D ≈ ' + fmt(dB10(Dk), 2) + ' dBic (Kraus) · beam along +z'
      }
    };
    // diagram: side view of the coil
    var o = [], turns = Math.min(N, 24), Lpx = 170, sx = Lpx / turns, r = 26;
    o.push('<rect x="22" y="30" width="6" height="104" fill="#cbd5e1" stroke="#94a3b8"/>');
    var path = 'M 28 82';
    for (var i = 0; i <= turns * 24; i++) { var t = 2 * PI * i / 24, x = 28 + sx * i / 24, y = 82 - r * Math.sin(t); path += ' L ' + x.toFixed(1) + ' ' + y.toFixed(1); }
    o.push('<path d="' + path + '" fill="none" stroke="' + COPPER.stroke + '" stroke-width="2"/>');
    o.push(svgText(120, 20, N + ' turns, D = ' + fmt(D * mm, 1) + ' mm, S = ' + fmt(S * mm, 1) + ' mm', { size: 9.5, anchor: 'middle' }));
    o.push(svgText(25, 150, 'ground', { size: 8.5, anchor: 'middle', fill: '#64748b' }));
    o.push(svgText(215, 150, 'beam →', { size: 9, anchor: 'end', fill: '#1d4ed8' }));
    out.diagram = svgWrap(240, 160, o.join(''), 'Helix side view');
    function pAt(fG) { var lf = C0 / (fG * 1e9); return (L0 / lf) / (S / lf + (2 * N + 1) / (2 * N)); }
    out.patternAt = function (fG) {
      var kf = 2 * PI * fG * 1e9 / C0, pf = pAt(fG);
      return { P: function (th) { var psi = kf * (S * Math.cos(th) - L0 / pf), s2 = Math.sin(psi / 2), af = Math.abs(s2) < 1e-9 ? N : Math.sin(N * psi / 2) / s2, e = Math.sin(PI / (2 * N)) * Math.cos(th) * af; return e * e; } };
    };
    out.geom = (function () {
      var pts = [], per = 36, r = D / 2 * mm, gs = 0.5 * lam * mm;
      for (var i = 0; i <= N * per; i++) { var t = i / per; pts.push([r * Math.cos(2 * PI * t), r * Math.sin(2 * PI * t), S * mm * t]); }
      return finishGeom({ name: out.tag + ', ' + v.f + ' GHz', f0: v.f, fa: v.f * 0.8, fb: v.f * 1.2, z0: v.z0, cad: false, sub: null, port: null,
        ground: { x0: -gs, x1: gs, y0: -gs, y1: gs }, parts: [{ kind: 'line3d', name: 'helix', pts: pts }],
        note: 'DXF only: the helix is a 3D centre-line curve (sweep a ' + fmt(v.dw, 2) + ' mm circle along it in your CAD tool). The ground square is 1 λ wide.' });
    })();
    out.fields = function (fG) {
      var kf = 2 * PI * fG * 1e9 / C0, lf = C0 / (fG * 1e9), pf = pAt(fG), Rf = 140 * C / lf, I0 = Math.sqrt(2 * portAt(fG).Pacc / Rf);
      var per = Math.max(12, Math.min(24, Math.floor(720 / N))), ns = N * per, pts = [], Is = [], proj = [], Jv = [], aw = v.dw * 1e-3 / 2, rr = D / 2;
      for (var i = 0; i <= ns; i++) {
        var t = i / per, pt = [rr * Math.cos(2 * PI * t), rr * Math.sin(2 * PI * t), S * t];
        pts.push(pt); proj.push([pt[0], pt[2]]);
        var sArc = L0 * t, cur = cscale(cexpj(-kf * sArc / pf), I0);
        Jv.push(cscale(cur, 1 / (2 * PI * aw)));
        if (i < ns) Is.push(cscale(cexpj(-kf * L0 * (i + 0.5) / per / pf), I0));
      }
      var X = rr + 0.35 * lf, Z = N * S + 0.35 * lf;
      function fxz(u, w) { return pathField(pts, Is, [u, 0, w], kf, true); }
      function fxy(u, w) { return pathField(pts, Is, [u, w, N * S / 2], kf, true); }
      return {
        model: 'Kraus travelling-wave current on the helix (uniform amplitude, phase velocity p·c from the Hansen–Woodyard condition) over an infinite ground plane, field summed from short current elements',
        note: 'The real current decays along the first turn and has a small reflected wave at the end, so treat this map as qualitative. The pattern plot uses the array model.',
        info: [['Feed current |I₀|', fmt(I0 * 1e3, 2), 'mA'], ['Phase velocity p = v/c', fmt(pf, 4), ''], ['Rᵢₙ ≈ 140 C/λ', fmt(Rf, 1), 'Ω']],
        planes: [
          { name: 'Side view, x-z plane through the axis', ul: 'x', vl: 'z', ext: [-X, X, 0, Z], q: ['E', 'H', 'J'], res: 110,
            E: function (u, w) { var r = fxz(u, w); return [r.E[0], r.E[2], r.E[1]]; }, H: function (u, w) { var r = fxz(u, w); return [r.H[0], r.H[2], r.H[1]]; },
            Jwire: [{ pts: proj, I: Jv, width: 2 * aw }], outline: [{ pts: [[-X, 0], [X, 0]], stroke: '#475569', width: 4 }, { pts: proj, stroke: 'rgba(15,23,42,.5)', width: 1 }] },
          { name: 'Cross-section x-y at mid height', ul: 'x', vl: 'y', ext: [-X, X, -X, X], q: ['E', 'H'], res: 110,
            E: function (u, w) { return fxy(u, w).E; }, H: function (u, w) { return fxy(u, w).H; },
            outline: [{ pts: (function () { var q = []; for (var j = 0; j <= 48; j++) q.push([rr * Math.cos(2 * PI * j / 48), rr * Math.sin(2 * PI * j / 48)]); return q; })(), stroke: 'rgba(15,23,42,.6)', dash: [4, 3] }] }
        ]
      };
    };
    out.diagramTitle = 'Geometry — side view' + (N > 24 ? ' (first 24 turns)' : '');
    return out;
  }
});
