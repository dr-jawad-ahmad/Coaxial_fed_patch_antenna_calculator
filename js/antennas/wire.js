/* Thin-wire antennas: dipole, monopole over a ground plane, and the electrically small loop. */
"use strict";

function surfR(fHz) { return Math.sqrt(2 * PI * fHz * MU0 / (2 * SIG_CU)); }
/* Ohmic loss of a dipole, referred to its base current. */
function dipoleLoss(l, b, fHz) {
  var k = 2 * PI * fHz / C0, s = Math.sin(k * l / 2);
  return surfR(fHz) / (2 * PI * b) * (l / 2 - Math.sin(k * l) / (2 * k)) / (s * s);
}
function resonantDipoleLength(a, lam) {
  var k = 2 * PI / lam, lo = 0.40 * lam, hi = 0.50 * lam;
  for (var i = 0; i < 60; i++) { var m = (lo + hi) / 2; if (dipoleZin(m, a, k)[1] > 0) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
var WIRE_EQS = [
  ['Current', 'I(z) = Iₘ sin[k(l/2 − |z|)]', 'Sinusoidal current on a thin wire'],
  ['Rᵣ (at Iₘ)', 'Rᵣ = η/2π {γ + ln(kl) − Ci(kl) + ½ sin(kl)[Si(2kl) − 2Si(kl)] + ½ cos(kl)[γ + ln(kl/2) + Ci(2kl) − 2Ci(kl)]}', 'Induced-EMF radiation resistance'],
  ['Xₘ', 'Xₘ = η/4π {2Si(kl) + cos(kl)[2Si(kl) − Si(2kl)] − sin(kl)[2Ci(kl) − Ci(2kl) − Ci(2ka²/l)]}', 'Induced-EMF reactance'],
  ['Zᵢₙ', 'Zᵢₙ = (Rᵣ + jXₘ) / sin²(kl/2)', 'Referred to the feed point'],
  ['R_L', 'R_L = R_s/(2πb) · [l/2 − sin(kl)/(2k)] / sin²(kl/2), R_s = √(ωμ₀/2σ)', 'Copper loss'],
  ['Pattern', 'E_θ ∝ [cos(kl/2 · cosθ) − cos(kl/2)] / sinθ', 'Far field'],
  ['D', 'D = 4π U_max / ∫∫ U sinθ dθ dφ', 'Directivity by numerical integration']
];

function wireAntenna(mono) {
  return {
    id: mono ? 'monopole' : 'dipole', name: mono ? 'Monopole' : 'Dipole', group: 'Wire antennas',
    inputs: [
      { id: 'f', label: 'Frequency f (GHz)', val: mono ? 0.9 : 0.3, step: 0.01, min: 0.001 },
      { id: 'mode', type: 'seg', label: mono ? 'Height' : 'Length', options: [['res', 'Resonant'], ['half', mono ? 'λ/4' : 'λ/2'], ['custom', 'Custom']], val: 'res' },
      { id: 'lr', label: mono ? 'Height h (λ)' : 'Length l (λ)', val: mono ? 0.25 : 0.5, step: 0.01, min: 0.01, max: mono ? 0.95 : 1.9, show: function (v) { return v.mode === 'custom'; } },
      { id: 'dw', label: 'Wire diameter (mm)', val: mono ? 2 : 2, step: 0.1, min: 0.001 },
      { id: 'z0', label: 'Reference impedance Z₀ (Ω)', val: 50, step: 1, min: 1 }
    ],
    compute: function (v) {
      if (!(v.f > 0) || !(v.dw > 0) || !(v.z0 > 0)) return { error: 'Enter positive values.' };
      var f = v.f * 1e9, lam = C0 / f, k = 2 * PI / lam, a = v.dw * 1e-3 / 2, mm = 1e3;
      if (a > lam / 20) return { error: 'The wire is too thick for the thin-wire model (diameter above λ/10).' };
      var l = v.mode === 'res' ? resonantDipoleLength(a, lam) : v.mode === 'half' ? lam / 2 : (mono ? 2 : 1) * v.lr * lam;
      if (!(l > 0)) return { error: 'Enter a positive length.' };
      if (Math.abs(Math.sin(k * l / 2)) < 0.02) return { error: 'The length is a whole number of wavelengths, where the feed current is zero and Zᵢₙ is infinite.' };
      var fac = mono ? 0.5 : 1, Z = dipoleZin(l, a, k), RL = dipoleLoss(l, a, f) * fac;
      var Rin = Z[0] * fac + RL, Xin = Z[1] * fac, Rr = Z[0] * fac, eff = Rr / (Rr + RL);
      var P = function (th) { var e = dipoleField(th, l, k); return e * e; };
      var D = numDirectivity(function (th) { return P(th); }, mono, 360, 4);
      var gam = cdiv([Rin - v.z0, Xin], [Rin + v.z0, Xin]), s11 = 10 * Math.log10(cabs2(gam));
      var len = l * fac;
      var out = {
        tag: (mono ? 'Monopole over a ground plane' : 'Centre-fed dipole') + ' · ' + fmt(len / lam, 4) + ' λ',
        warnings: [],
        sections: [
          sec('Geometry', [
            item(mono ? 'Height h' : 'Length l', fmt(len * mm, 2), 'mm', fmt(len / lam, 4) + ' λ'),
            item('Wavelength λ', fmt(lam * mm, 2), 'mm', 'c / f'),
            item('Wire diameter', fmt(2 * a * mm, 3), 'mm', 'l/d = ' + fmt(l / (2 * a), 0)),
            mono ? item('Equivalent dipole length 2h', fmt(l * mm, 2), 'mm', 'image theory') : item('Each arm', fmt(l / 2 * mm, 2), 'mm', '')
          ].concat(v.mode === 'res' ? [item('Shortening vs ' + (mono ? 'λ/4' : 'λ/2'), fmt((1 - l / (lam / 2)) * 100, 2), '%', 'length where Xᵢₙ = 0')] : [])),
          sec('Input impedance', [
            item('Input resistance Rᵢₙ', fmt(Rin, 2), 'Ω', 'radiation + copper loss'),
            item('Input reactance Xᵢₙ', fmt(Xin, 2), 'Ω', 'induced-EMF'),
            item('Radiation resistance', fmt(Rr, 2), 'Ω', 'at the feed'),
            item('Loss resistance R_L', fmt(RL, 4), 'Ω', 'copper'),
            item('S₁₁ at f (Z₀ = ' + v.z0 + ' Ω)', fmt(s11, 2), 'dB', ''),
            item('VSWR', fmt((1 + Math.sqrt(cabs2(gam))) / (1 - Math.sqrt(cabs2(gam))), 2), '', '')
          ]),
          sec('Radiation', [
            item('Directivity', fmt(dB10(D.D), 2), 'dBi', fmt(D.D, 3) + ' (numerical)'),
            item('Gain', fmt(dB10(D.D * eff), 2), 'dBi', 'includes copper loss'),
            item('Radiation efficiency', fmt(eff * 100, 2), '%', 'Rᵣ / (Rᵣ + R_L)'),
            item('Max. effective area', fmt(D.D * eff * lam * lam / (4 * PI) * 1e4, 2), 'cm²', 'Gλ²/4π')
          ])
        ],
        ok: (mono ? 'Height' : 'Length') + ' ' + fmt(len * mm, 2) + ' mm, Zᵢₙ = ' + fmt(Rin, 1) + (Xin >= 0 ? ' + j' : ' − j') + fmt(Math.abs(Xin), 1) + ' Ω',
        note: (mono ? 'Over a perfect, infinite ground plane the monopole is half of a dipole: half the impedance and twice the directivity. A finite ground tilts the beam upward. ' : '') +
          'Induced-EMF method with a sinusoidal current. It is very accurate for thin wires near half-wave resonance; the resonant length shrinks as the wire gets thicker.',
        eqs: WIRE_EQS.concat(mono ? [['Monopole', 'Z_mono = Z_dipole(2h) / 2, D_mono = 2 D_dipole', 'Image theory over a perfect ground']] : []),
        s11: {
          f0: v.f, span: 0.3, Z0: v.z0, points: 301,
          eff: function (fG) { var kk = 2 * PI * fG * 1e9 / C0, r = dipoleZin(l, a, kk)[0], rl = dipoleLoss(l, a, fG * 1e9); return r / (r + rl); },
          Z: function (fG) { var kk = 2 * PI * fG * 1e9 / C0, z = dipoleZin(l, a, kk); return [z[0] * fac + dipoleLoss(l, a, fG * 1e9) * fac, z[1] * fac]; },
          note: 'Induced-EMF impedance of the fixed wire length, swept in frequency'
        },
        pattern: {
          P: function (th) { return P(th); }, hemi: mono, Pmax: D.Pmax,
          cuts: [{ name: 'Elevation, φ = 0° (E-plane)', short: 'E-plane', phi: 0 }, { name: 'Azimuth, θ = 90° (H-plane)', short: 'H-plane', theta: PI / 2 - (mono ? 0.0001 : 0) }],
          decor: [{ pts: [[0, 0, mono ? 0 : -0.5], [0, 0, 0.5]], line: 3, stroke: '#b45309', front: true }],
          peak: dB10(D.D * eff), dir: D.D, label: 'Gain ' + fmt(dB10(D.D * eff), 2) + ' dBi · D ' + fmt(dB10(D.D), 2) + ' dBi',
          note: mono ? 'Over an infinite ground plane.' : 'The wire lies along z.'
        }
      };
      if (l / (2 * a) < 50) out.warnings.push('l/d < 50: the wire is thick for the thin-wire model; expect a few percent error.');
      // diagram
      var o = [], H = 130, s = H / (mono ? len : l), xc = 120;
      if (mono) {
        o.push('<rect x="40" y="140" width="160" height="6" fill="#cbd5e1" stroke="#94a3b8"/>');
        o.push('<line x1="' + xc + '" y1="140" x2="' + xc + '" y2="' + (140 - len * s) + '" stroke="' + COPPER.stroke + '" stroke-width="4" stroke-linecap="round"/>');
        o.push(svgText(xc + 10, 140 - len * s / 2, 'h = ' + fmt(len * mm, 1) + ' mm', { size: 10 }));
        o.push(svgText(120, 158, 'ground plane', { size: 9, anchor: 'middle', fill: '#64748b' }));
      } else {
        o.push('<line x1="' + xc + '" y1="12" x2="' + xc + '" y2="' + (77 - 3) + '" stroke="' + COPPER.stroke + '" stroke-width="4" stroke-linecap="round"/>');
        o.push('<line x1="' + xc + '" y1="' + (77 + 3) + '" x2="' + xc + '" y2="142" stroke="' + COPPER.stroke + '" stroke-width="4" stroke-linecap="round"/>');
        o.push('<circle cx="' + xc + '" cy="77" r="3" fill="#dc2626"/>');
        o.push(svgText(xc + 10, 80, 'feed', { size: 9, fill: '#991b1b' }));
        o.push(svgText(xc - 10, 77, 'l = ' + fmt(l * mm, 1) + ' mm', { size: 10, anchor: 'middle', rot: -90 }));
      }
      out.diagram = svgWrap(240, 162, o.join(''), mono ? 'Monopole' : 'Dipole');
      out.patternAt = function (fG) { var kf = 2 * PI * fG * 1e9 / C0; return { P: function (th) { var e = dipoleField(th, l, kf); return e * e; } }; };
      out.fields = function (fG) { return dipoleFields(fG, l, a, mono); };
      out.geom = (function () {
        var A = a * mm, hl = l / 2 * mm, gp = Math.max(4 * A, l * mm / 200), lamm = lam * mm, g = { name: out.tag + ', ' + v.f + ' GHz', f0: v.f, fa: v.f * 0.7, fb: v.f * 1.3, z0: v.z0, cad: true, sub: null, portWidth: 2 * A };
        if (mono) {
          g.ground = { x0: -lamm / 2, x1: lamm / 2, y0: -lamm / 2, y1: lamm / 2 };
          g.parts = [{ kind: 'cylz', name: 'monopole', cx: 0, cy: 0, r: A, z0: gp, z1: hl }];
          g.port = { p1: [0, 0, 0], p2: [0, 0, gp] };
          g.note = 'The ground plane is drawn 1 λ square; the calculator assumes an infinite ground, so expect a small upward beam tilt.';
        } else {
          g.ground = null;
          g.parts = [{ kind: 'cylz', name: 'arm_lower', cx: 0, cy: 0, r: A, z0: -hl, z1: -gp / 2 }, { kind: 'cylz', name: 'arm_upper', cx: 0, cy: 0, r: A, z0: gp / 2, z1: hl }];
          g.port = { p1: [0, 0, -gp / 2], p2: [0, 0, gp / 2] };
          g.note = 'The feed gap is ' + fmt(gp, 2) + ' mm with a discrete (lumped) port across it.';
        }
        return finishGeom(g);
      })();
      out.diagramTitle = 'Geometry — side view (not to scale)';
      return out;
    }
  };
}
registerAntenna(wireAntenna(false));
registerAntenna(wireAntenna(true));

registerAntenna({
  id: 'loop', name: 'Small loop', group: 'Wire antennas',
  inputs: [
    { id: 'f', label: 'Frequency f (GHz)', val: 0.1, step: 0.01, min: 0.0001 },
    { id: 'ra', label: 'Loop radius a (mm)', val: 40, step: 1, min: 0.01 },
    { id: 'rb', label: 'Wire radius b (mm)', val: 1, step: 0.1, min: 0.001 },
    { id: 'n', label: 'Number of turns N', val: 1, step: 1, min: 1 },
    { id: 'z0', label: 'Matched to Z₀ (Ω)', val: 50, step: 1, min: 1 }
  ],
  compute: function (v) {
    if (!(v.f > 0) || !(v.ra > 0) || !(v.rb > 0) || !(v.n >= 1) || !(v.z0 > 0)) return { error: 'Enter positive values.' };
    var f = v.f * 1e9, lam = C0 / f, a = v.ra * 1e-3, b = v.rb * 1e-3, N = Math.round(v.n), Cc = 2 * PI * a;
    if (b >= a) return { error: 'The wire radius must be smaller than the loop radius.' };
    function parts(fHz) {
      var l = C0 / fHz, Rr = 20 * PI * PI * Math.pow(Cc / l, 4) * N * N, RL = N * a / b * surfR(fHz);
      var Lind = MU0 * a * N * N * (Math.log(8 * a / b) - 2);
      return { Rr: Rr, RL: RL, L: Lind, X: 2 * PI * fHz * Lind };
    }
    var p = parts(f), R = p.Rr + p.RL, eff = p.Rr / R, D = 1.5, Q = p.X / R, Ctune = 1 / (Math.pow(2 * PI * f, 2) * p.L);
    var out = {
      tag: 'Small loop · ' + N + ' turn' + (N > 1 ? 's' : '') + ' · C = ' + fmt(Cc / lam, 4) + ' λ',
      warnings: [],
      sections: [
        sec('Geometry', [
          item('Circumference C', fmt(Cc * 1e3, 2), 'mm', fmt(Cc / lam, 4) + ' λ'),
          item('Loop radius a', fmt(a * 1e3, 2), 'mm', ''),
          item('Wavelength λ', fmt(lam * 1e3, 1), 'mm', ''),
          item('Area per turn', fmt(PI * a * a * 1e4, 2), 'cm²', 'πa²')
        ]),
        sec('Impedance', [
          item('Radiation resistance Rᵣ', p.Rr < 0.01 ? p.Rr.toExponential(3) : fmt(p.Rr, 4), 'Ω', '20π²(C/λ)⁴ N²'),
          item('Loss resistance R_L', fmt(p.RL, 4), 'Ω', 'N (a/b) R_s (no proximity effect)'),
          item('Inductance L', fmt(p.L * 1e9, 2), 'nH', 'μ₀aN²[ln(8a/b) − 2]'),
          item('Reactance X_L', fmt(p.X, 2), 'Ω', 'ωL'),
          item('Tuning capacitor', fmt(Ctune * 1e12, 2), 'pF', '1 / (ω²L), in series'),
          item('Transformer ratio', '1 : ' + fmt(Math.sqrt(v.z0 / R), 2), '', '√(Z₀ / R) to match Z₀')
        ]),
        sec('Radiation', [
          item('Directivity', fmt(dB10(D), 2), 'dBi', '1.5 (small loop)'),
          item('Radiation efficiency', eff < 0.001 ? (eff * 100).toExponential(2) : fmt(eff * 100, 2), '%', 'Rᵣ / (Rᵣ + R_L)'),
          item('Gain', fmt(dB10(D * eff), 2), 'dBi', ''),
          item('Q (tuned)', fmt(Q, 1), '', 'X_L / (Rᵣ + R_L)'),
          item('Bandwidth (VSWR ≤ 2)', fmt(100 / (Math.SQRT2 * Q), 3), '%', '1 / (√2 Q)')
        ])
      ],
      ok: 'Resonate with ' + fmt(Ctune * 1e12, 2) + ' pF and match ' + fmt(R, 3) + ' Ω up to ' + v.z0 + ' Ω',
      note: 'Small-loop (magnetic dipole) formulas, valid for C below about λ/10. Efficiency rises quickly with loop size and with more turns (Rᵣ grows as N², R_L as N). The S₁₁ plot assumes the loop is tuned with the series capacitor and matched with an ideal transformer at f.',
      eqs: [
        ['Rᵣ', 'Rᵣ = 20π² (C/λ)⁴ N²  (= 31 171 N² (S/λ²)²)', 'Radiation resistance of a small loop'],
        ['R_L', 'R_L = N (a/b) R_s, R_s = √(ωμ₀/2σ)', 'Ohmic loss (skin effect, no proximity effect)'],
        ['L', 'L = μ₀ a N² [ln(8a/b) − 2]', 'Inductance of a circular loop'],
        ['D', 'D = 3/2', 'Directivity of a magnetic dipole'],
        ['Pattern', 'E_φ ∝ sinθ', 'Loop in the x-y plane'],
        ['S₁₁ model', 'Z(f) = (Z₀/R(f₀)) · [Rᵣ(f) + R_L(f) + j(ωL − 1/(ωC))]', 'Tuned with C, ideal transformer to Z₀']
      ],
      s11: {
        eff: function (fG) { var q = parts(fG * 1e9); return q.Rr / (q.Rr + q.RL); },
        f0: v.f, span: Math.max(0.002, Math.min(0.3, 4 / (Math.SQRT2 * Q))), Z0: v.z0,
        Z: function (fG) { var q = parts(fG * 1e9), w = 2 * PI * fG * 1e9, n = v.z0 / R; return [n * (q.Rr + q.RL), n * (w * q.L - 1 / (w * Ctune))]; },
        note: 'Tuned with a series capacitor and matched with an ideal transformer at f'
      },
      pattern: {
        P: function (th) { var s = Math.sin(th); return s * s; }, hemi: false, Pmax: 1,
        cuts: [{ name: 'Elevation, φ = 0°', short: 'elevation', phi: 0 }, { name: 'Azimuth, θ = 90°', short: 'azimuth', theta: PI / 2 }],
        decor: [{ pts: (function () { var q = []; for (var i = 0; i <= 32; i++) { var t = 2 * PI * i / 32; q.push([0.25 * Math.cos(t), 0.25 * Math.sin(t), 0]); } return q; })(), line: 3, stroke: '#b45309', front: true }],
        peak: dB10(D * eff), dir: D, label: 'Gain ' + fmt(dB10(D * eff), 2) + ' dBi · D 1.76 dBi', note: 'The loop lies in the x-y plane.'
      }
    };
    if (Cc / lam > 0.1) out.warnings.push('C = ' + (Cc / lam).toFixed(3) + ' λ is above 0.1 λ: the small-loop formulas lose accuracy (current is no longer uniform).');
    if (N > 1) out.warnings.push('Proximity effect between turns is ignored, so the real loss is somewhat higher.');
    var o = [], R2 = 60;
    o.push('<circle cx="120" cy="80" r="' + R2 + '" fill="none" stroke="' + COPPER.stroke + '" stroke-width="' + Math.max(2, Math.min(8, 60 * b / a)) + '"/>');
    o.push('<line x1="120" y1="80" x2="' + (120 + R2) + '" y2="80" stroke="#64748b" stroke-dasharray="3,2"/>');
    o.push(svgText(120 + R2 / 2, 76, 'a = ' + fmt(a * 1e3, 1) + ' mm', { size: 9.5, anchor: 'middle' }));
    o.push('<rect x="115" y="' + (80 + R2 - 5) + '" width="10" height="10" fill="#fff" stroke="none"/>');
    o.push('<circle cx="117" cy="' + (80 + R2) + '" r="2.5" fill="#dc2626"/><circle cx="123" cy="' + (80 + R2) + '" r="2.5" fill="#dc2626"/>');
    o.push(svgText(120, 158, 'feed (tuning C + transformer)', { size: 8.5, anchor: 'middle', fill: '#991b1b' }));
    out.diagram = svgWrap(240, 162, o.join(''), 'Small loop');
    out.patternAt = function () { return { P: function (th) { var s = Math.sin(th); return s * s; } }; };
    out.geom = finishGeom({ name: out.tag + ', ' + v.f + ' GHz', f0: v.f, fa: v.f * 0.95, fb: v.f * 1.05, z0: v.z0, cad: true, sub: null, ground: null, port: null,
      parts: [{ kind: 'torus', name: 'loop', R: v.ra, r: v.rb, z: 0 }],
      note: 'One turn is drawn as a closed ring. Cut a feed gap, add the tuning capacitor and the port in the simulator.' });
    out.fields = function (fG) {
      var q = parts(fG * 1e9), Pacc = portAt(fG).Pacc, I = Math.sqrt(2 * Pacc / (q.Rr + q.RL)), kf = 2 * PI * fG * 1e9 / C0, ns = 96, pts = [], Is = [];
      for (var i = 0; i <= ns; i++) { var t = 2 * PI * i / ns; pts.push([a * Math.cos(t), a * Math.sin(t), 0]); if (i < ns) Is.push([I * N, 0]); }
      var half = 3 * a, ring = [], Jw = [];
      for (i = 0; i <= ns; i++) { ring.push([pts[i][0], pts[i][1]]); Jw.push([I / (2 * PI * b), 0]); }
      function fxz(u, v) { if (Math.hypot(Math.abs(u) - a, v) < b) return null; return pathField(pts, Is, [u, 0, v], kf, false); }
      function fxy(u, v) { if (Math.abs(Math.hypot(u, v) - a) < b) return null; return pathField(pts, Is, [u, v, 0], kf, false); }
      return {
        model: 'Uniform current around the loop (valid while C < 0.1 λ), field summed from short current elements with the exact near and far terms',
        note: N > 1 ? 'The ' + N + ' turns are treated as coincident, so the field is N times that of one turn.' : '',
        info: [['Loop current |I|', fmt(I * 1e3, 3), 'mA'], ['Magnetic moment N I πa²', (N * I * PI * a * a).toExponential(3), 'A·m²']],
        planes: [
          { name: 'Side view, x-z plane through the loop axis', ul: 'x', vl: 'z', ext: [-half, half, -half, half], q: ['E', 'H'], res: 140,
            E: function (u, v) { var r = fxz(u, v); return r && [r.E[0], r.E[2], r.E[1]]; }, H: function (u, v) { var r = fxz(u, v); return r && [r.H[0], r.H[2], r.H[1]]; },
            outline: [{ pts: [[-a, 0]], dot: 3.5, fill: '#b45309' }, { pts: [[a, 0]], dot: 3.5, fill: '#b45309' }] },
          { name: 'Top view, loop plane (x-y)', ul: 'x', vl: 'y', ext: [-half, half, -half, half], q: ['E', 'H', 'J'], res: 140,
            E: function (u, v) { var r = fxy(u, v); return r && r.E; }, H: function (u, v) { var r = fxy(u, v); return r && r.H; },
            Jwire: [{ pts: ring, I: Jw, width: 2 * b }], outline: [{ pts: ring, stroke: 'rgba(180,83,9,.9)', width: 1 }] }
        ]
      };
    };
    out.diagramTitle = 'Geometry (not to scale)';
    return out;
  }
});

/* Field monitor for a centre-fed dipole or a monopole over a ground plane: exact fields of the
   sinusoidal current (closed form), with the feed current set by the accepted power. */
function dipoleFields(fG, l, a, mono) {
  var p = portAt(fG), kf = 2 * PI * fG * 1e9 / C0, lam = C0 / (fG * 1e9), hl = l / 2;
  var I0 = Math.sqrt(2 * p.Pacc / Math.max(p.Z[0], 1e-9)), Im = I0 / Math.sin(kf * hl);
  var span = hl + 0.3 * lam, wire = [], Jv = [], n = 120, z0 = mono ? 0 : -hl;
  for (var i = 0; i <= n; i++) { var z = z0 + (hl - z0) * i / n; wire.push([0, z]); Jv.push([Im * Math.sin(kf * (hl - Math.abs(z))) / (2 * PI * a), 0]); }
  function ep(u, v) { var rho = Math.abs(u); if (rho < a) return null; return [dipoleNearField([Im, 0], hl, kf, rho, v), u >= 0 ? 1 : -1]; }
  function hp(u, v) { var rho = Math.hypot(u, v); if (rho < a) return null; return [dipoleNearField([Im, 0], hl, kf, rho, mono ? 1e-9 : 0), u / rho, v / rho]; }
  var ol = [{ pts: [[0, z0], [0, hl]], stroke: 'rgba(15,23,42,.85)', width: 2 }];
  if (mono) ol.push({ pts: [[-span, 0], [span, 0]], stroke: '#475569', width: 4 });
  return {
    model: 'Closed-form fields of the sinusoidal current I(z) = Iₘ sin[k(l/2 − |z|)]' + (mono ? ' with its image in the ground plane' : '') + '; this is the same current the impedance uses',
    note: 'Very close to the wire the field follows the 1/ρ singularity, so the auto scale uses the 99th percentile. ' + (mono ? 'The ground plane is perfect and infinite.' : ''),
    info: [['Feed current |I(0)|', fmt(I0 * 1e3, 2), 'mA'], ['Current maximum |Iₘ|', fmt(Math.abs(Im) * 1e3, 2), 'mA'], ['Wire length / λ', fmt((mono ? hl : l) / lam, 4), '']],
    planes: [
      { name: 'E-plane (x-z, through the wire)', ul: 'x', vl: 'z', ext: [-span, span, mono ? 0 : -span, span], q: ['E', 'H', 'J'], res: 170,
        E: function (u, v) { var r = ep(u, v); return r && [cscale(r[0].Erho, r[1]), r[0].Ez, [0, 0]]; },
        H: function (u, v) { var r = ep(u, v); return r && [[0, 0], [0, 0], cscale(r[0].Hphi, r[1])]; },
        Jwire: [{ pts: wire, I: Jv, width: 2 * a }], outline: ol },
      { name: 'H-plane (x-y, ' + (mono ? 'just above the ground' : 'through the feed') + ')', ul: 'x', vl: 'y', ext: [-span, span, -span, span], q: ['E', 'H'], res: 170,
        E: function (u, v) { var r = hp(u, v); return r && [cscale(r[0].Erho, r[1]), cscale(r[0].Erho, r[2]), r[0].Ez]; },
        H: function (u, v) { var r = hp(u, v); return r && [cscale(r[0].Hphi, -r[2]), cscale(r[0].Hphi, r[1]), [0, 0]]; },
        outline: [{ pts: [[0, 0]], dot: 3.5, fill: '#b45309' }] }
    ]
  };
}
