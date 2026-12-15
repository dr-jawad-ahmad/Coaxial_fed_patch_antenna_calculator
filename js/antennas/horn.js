/* Optimum-gain pyramidal horn: design for a target gain, aperture-field pattern with Fresnel integrals. */
"use strict";

var WAVEGUIDES = [
  ['wr284', 'WR-284 (2.60–3.95 GHz)', 72.14, 34.04], ['wr187', 'WR-187 (3.95–5.85 GHz)', 47.55, 22.15],
  ['wr137', 'WR-137 (5.85–8.20 GHz)', 34.85, 15.80], ['wr90', 'WR-90 (8.2–12.4 GHz)', 22.86, 10.16],
  ['wr62', 'WR-62 (12.4–18 GHz)', 15.80, 7.90], ['wr42', 'WR-42 (18–26.5 GHz)', 10.67, 4.32],
  ['wr28', 'WR-28 (26.5–40 GHz)', 7.11, 3.56], ['custom', 'Custom a × b', 0, 0]
];

function hornDesign(G0, lam, a, b) {
  // (√(2χ) − b/λ)²(2χ − 1) = (G₀/2π · √(3/(2πχ)) − a/λ)² (G₀²/(6π³χ) − 1)
  var A = a / lam, B = b / lam;
  function F(x) {
    var l = Math.pow(Math.sqrt(2 * x) - B, 2) * (2 * x - 1);
    var r = Math.pow(G0 / (2 * PI) * Math.sqrt(3 / (2 * PI * x)) - A, 2) * (G0 * G0 / (6 * PI * PI * PI * x) - 1);
    return l - r;
  }
  var x = G0 / (2 * PI * Math.sqrt(2 * PI)), iter = 0;
  for (iter = 0; iter < 100; iter++) {   // Newton with numerical derivative
    var h = 1e-6 * x, d = (F(x + h) - F(x - h)) / (2 * h), nx = x - F(x) / d;
    if (!(nx > 0.5)) nx = (x + 0.5) / 2;
    if (Math.abs(nx - x) < 1e-12 * x) { x = nx; break; }
    x = nx;
  }
  var rhoE = x * lam, rhoH = G0 * G0 / (8 * PI * PI * PI * x) * lam;
  var a1 = G0 / (2 * PI) * Math.sqrt(3 / (2 * PI * x)) * lam, b1 = Math.sqrt(2 * x) * lam;
  var pe = (b1 - b) * Math.sqrt(Math.pow(rhoE / b1, 2) - 0.25), ph = (a1 - a) * Math.sqrt(Math.pow(rhoH / a1, 2) - 0.25);
  return { chi: x, rhoE: rhoE, rhoH: rhoH, a1: a1, b1: b1, pe: pe, ph: ph, resid: F(x) };
}
/* Directivity of the pyramidal horn (closed form with Fresnel integrals). */
function hornDirectivity(lam, a, b, a1, b1, rho1, rho2) {
  var q = b1 / Math.sqrt(2 * lam * rho1), Fq = fresnel(q);
  var DE = 64 * a * rho1 / (PI * lam * b1) * (Fq[0] * Fq[0] + Fq[1] * Fq[1]);
  var s = Math.sqrt(lam * rho2), u = (s / a1 + a1 / s) / Math.SQRT2, vv = (s / a1 - a1 / s) / Math.SQRT2, Fu = fresnel(u), Fv = fresnel(vv);
  var DH = 4 * PI * b * rho2 / (lam * a1) * (Math.pow(Fu[0] - Fv[0], 2) + Math.pow(Fu[1] - Fv[1], 2));
  return { DE: DE, DH: DH, Dp: PI * lam * lam / (32 * a * b) * DE * DH };
}
/* Far-field power: aperture a1 along x, b1 along y, E-field along y. */
function hornPower(th, ph, k, a1, b1, rho1, rho2) {
  var st = Math.sin(th), kx = k * st * Math.cos(ph), ky = k * st * Math.sin(ph);
  function term(kxp) {
    var g = Math.sqrt(1 / (PI * k * rho2)), t1 = g * (-k * a1 / 2 - kxp * rho2), t2 = g * (k * a1 / 2 - kxp * rho2);
    var F1 = fresnel(t1), F2 = fresnel(t2), re = F2[0] - F1[0], im = -(F2[1] - F1[1]), p = kxp * kxp * rho2 / (2 * k);
    return cmul(cexpj(p), [re, im]);
  }
  var I1 = cadd(term(kx + PI / a1), term(kx - PI / a1)), I1m = cabs2(I1) * PI * rho2 / (4 * k);
  var g2 = Math.sqrt(1 / (PI * k * rho1)), s1 = fresnel(g2 * (-k * b1 / 2 - ky * rho1)), s2 = fresnel(g2 * (k * b1 / 2 - ky * rho1));
  var I2m = PI * rho1 / k * (Math.pow(s2[0] - s1[0], 2) + Math.pow(s2[1] - s1[1], 2));
  var o = 1 + Math.cos(th);
  return o * o * I1m * I2m;
}

registerAntenna({
  id: 'horn', name: 'Pyramidal horn', group: 'High gain',
  inputs: [
    { id: 'f', label: 'Frequency f (GHz)', val: 11, step: 0.1, min: 0.1 },
    { id: 'g0', label: 'Target gain G₀ (dBi)', val: 22.6, step: 0.1, min: 10, max: 35 },
    { id: 'wg', type: 'select', label: 'Feed waveguide', options: WAVEGUIDES.map(function (w) { return [w[0], w[1]]; }), val: 'wr90' },
    { id: 'wa', label: 'Waveguide width a (mm)', val: 22.86, step: 0.01, min: 0.1, show: function (v) { return v.wg === 'custom'; } },
    { id: 'wb', label: 'Waveguide height b (mm)', val: 10.16, step: 0.01, min: 0.1, show: function (v) { return v.wg === 'custom'; } }
  ],
  compute: function (v) {
    if (!(v.f > 0) || !(v.g0 > 0)) return { error: 'Enter positive values.' };
    var wg = WAVEGUIDES.filter(function (w) { return w[0] === v.wg; })[0];
    var a = (v.wg === 'custom' ? v.wa : wg[2]) * 1e-3, b = (v.wg === 'custom' ? v.wb : wg[3]) * 1e-3;
    if (!(a > 0) || !(b > 0)) return { error: 'Enter the waveguide size.' };
    var f = v.f * 1e9, lam = C0 / f, k = 2 * PI / lam, G0 = Math.pow(10, v.g0 / 10), mm = 1e3;
    var fc = C0 / (2 * a);
    var d = hornDesign(G0, lam, a, b);
    if (!(d.a1 > a) || !(d.b1 > b) || !isFinite(d.pe)) return { error: 'No valid horn for this gain and waveguide. Increase the target gain.' };
    var rho1 = Math.sqrt(d.rhoE * d.rhoE - d.b1 * d.b1 / 4), rho2 = Math.sqrt(d.rhoH * d.rhoH - d.a1 * d.a1 / 4);
    var Dc = hornDirectivity(lam, a, b, d.a1, d.b1, rho1, rho2);
    var P = function (th, ph) { return hornPower(th, ph, k, d.a1, d.b1, rho1, rho2); };
    var Dn = numDirectivity(P, false, 180, 180);
    var eap = Dc.Dp * lam * lam / (4 * PI * d.a1 * d.b1);
    var w = [];
    if (f < 1.25 * fc || f > 1.9 * fc) w.push('f is outside the usual single-mode band of this waveguide (1.25–1.9 × f_c = ' + fmt(1.25 * fc / 1e9, 2) + '–' + fmt(1.9 * fc / 1e9, 2) + ' GHz).');
    if (Math.abs(d.pe - d.ph) > 1e-3 * d.pe) w.push('pₑ and pₕ differ: the design did not converge.');
    var out = {
      tag: 'Pyramidal horn · optimum gain · ' + (v.wg === 'custom' ? 'custom guide' : wg[1].split(' ')[0]), warnings: w,
      sections: [
        sec('Aperture and flare', [
          item('Aperture width a₁ (H-plane)', fmt(d.a1 * mm, 2), 'mm', fmt(d.a1 / lam, 3) + ' λ'),
          item('Aperture height b₁ (E-plane)', fmt(d.b1 * mm, 2), 'mm', fmt(d.b1 / lam, 3) + ' λ'),
          item('Horn length pₑ = pₕ', fmt(d.pe * mm, 2), 'mm', 'waveguide end to aperture'),
          item('Slant length ρₑ', fmt(d.rhoE * mm, 2), 'mm', 'χλ'),
          item('Slant length ρₕ', fmt(d.rhoH * mm, 2), 'mm', 'G₀²λ / (8π³χ)'),
          item('Design parameter χ', fmt(d.chi, 4), '', 'solved by Newton iteration')
        ]),
        sec('Gain', [
          item('Directivity (closed form)', fmt(dB10(Dc.Dp), 2), 'dBi', 'πλ²/(32ab) · D_E · D_H'),
          item('Directivity (pattern)', fmt(dB10(Dn.D), 2), 'dBi', 'numerical, aperture model'),
          item('Target gain', fmt(v.g0, 2), 'dBi', ''),
          item('Aperture efficiency', fmt(eap * 100, 1), '%', 'Dλ² / (4π a₁b₁), optimum ≈ 51%'),
          item('Waveguide a × b', fmt(a * mm, 2) + ' × ' + fmt(b * mm, 2), 'mm', 'TE₁₀ cutoff ' + fmt(fc / 1e9, 3) + ' GHz'),
          item('λ₀', fmt(lam * mm, 2), 'mm', '')
        ])
      ],
      ok: 'Aperture ' + fmt(d.a1 * mm, 1) + ' × ' + fmt(d.b1 * mm, 1) + ' mm, length ' + fmt(d.pe * mm, 1) + ' mm, directivity ' + fmt(dB10(Dc.Dp), 2) + ' dBi',
      note: 'Optimum-gain design: the aperture phase errors are chosen for the best gain for a given length (s = 1/4 in the E-plane, t = 3/8 in the H-plane), which gives about 51% aperture efficiency. A well-made horn has nearly 100% radiation efficiency, so gain ≈ directivity.',
      eqs: [
        ['χ', '(√(2χ) − b/λ)²(2χ − 1) = (G₀/2π · √(3/(2πχ)) − a/λ)² (G₀²/(6π³χ) − 1)', 'Design equation, first guess χ = G₀/(2π√(2π))'],
        ['ρₑ, ρₕ', 'ρₑ = χλ, ρₕ = G₀²λ / (8π³χ)', 'Slant lengths'],
        ['a₁, b₁', 'a₁ = (G₀/2π)√(3/(2πχ)) λ ≈ √(3λρ₂), b₁ = √(2χ) λ ≈ √(2λρ₁)', 'Aperture dimensions'],
        ['pₑ, pₕ', 'pₑ = (b₁ − b)√((ρₑ/b₁)² − ¼), pₕ = (a₁ − a)√((ρₕ/a₁)² − ¼)', 'Horn lengths (equal for a realizable horn)'],
        ['D_E', 'D_E = 64aρ₁/(πλb₁) · [C²(q) + S²(q)], q = b₁/√(2λρ₁)', 'E-plane sectoral directivity factor'],
        ['D_H', 'D_H = 4πbρ₂/(λa₁) · {[C(u) − C(v)]² + [S(u) − S(v)]²}, u,v = (1/√2)(√(λρ₂)/a₁ ± a₁/√(λρ₂))', 'H-plane sectoral directivity factor'],
        ['D_p', 'D_p = πλ²/(32ab) · D_E · D_H', 'Pyramidal horn directivity'],
        ['Pattern', '|E|² ∝ (1 + cosθ)² |I₁|² |I₂|², I₁, I₂ from Fresnel integrals of the quadratic-phase aperture', 'Aperture field TE₁₀ (cos in x) with spherical phase']
      ],
      s11: null,
      plotsNote: '<b>S₁₁ is not shown for the horn:</b> it is fed by a waveguide, and a smooth horn is matched over the whole waveguide band (VSWR typically below 1.2), which this model does not resolve.',
      pattern: {
        P: P, hemi: false, Pmax: Dn.Pmax, res: [72, 144],
        cuts: [{ name: 'E-plane (φ = 90°)', short: 'E-plane', phi: PI / 2 }, { name: 'H-plane (φ = 0°)', short: 'H-plane', phi: 0 }],
        decor: [{ pts: [[-0.25 * d.a1 / Math.max(d.a1, d.b1), -0.25 * d.b1 / Math.max(d.a1, d.b1), 0], [0.25 * d.a1 / Math.max(d.a1, d.b1), -0.25 * d.b1 / Math.max(d.a1, d.b1), 0], [0.25 * d.a1 / Math.max(d.a1, d.b1), 0.25 * d.b1 / Math.max(d.a1, d.b1), 0], [-0.25 * d.a1 / Math.max(d.a1, d.b1), 0.25 * d.b1 / Math.max(d.a1, d.b1), 0]], fill: 'rgba(100,116,139,.6)', stroke: '#334155' }],
        peak: dB10(Dc.Dp), dir: Dc.Dp, label: 'D ≈ ' + fmt(dB10(Dc.Dp), 2) + ' dBi · beam along +z',
        note: 'Aperture-field model; the back hemisphere is only approximate.'
      }
    };
    // diagram: H-plane and E-plane side views
    var o = [], L = d.pe, sx = 150 / L, sy = Math.min(60 / d.a1, 60 / d.b1, sx);
    function view(y0, ap, gw, lbl) {
      var x0 = 40, x1 = 40 + L * sx;
      o.push('<rect x="10" y="' + (y0 - gw * sy / 2) + '" width="30" height="' + gw * sy + '" fill="#cbd5e1" stroke="#64748b"/>');
      o.push('<polygon points="' + x0 + ',' + (y0 - gw * sy / 2) + ' ' + x1 + ',' + (y0 - ap * sy / 2) + ' ' + x1 + ',' + (y0 + ap * sy / 2) + ' ' + x0 + ',' + (y0 + gw * sy / 2) + '" fill="#e2e8f0" stroke="#334155" stroke-width="1.2"/>');
      o.push(svgText(x1 + 4, y0 + 3, fmt(ap * mm, 1), { size: 9 }));
      o.push(svgText(12, y0 - Math.max(ap * sy, gw * sy) / 2 - 3, lbl, { size: 9, weight: 600 }));
    }
    view(45, d.a1, a, 'H-plane (a → a₁)');
    view(125, d.b1, b, 'E-plane (b → b₁)');
    o.push(svgText(40 + L * sx / 2, 168, 'pₑ = pₕ = ' + fmt(d.pe * mm, 1) + ' mm', { size: 9, anchor: 'middle' }));
    out.diagram = svgWrap(240, 174, o.join(''), 'Horn side views');
    out.f0 = v.f;
    out.geom = (function () {
      var A1 = d.a1 * mm / 2, B1 = d.b1 * mm / 2, A0 = a * mm / 2, B0 = b * mm / 2, P = d.pe * mm, Lw = lam * mm, parts = [];
      function box(ax, by, z) { return [[-ax, -by, z], [ax, -by, z], [ax, by, z], [-ax, by, z], [-ax, -by, z]]; }
      parts.push({ kind: 'line3d', name: 'guide_start', pts: box(A0, B0, -Lw) }, { kind: 'line3d', name: 'guide_end', pts: box(A0, B0, 0) }, { kind: 'line3d', name: 'aperture', pts: box(A1, B1, P) });
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (s, i) {
        parts.push({ kind: 'line3d', name: 'guide_edge' + i, pts: [[s[0] * A0, s[1] * B0, -Lw], [s[0] * A0, s[1] * B0, 0]] });
        parts.push({ kind: 'line3d', name: 'flare_edge' + i, pts: [[s[0] * A0, s[1] * B0, 0], [s[0] * A1, s[1] * B1, P]] });
      });
      return finishGeom({ name: out.tag + ', ' + v.f + ' GHz', f0: v.f, fa: v.f * 0.9, fb: v.f * 1.1, z0: 50, cad: false, sub: null, ground: null, port: null, parts: parts,
        note: 'DXF only: a 3D wireframe of the inner walls (1 λ of waveguide, then the flare). Loft the walls in your CAD tool and add a waveguide port at the start.' });
    })();
    out.patternAt = function (fG) { var kf = 2 * PI * fG * 1e9 / C0; return { P: function (th, ph) { return hornPower(th, ph, kf, d.a1, d.b1, rho1, rho2); } }; };
    out.fields = function (fG) {
      var kf = 2 * PI * fG * 1e9 / C0, E0 = Math.sqrt(4 * ETA0 / (d.a1 * d.b1)), A = d.a1 / 2, B = d.b1 / 2;
      function ap(u, w) {
        if (Math.abs(u) > A || Math.abs(w) > B) return null;
        var ey = cscale(cexpj(-kf * (u * u / (2 * rho2) + w * w / (2 * rho1))), E0 * Math.cos(PI * u / d.a1)), hx = cscale(ey, -1 / ETA0);
        return { E: [[0, 0], ey, [0, 0]], H: [hx, [0, 0], [0, 0]], J: [[0, 0], hx, [0, 0]] };
      }
      var fcG = fc / 1e9;
      return {
        model: 'Aperture field of the TE₁₀ mode with the quadratic phase of the flare (E_y = E₀ cos(πx/a₁) e^{−jk(x²/2ρ₂ + y²/2ρ₁)}, H_x = −E_y/η₀)',
        note: 'The surface current shown is the equivalent electric current n̂ × H on the aperture, not the current on the horn walls. 1 W is assumed to reach the aperture (the horn is taken as matched).' + (fG < fcG ? ' <b>This frequency is below the waveguide cutoff (' + fmt(fcG, 3) + ' GHz): nothing propagates.</b>' : ''),
        info: [['Aperture field E₀', fmt(E0, 1), 'V/m'], ['Max phase error, E-plane', fmt(kf * B * B / (2 * rho1) * 180 / PI, 1), '°'], ['Max phase error, H-plane', fmt(kf * A * A / (2 * rho2) * 180 / PI, 1), '°']],
        planes: [{
          name: 'Aperture plane (x-y)', ul: 'x', vl: 'y', ext: [-A * 1.12, A * 1.12, -B * 1.12 - 0.06 * A, B * 1.12 + 0.06 * A], q: ['E', 'H', 'J'], res: 170,
          E: function (u, w) { var q = ap(u, w); return q && q.E; }, H: function (u, w) { var q = ap(u, w); return q && q.H; }, J: function (u, w) { var q = ap(u, w); return q && q.J; },
          outline: [{ pts: [[-A, -B], [A, -B], [A, B], [-A, B]], closed: true }]
        }]
      };
    };
    out.diagramTitle = 'Side views (to scale, mm)';
    return out;
  }
});
