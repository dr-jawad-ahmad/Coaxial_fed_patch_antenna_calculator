/* Circular microstrip patch, TM₁₁ mode (cavity model). */
"use strict";

var X11 = 1.84118378; // first zero of J1'

function circPatchDesign(fHz, er, h, tand) {
  var hc = h * 100, F = 8.791e9 / (fHz * Math.sqrt(er));   // cm
  var a = F / Math.sqrt(1 + 2 * hc / (PI * er * F) * (Math.log(PI * F / (2 * hc)) + 1.7726));
  var aeOf = function (x) { return x * Math.sqrt(1 + 2 * hc / (PI * x * er) * (Math.log(PI * x / (2 * hc)) + 1.7726)); };
  var aBook = a;
  // refine a so that the TM11 resonance of aₑ(a) is exactly fᵣ
  var target = X11 * C0 * 100 / (2 * PI * fHz * Math.sqrt(er)), lo = 0.3 * F, hi = F;
  for (var it = 0; it < 80; it++) { var mid = (lo + hi) / 2; if (aeOf(mid) < target) lo = mid; else hi = mid; }
  a = (lo + hi) / 2;
  var ae = aeOf(a);
  a /= 100; ae /= 100; aBook /= 100;
  var lam = C0 / fHz, k0 = 2 * PI / lam, k = k0 * Math.sqrt(er);
  var fr = X11 * C0 / (2 * PI * ae * Math.sqrt(er));
  var k0ae = k0 * ae;
  var Ig = simps(function (t) {
    var x = k0ae * Math.sin(t), j0 = Jn(0, x), j2 = Jn(2, x), p = j0 - j2, q = j0 + j2, c = Math.cos(t);
    return (p * p + c * c * q * q) * Math.sin(t);
  }, 0, PI / 2, 400);
  var Grad = k0ae * k0ae / 480 * Ig;
  var em0 = 1, m = 1, kae2 = X11 * X11 - m * m;
  var Gc = em0 * PI * Math.pow(PI * fHz * MU0, -1.5) / (4 * h * h * Math.sqrt(SIG_CU)) * kae2;
  var Gd = em0 * tand / (4 * MU0 * h * fHz) * kae2;
  var Gt = Grad + Gc + Gd;
  var D0 = k0ae * k0ae / (120 * Grad);
  var eff = Grad / Gt;
  var w = 2 * PI * fHz, eps = EPS0 * er, geom = eps * PI * ae * ae * (1 - 1 / (X11 * X11)) / (2 * h);
  var Q = w * geom / Gt, Qrad = w * geom / Grad;
  return { a: a, aBook: aBook, ae: ae, lam: lam, k0: k0, k: k, fr: fr, Grad: Grad, Gc: Gc, Gd: Gd, Gt: Gt, D0: D0, eff: eff, gain: D0 * eff, Q: Q, Qrad: Qrad, BWq: 1 / (Math.SQRT2 * Q), Rin: 1 / Gt, h: h };
}
function circPatchPower(th, ph, k0ae) {
  var x = k0ae * Math.sin(th), j0 = Jn(0, x), j2 = Jn(2, x), p = j0 - j2, q = j0 + j2, c = Math.cos(ph), s = Math.sin(ph), ct = Math.cos(th);
  return c * c * p * p + ct * ct * s * s * q * q;
}

registerAntenna({
  id: 'circ', name: 'Circular patch', group: 'Patch antennas',
  inputs: [
    { id: 'fr', label: 'Resonant frequency fᵣ (GHz)', val: 2.4, step: 0.1, min: 0.01 }
  ].concat(substrateInputs(4.4, 1.6, 0.0013)).concat([
    { id: 'z0', label: 'Feed impedance Z₀ (Ω)', val: 50, step: 1, min: 1 },
    { id: 'dprobe', label: 'Probe (inner pin) diameter d (mm)', val: 1.27, step: 0.01, min: 0.01 }
  ]),
  compute: function (v) {
    if (!(v.fr > 0) || !(v.er > 1) || !(v.hh > 0) || !(v.z0 > 0)) return { error: 'Enter positive values (εᵣ > 1).' };
    var h = v.hh * 1e-3, c = circPatchDesign(v.fr * 1e9, v.er, h, v.tand || 0), mm = 1e3, Z0 = v.z0;
    // feed radius: Rin(ρ0) = (1/Gt) J1²(kρ0)/J1²(k ae) = Z0
    var target = Z0 * c.Gt * Math.pow(Jn(1, X11), 2), rho0 = NaN;
    if (c.Rin >= Z0) {
      var lo = 0, hi = X11;
      for (var i = 0; i < 80; i++) { var mid = (lo + hi) / 2; if (Math.pow(Jn(1, mid), 2) < target) lo = mid; else hi = mid; }
      rho0 = lo / X11 * c.ae;
    }
    var k0 = c.k0, Xp = (ETA0 * k0 * h / (2 * PI)) * (Math.log(2 / (c.k * v.dprobe * 1e-3 / 2)) - EULER);
    var ok = isFinite(rho0), f0 = c.fr / 1e9, base = resonatorZ(ok ? Z0 : c.Rin, c.Q, f0);
    var out = {
      tag: 'Circular patch · TM₁₁ · coaxial probe', warnings: [],
      sections: [
        sec('Patch geometry', [
          item('Physical radius a', fmt(c.a * mm, 3), 'mm', 'solved so that fᵣ(aₑ) = target'),
          item('Textbook radius estimate', fmt(c.aBook * mm, 3), 'mm', 'a = F / {1 + 2h/(πεᵣF)[ln(πF/2h) + 1.7726]}^½'),
          item('Diameter 2a', fmt(2 * c.a * mm, 3), 'mm', ''),
          item('Effective radius aₑ', fmt(c.ae * mm, 3), 'mm', 'fringing included'),
          item('F (first estimate)', fmt(8.791e9 / (v.fr * 1e9 * Math.sqrt(v.er)) * 10, 3), 'mm', 'F = 8.791×10⁹ / (fᵣ√εᵣ) cm'),
          item('Resonant fᵣ (check)', fmt(c.fr / 1e9, 4), 'GHz', '1.8412 c / (2π aₑ √εᵣ)'),
          item('k₀aₑ', fmt(k0 * c.ae, 4), '', 'electrical radius')
        ]),
        sec('Conductance & impedance', [
          item('Radiation conductance G_rad', fmt(c.Grad * 1e3, 4), 'mS', '(k₀aₑ)²/480 ∫ [J₀₂′² + cos²θ J₀₂²] sinθ dθ'),
          item('Conductor conductance G_c', fmt(c.Gc * 1e3, 4), 'mS', 'copper'),
          item('Dielectric conductance G_d', fmt(c.Gd * 1e3, 4), 'mS', 'from tan δ'),
          item('Edge resistance Rᵢₙ(aₑ)', fmt(c.Rin, 1), 'Ω', '1 / G_t'),
          item('Feed radius ρ₀ from centre', ok ? fmt(rho0 * mm, 3) : 'N/A', 'mm', 'J₁²(kρ₀) / J₁²(kaₑ) = Z₀ G_t'),
          item('Probe reactance Xₚ', fmt(Xp, 1), 'Ω', '(η₀k₀h/2π)[ln(2/(kr₀)) − γ]')
        ]),
        sec('Performance estimates', [
          item('Directivity D₀', fmt(dB10(c.D0), 2), 'dBi', '(k₀aₑ)² / (120 G_rad)'),
          item('Gain', fmt(dB10(c.gain), 2), 'dBi', 'D₀ · G_rad/G_t'),
          item('Radiation efficiency', fmt(c.eff * 100, 1), '%', 'G_rad / G_t'),
          item('Total Q', fmt(c.Q, 1), '', 'ω εᵣε₀ π aₑ² (1 − 1/1.8412²) / (2h G_t)'),
          item('Bandwidth (VSWR ≤ 2)', fmt(c.BWq * 100, 2), '%', '1 / (√2 · Q)'),
          item('h / λ₀ ratio', fmt(h / c.lam, 4), '', 'thickness check (≤ 0.1)')
        ])
      ],
      ok: ok ? Z0 + ' Ω match: probe ' + fmt(rho0 * mm, 2) + ' mm from the centre, along the E-plane (φ = 0°)' : null,
      bad: ok ? null : 'Edge resistance (' + c.Rin.toFixed(0) + ' Ω) is below Z₀ — no probe position gives this match.',
      note: 'The TM₁₁ mode is used. Moving the probe toward the centre lowers the input resistance as J₁²(kρ₀). The probe reactance Xₚ moves the best match slightly below fᵣ.',
      eqs: [
        ['F', 'F = 8.791×10⁹ / (fᵣ√εᵣ)  (cm)', 'First estimate of the radius'],
        ['a', 'a = F / {1 + (2h/(πεᵣF))[ln(πF/(2h)) + 1.7726]}^½  (h in cm)', 'Textbook radius; then refined so that aₑ(a) gives fᵣ exactly'],
        ['aₑ', 'aₑ = a {1 + (2h/(πaεᵣ))[ln(πa/(2h)) + 1.7726]}^½', 'Effective radius with fringing'],
        ['fᵣ', 'fᵣ = 1.8412 c / (2π aₑ √εᵣ)', 'TM₁₁ resonance'],
        ['G_rad', 'G_rad = (k₀aₑ)²/480 ∫₀^{π/2} [J₀₂′² + cos²θ J₀₂²] sinθ dθ, J₀₂′ = J₀ − J₂, J₀₂ = J₀ + J₂ (argument k₀aₑ sinθ)', 'Radiation conductance'],
        ['G_c', 'G_c = π(πfᵣμ₀)^(−3/2) / (4h²√σ) · [(kaₑ)² − 1]', 'Conductor-loss conductance'],
        ['G_d', 'G_d = tan δ / (4μ₀hfᵣ) · [(kaₑ)² − 1]', 'Dielectric-loss conductance'],
        ['Rᵢₙ(ρ₀)', 'Rᵢₙ = (1/G_t) · J₁²(kρ₀) / J₁²(kaₑ)', 'Input resistance at radius ρ₀'],
        ['D₀', 'D₀ = (k₀aₑ)² / (120 G_rad)', 'Directivity'],
        ['Pattern', 'Eθ ∝ cosφ·J₀₂′(k₀aₑ sinθ), Eφ ∝ −cosθ sinφ·J₀₂(k₀aₑ sinθ)', 'Far field of the TM₁₁ mode']
      ],
      s11: { eff: c.eff, f0: f0, span: Math.max(0.04, Math.min(0.5, 5 * c.BWq)), Z0: Z0, Z: function (f) { var z = base(f); return [z[0], z[1] + Xp * f / f0]; }, note: 'Resonator model: total Q, resistance at the probe and the probe reactance' },
      pattern: {
        P: function (th, ph) { return circPatchPower(th, ph, k0 * c.ae); }, hemi: true, cuts: PATCH_CUTS,
        decor: [{ pts: (function () { var p = []; for (var i = 0; i < 24; i++) { var t = 2 * PI * i / 24; p.push([0.22 * Math.cos(t), 0.22 * Math.sin(t), 0]); } return p; })() }],
        peak: dB10(c.gain), dir: c.D0, label: 'Peak gain ' + fmt(dB10(c.gain), 2) + ' dBi · D₀ ' + fmt(dB10(c.D0), 2) + ' dBi',
        note: 'Cavity-model far field over an infinite ground plane.'
      }
    };
    if (h / c.lam > 0.1) out.warnings.push('h/λ₀ > 0.1 — thick substrate; the model is less accurate.');
    var s = 90 / (c.a * mm), R = c.a * mm * s, cx = 120, cy = 82, o = [];
    o.push('<rect x="20" y="6" width="200" height="150" rx="4" fill="' + SUBST.fill + '" stroke="' + SUBST.stroke + '" stroke-width=".8"/>');
    R = Math.min(R, 64);
    o.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="' + COPPER.fill + '" stroke="' + COPPER.stroke + '" stroke-width="1.2"/>');
    o.push('<line x1="' + (cx - R) + '" y1="' + cy + '" x2="' + (cx + R) + '" y2="' + cy + '" stroke="#92400e" stroke-width=".6" stroke-dasharray="3,2"/>');
    o.push(svgText(cx, cy - R - 4, '2a = ' + fmt(2 * c.a * mm, 2) + ' mm', { size: 9, anchor: 'middle' }));
    if (ok) {
      var fx = cx + R * rho0 / c.a;
      o.push('<circle cx="' + fx + '" cy="' + cy + '" r="3.5" fill="#dc2626" stroke="#fff" stroke-width="1.2"/>');
      o.push(svgText(cx + (fx - cx) / 2, cy + 12, 'ρ₀ = ' + fmt(rho0 * mm, 2), { size: 8.5, anchor: 'middle', fill: '#92400e' }));
    }
    out.diagram = svgWrap(240, 162, o.join(''), 'Top view of the circular patch');
    out.patternAt = function (fG) { var kae = 2 * PI * fG * 1e9 / C0 * c.ae; return { P: function (th, ph) { return circPatchPower(th, ph, kae); } }; };
    out.fields = function (fG) { return circPatchFields(c, h, fG, f0, ok ? rho0 : NaN); };
    out.geom = (function () {
      var A = c.a * mm, H = v.hh, sp = out.s11.span, e = A + 3 * H;
      var g = { name: 'Circular patch, ' + v.fr + ' GHz', f0: f0, fa: f0 * (1 - sp), fb: f0 * (1 + sp), z0: Z0, cad: true,
        sub: { er: v.er, tand: v.tand || 0, h: H, x0: -e, x1: e, y0: -e, y1: e }, ground: { x0: -e, x1: e, y0: -e, y1: e },
        parts: [{ kind: 'circle', name: 'patch', cx: 0, cy: 0, r: A, z: H }], port: null, note: 'The port is a discrete (lumped) port from the ground to the patch at the probe position.' };
      if (ok) { g.port = { p1: [rho0 * mm, 0, 0], p2: [rho0 * mm, 0, H] }; g.probe = [rho0 * mm, 0, v.dprobe / 2]; }
      return finishGeom(g);
    })();
    return out;
  }
});

/* Field monitor: TM₁₁ cavity mode E_z = (V/h) J₁(kρ)/J₁(1.8412) cosφ, k = 1.8412/aₑ. */
function circPatchFields(c, h, fG, f0, rho0) {
  var p = portAt(fG), x = c.Q * (fG / f0 - f0 / fG), w = 2 * PI * fG * 1e9, J1a = Jn(1, X11), kk = X11 / c.ae;
  var V = cscale(cexpj(-Math.atan(x)), Math.sqrt(2 * p.Pacc * c.Rin)), a = c.a, m = 0.2 * a;
  var cH = cjmul(cscale(V, -1 / (w * MU0 * h * J1a)));   // −j V / (ωμ₀ h J₁(χ))
  function cav(u, v) {
    var rho = Math.hypot(u, v); if (rho > a) return null;
    var ph = Math.atan2(v, u), cp = Math.cos(ph), sp = Math.sin(ph), x1 = kk * rho, j1 = Jn(1, x1);
    var ez = cscale(V, j1 / J1a * cp / h);
    var hr = cscale(cH, rho > 1e-9 ? j1 * sp / rho : kk / 2 * sp);   // J₁(x)/ρ → k/2 at the centre
    var hp = cscale(cH, kk * J1p(x1) * cp);
    var Hx = cadd(cscale(hr, cp), cscale(hp, -sp)), Hy = cadd(cscale(hr, sp), cscale(hp, cp));
    return { E: [[0, 0], [0, 0], ez], H: [Hx, Hy, [0, 0]], J: [Hy, cscale(Hx, -1), [0, 0]] };
  }
  var circ = []; for (var i = 0; i <= 96; i++) circ.push([a * Math.cos(2 * PI * i / 96), a * Math.sin(2 * PI * i / 96)]);
  var ol = [{ pts: circ, closed: true }];
  if (isFinite(rho0)) ol.push({ pts: [[rho0, 0]], dot: 4.5 });
  return {
    model: 'Cavity model, TM₁₁ mode (E_z under the patch, H tangential, J_s = n̂ × H on the patch)',
    note: 'The mode shape uses the effective radius aₑ and is drawn over the physical radius a. Fringing fields beyond the edge are not modelled.',
    info: [['Edge voltage |V₀| (φ = 0°)', fmt(cabs(V), 2), 'V'], ['Mode detuning Q(f/f₀ − f₀/f)', fmt(x, 3), '']],
    planes: [{
      name: 'Top view, patch plane', ul: 'x', vl: 'y', ext: [-a - m, a + m, -a - m, a + m], q: ['E', 'H', 'J'], res: 130,
      E: function (u, v) { var q = cav(u, v); return q && q.E; }, H: function (u, v) { var q = cav(u, v); return q && q.H; }, J: function (u, v) { var q = cav(u, v); return q && q.J; },
      outline: ol
    }]
  };
}
