/* Singly fed circularly polarized patch: nearly square (diagonal feed) or truncated corners. */
"use strict";

function patchLres(fHz, er, h, W) {
  var e = ereffOf(er, h, W), d = dLOf(h, W, e);
  return C0 / (2 * fHz * Math.sqrt(e)) - 2 * d;
}
function axialRatioDB(A1, A2) {
  var q = cdiv(A2, A1), rho = Math.sqrt(cabs2(q)), dl = Math.atan2(q[1], q[0]);
  var r2 = rho * rho, root = Math.sqrt(Math.max(0, 1 + r2 * r2 + 2 * r2 * Math.cos(2 * dl)));
  var ar = Math.sqrt((1 + r2 + root) / Math.max(1e-30, 1 + r2 - root));
  return Math.min(40, 20 * Math.log10(ar));
}

registerAntenna({
  id: 'cp', name: 'Circularly polarized patch', group: 'Patch antennas',
  inputs: [
    { id: 'method', type: 'seg', label: 'CP method', options: [['nearsq', 'Nearly square'], ['trunc', 'Truncated corners']], val: 'nearsq' },
    { id: 'sense', type: 'seg', label: 'Polarization', options: [['rhcp', 'RHCP'], ['lhcp', 'LHCP']], val: 'rhcp' },
    { id: 'fr', label: 'Centre frequency f₀ (GHz)', val: 2.4, step: 0.1, min: 0.01 }
  ].concat(substrateInputs(4.4, 1.6, 0.0013)).concat([
    { id: 'z0', label: 'Feed impedance Z₀ (Ω)', val: 50, step: 1, min: 1 },
    { id: 'dprobe', label: 'Probe (inner pin) diameter d (mm)', val: 1.27, step: 0.01, min: 0.01 }
  ]),
  compute: function (v) {
    if (!(v.fr > 0) || !(v.er > 1) || !(v.hh > 0) || !(v.z0 > 0)) return { error: 'Enter positive values (εᵣ > 1).' };
    var h = v.hh * 1e-3, f0 = v.fr * 1e9, er = v.er, Z0 = v.z0, mm = 1e3;
    var sq = rectPatchDesign(f0, er, h, v.tand || 0, 'square');
    if (sq.bad) return { error: 'L ≤ 0 — reduce h or increase εᵣ.' };
    var Q = sq.Q, u = (-1 + Math.sqrt(1 + 4 * Q * Q)) / (2 * Q), f1 = f0 * u, f2 = f0 / u;
    var near = v.method === 'nearsq', rh = v.sense === 'rhcp', out = { warnings: [] };
    var k0 = sq.k0, Xp = (ETA0 * k0 * h / (2 * PI)) * (Math.log(2 / (k0 * Math.sqrt(er) * v.dprobe * 1e-3 / 2)) - EULER);
    var a, b, cut, y0, rfac;
    if (near) {
      // side resonant at f1 (longer) and side resonant at f2, each using the other as its width
      a = sq.L; b = sq.L;
      for (var i = 0; i < 100; i++) { var an = patchLres(f1, er, h, b), bn = patchLres(f2, er, h, an); if (Math.abs(an - a) + Math.abs(bn - b) < 1e-13) { a = an; b = bn; break; } a = an; b = bn; }
      rfac = 1;
    } else {
      cut = sq.L * Math.sqrt(1 / (2 * Q));
      rfac = 2;
    }
    y0 = sq.Rin >= rfac * Z0 ? (sq.L / PI) * Math.acos(Math.sqrt(rfac * Z0 / sq.Rin)) : NaN;
    var ok = isFinite(y0), f0G = f0 / 1e9, f1G = f1 / 1e9, f2G = f2 / 1e9;
    var Rm = ok ? Z0 : sq.Rin / rfac;
    function modes(fG) {
      var x1 = Q * (fG / f1G - f1G / fG), x2 = Q * (fG / f2G - f2G / fG);
      return [cdiv([Rm, 0], [1, x1]), cdiv([Rm, 0], [1, x2])];
    }
    var longer = near ? (rh ? 'y' : 'x') : null;
    out.tag = 'CP patch · ' + (near ? 'nearly square, diagonal probe' : 'truncated corners, centre-line probe') + ' · ' + (rh ? 'RHCP' : 'LHCP');
    var geo = near ? [
      item('Longer side (f₁ mode)', fmt(a * mm, 3), 'mm', 'resonant at f₁, along ' + longer),
      item('Shorter side (f₂ mode)', fmt(b * mm, 3), 'mm', 'resonant at f₂, along ' + (longer === 'x' ? 'y' : 'x')),
      item('Side difference', fmt((a - b) * mm, 3), 'mm', '≈ L / Q'),
      item('Side ratio', fmt(a / b, 4), '', '≈ 1 + 1/Q')
    ] : [
      item('Square side L', fmt(sq.L * mm, 3), 'mm', 'square patch at f₀'),
      item('Corner cut c (each leg)', fmt(cut * mm, 3), 'mm', 'ΔS/S = c²/L² = 1/(2Q)'),
      item('Truncated area ΔS', fmt(cut * cut * 1e6, 3), 'mm²', 'two corners, c²/2 each'),
      item('Truncated diagonal', rh ? '(+x,−y) & (−x,+y)' : '(+x,+y) & (−x,−y)', '', 'feed on the x axis')
    ];
    out.sections = [
      sec('Patch geometry', geo.concat([
        item('Lower mode f₁', fmt(f1G, 4), 'GHz', 'Q(f₀/f₁ − f₁/f₀) = 1'),
        item('Upper mode f₂', fmt(f2G, 4), 'GHz', 'Q(f₂/f₀ − f₀/f₂) = 1')
      ])),
      sec('Feed', [
        item(near ? 'Probe offset from corner (x₀ = y₀)' : 'Probe y₀ from edge, on x axis', ok ? fmt(y0 * mm, 2) : 'N/A', 'mm', near ? 'Rᵢₙ(0)cos²(πy₀/L) = Z₀, on the diagonal' : 'Rᵢₙ(0)cos²(πy₀/L) = 2Z₀'),
        item('Edge resistance Rᵢₙ(0)', fmt(sq.Rin, 1), 'Ω', 'square patch at f₀'),
        item('Unloaded Q', fmt(Q, 1), '', 'square patch, all losses'),
        item('Probe reactance Xₚ', fmt(Xp, 1), 'Ω', '(η₀k₀h/2π)[ln(2/(kr₀)) − γ]')
      ]),
      sec('Performance estimates', [
        item('Directivity', fmt(dB10(sq.D0), 2), 'dBic', 'square patch, two-slot model'),
        item('Gain', fmt(dB10(sq.gain), 2), 'dBic', 'includes losses'),
        item('Mode split (f₂ − f₁)/f₀', fmt((f2 - f1) / f0 * 100, 2), '%', '≈ 1/Q'),
        item('Radiation efficiency', fmt(sq.eff * 100, 1), '%', 'Q / Q_sp')
      ])
    ];
    out.ok = ok ? (rh ? 'RHCP' : 'LHCP') + ': ' + (near ? 'probe on the diagonal, ' + fmt(y0 * mm, 2) + ' mm from the corner along both edges' : 'probe on the x axis, ' + fmt(y0 * mm, 2) + ' mm from the edge') : null;
    out.bad = ok ? null : 'Rᵢₙ is too low for this Z₀.';
    out.note = 'Two orthogonal modes are detuned so that at f₀ each is 45° off resonance, giving equal amplitudes 90° apart. ' +
      'The S₁₁ plot also shows the axial ratio (orange): CP is good only where it stays under 3 dB, which is much narrower than the impedance band. ' +
      'Senses are for radiation toward +z (IEEE convention); mirror the geometry to swap them.';
    out.eqs = [
      ['Q', 'Q from the square patch: 1/Q = 1/Qᵣ + tan δ + 1/Q_c', 'Unloaded Q at f₀'],
      ['f₁, f₂', 'Q(f₀/f₁ − f₁/f₀) = 1, f₂ = f₀² / f₁', 'Mode frequencies for 90° phase difference'],
      ['a, b (nearly square)', 'a = L(f₁, W = b), b = L(f₂, W = a), solved together', 'Side lengths, a/b ≈ 1 + 1/Q'],
      ['c (truncated)', 'ΔS/S = 1/(2Q), ΔS = c²', 'Corner truncation'],
      ['Zᵢₙ(f)', 'Zᵢₙ = Σᵢ Rᵢ / (1 + jQ(f/fᵢ − fᵢ/f)) + jXₚ', 'Sum of the two modal impedances'],
      ['AR', 'AR = √[(1+ρ²+√(1+ρ⁴+2ρ²cos2δ)) / (1+ρ²−√(1+ρ⁴+2ρ²cos2δ))], ρe^{jδ} = A₂/A₁', 'Axial ratio from the two mode amplitudes']
    ].concat(PATCH_EQS.slice(0, 5));
    out.s11 = {
      eff: sq.eff, f0: f0G, span: Math.max(0.04, Math.min(0.5, 5 * sq.BWq)), Z0: Z0,
      Z: function (f) { var m = modes(f), z = cadd(m[0], m[1]); return [z[0], z[1] + Xp * f / f0G]; },
      ar: function (f) { var m = modes(f); return axialRatioDB(m[0], m[1]); },
      note: 'Two-mode resonator model; orange curve = axial ratio (right axis)'
    };
    var Wx = near ? (longer === 'x' ? a : b) : sq.L, Wy = near ? (longer === 'x' ? b : a) : sq.L;
    var LeffX = Wx + 2 * dLOf(h, Wy, ereffOf(er, h, Wy)), LeffY = Wy + 2 * dLOf(h, Wx, ereffOf(er, h, Wx));
    out.pattern = {
      P: function (th, ph) { return rectPatchPower(th, ph, Wy, LeffX, h, k0) + rectPatchPower(th, ph - PI / 2, Wx, LeffY, h, k0); },
      hemi: true, cuts: [{ name: 'Cut φ = 0°', short: 'φ = 0°', phi: 0 }, { name: 'Cut φ = 90°', short: 'φ = 90°', phi: PI / 2 }],
      decor: patchDecor(Wx, Wy), peak: dB10(sq.gain), dir: sq.D0, unit: 'dBic', label: 'Peak gain ≈ ' + fmt(dB10(sq.gain), 2) + ' dBic (total power, both modes)',
      note: 'Total power of the two orthogonal modes, which add in quadrature.'
    };
    // diagram
    var s = 100 / Math.max(Wx, Wy) / mm, px = Wx * mm * s, py = Wy * mm * s, x0 = 120 - px / 2, y0p = 82 - py / 2, o = [];
    o.push('<rect x="20" y="10" width="200" height="146" rx="4" fill="' + SUBST.fill + '" stroke="' + SUBST.stroke + '" stroke-width=".8"/>');
    if (near) {
      o.push('<rect x="' + x0 + '" y="' + y0p + '" width="' + px + '" height="' + py + '" fill="' + COPPER.fill + '" stroke="' + COPPER.stroke + '" stroke-width="1.2"/>');
      if (ok) { var fy = y0 * mm * s; o.push('<circle cx="' + (x0 + fy) + '" cy="' + (y0p + py - fy) + '" r="3.5" fill="#dc2626" stroke="#fff" stroke-width="1.2"/>'); }
      o.push('<line x1="' + x0 + '" y1="' + (y0p + py) + '" x2="' + (x0 + px) + '" y2="' + y0p + '" stroke="#92400e" stroke-width=".6" stroke-dasharray="3,2"/>');
    } else {
      var cc = cut * mm * s, X1 = x0, X2 = x0 + px, Y1 = y0p, Y2 = y0p + py, pts;
      // SVG y grows downward, so the top edge is +y
      pts = rh ? [[X1 + cc, Y1], [X2, Y1], [X2, Y2 - cc], [X2 - cc, Y2], [X1, Y2], [X1, Y1 + cc]]
               : [[X1, Y1], [X2 - cc, Y1], [X2, Y1 + cc], [X2, Y2], [X1 + cc, Y2], [X1, Y2 - cc]];
      o.push('<polygon points="' + pts.map(function (p) { return p.join(','); }).join(' ') + '" fill="' + COPPER.fill + '" stroke="' + COPPER.stroke + '" stroke-width="1.2"/>');
      if (ok) o.push('<circle cx="' + (X1 + y0 * mm * s) + '" cy="' + (Y1 + py / 2) + '" r="3.5" fill="#dc2626" stroke="#fff" stroke-width="1.2"/>');
    }
    o.push(svgText(120, y0p - 4, (near ? 'x side ' : 'L = ') + fmt(Wx * mm, 2) + ' mm', { size: 9, anchor: 'middle' }));
    o.push(svgText(x0 + px + 6, 82, (near ? 'y side ' : 'L = ') + fmt(Wy * mm, 2) + ' mm', { size: 9, anchor: 'middle', rot: 90 }));
    o.push(svgText(26, 150, '+x →, +y ↑, view from +z', { size: 8, fill: '#3f7a5c' }));
    out.diagram = svgWrap(240, 162, o.join(''), 'Top view of the CP patch');
    /* Two-mode cavity field. Edge voltages of the x-directed (TM₁₀) and y-directed (TM₀₁) modes. */
    var c0 = Math.cos(PI * y0 / sq.L);
    function modeVolts(fG) {
      var m = modes(fG), zin = cadd(m[0], m[1]), Pacc = portAt(fG).Pacc, I = Math.sqrt(2 * Pacc / Math.max(zin[0], 1e-9)), vx, vy;
      if (near) { var zx = longer === 'x' ? m[0] : m[1], zy = longer === 'x' ? m[1] : m[0]; vx = cscale(zx, I / c0); vy = cscale(zy, I / c0); }
      else { var vp = rh ? m[0] : m[1], vm = rh ? m[1] : m[0]; vx = cscale(cadd(vp, vm), I / c0); vy = cscale(csub(vp, vm), I / c0); }
      return [vx, vy, I];
    }
    var LeffXp = LeffX, LeffYp = LeffY;
    out.patternAt = function (fG) {
      var kf = 2 * PI * fG * 1e9 / C0, mv = modeVolts(fG), wx = cabs2(mv[0]), wy = cabs2(mv[1]);
      return { P: function (th, ph) { return wx * rectPatchPower(th, ph, Wy, LeffXp, h, kf) + wy * rectPatchPower(th, ph - PI / 2, Wx, LeffYp, h, kf); } };
    };
    out.geom = (function () {
      var X = Wx * mm, Y = Wy * mm, H = v.hh, c = near ? 0 : cut * mm, sp = out.s11.span, e = Math.max(X, Y) / 2 + 3 * H, X1 = -X / 2, X2 = X / 2, Y1 = -Y / 2, Y2 = Y / 2, d = y0 * mm;
      var g = { name: out.tag + ', ' + v.fr + ' GHz', f0: f0G, fa: f0G * (1 - sp), fb: f0G * (1 + sp), z0: Z0, cad: true,
        sub: { er: er, tand: v.tand || 0, h: H, x0: -e, x1: e, y0: -e, y1: e }, ground: { x0: -e, x1: e, y0: -e, y1: e }, port: null,
        note: 'The port is a discrete (lumped) port from the ground to the patch at the probe position.' };
      g.parts = [near ? { kind: 'rect', name: 'patch', x0: X1, x1: X2, y0: Y1, y1: Y2, z: H }
        : { kind: 'poly', name: 'patch', z: H, pts: rh ? [[X1, Y1], [X2 - c, Y1], [X2, Y1 + c], [X2, Y2], [X1 + c, Y2], [X1, Y2 - c]] : [[X1 + c, Y1], [X2, Y1], [X2, Y2 - c], [X2 - c, Y2], [X1, Y2], [X1, Y1 + c]] }];
      if (ok) { var fp = near ? [X1 + d, Y1 + d] : [X1 + d, 0]; g.port = { p1: [fp[0], fp[1], 0], p2: [fp[0], fp[1], H] }; g.probe = [fp[0], fp[1], v.dprobe / 2]; }
      return finishGeom(g);
    })();
    out.fields = function (fG) {
      var mv = modeVolts(fG), w = 2 * PI * fG * 1e9, mg = 0.18 * Math.max(Wx, Wy), cc2 = near ? 0 : cut;
      function cut0(u, v) {
        if (near) return false;
        var xi = u + Wx / 2, yi = v + Wy / 2, L = sq.L;
        return rh ? (xi + (L - yi) < cc2 || (L - xi) + yi < cc2) : ((L - xi) + (L - yi) < cc2 || xi + yi < cc2);
      }
      function cav(u, v) {
        if (cut0(u, v)) return null;
        var a1 = rectCavity(mv[0], Wx, Wy, h, w, u, v, 0, 0, false), a2 = rectCavity(mv[1], Wx, Wy, h, w, u, v, 0, 0, true);
        if (!a1) return null;
        return { E: [[0, 0], [0, 0], cadd(a1.E[2], a2.E[2])], H: [cadd(a1.H[0], a2.H[0]), cadd(a1.H[1], a2.H[1]), [0, 0]], J: [cadd(a1.J[0], a2.J[0]), cadd(a1.J[1], a2.J[1]), [0, 0]] };
      }
      var X1 = -Wx / 2, X2 = Wx / 2, Y1 = -Wy / 2, Y2 = Wy / 2, poly;
      if (near) poly = [[X1, Y1], [X2, Y1], [X2, Y2], [X1, Y2]];
      else poly = rh ? [[X1, Y1], [X2 - cut, Y1], [X2, Y1 + cut], [X2, Y2], [X1 + cut, Y2], [X1, Y2 - cut]]
                     : [[X1 + cut, Y1], [X2, Y1], [X2, Y2 - cut], [X2 - cut, Y2], [X1, Y2], [X1, Y1 + cut]];
      var fp = near ? [X1 + y0, Y1 + y0] : [X1 + y0, 0], ol = [{ pts: poly, closed: true }];
      if (ok) ol.push({ pts: [fp], dot: 4.5 });
      var r = Math.sqrt(cabs2(mv[1]) / Math.max(cabs2(mv[0]), 1e-30)), dph = (Math.atan2(mv[1][1], mv[1][0]) - Math.atan2(mv[0][1], mv[0][0])) * 180 / PI;
      dph = ((dph + 540) % 360) - 180;
      return {
        model: 'Cavity model, two orthogonal modes (TM₁₀ along x and TM₀₁ along y) driven by one probe',
        note: 'Use "At phase ωt" with Animate to watch the current rotate. Corner truncation is applied as a mask; its small shift of the mode shapes is not modelled.',
        info: [['Mode ratio |V_y / V_x|', fmt(r, 3), ''], ['Phase of V_y relative to V_x', fmt(dph, 1), '°'], ['Axial ratio (two-mode model)', fmt(axialRatioDB(mv[0], mv[1]), 2), 'dB']],
        planes: [{
          name: 'Top view, patch plane', ul: 'x', vl: 'y', ext: [X1 - mg, X2 + mg, Y1 - mg, Y2 + mg], q: ['E', 'H', 'J'],
          E: function (u, v) { var q = cav(u, v); return q && q.E; }, H: function (u, v) { var q = cav(u, v); return q && q.H; }, J: function (u, v) { var q = cav(u, v); return q && q.J; },
          outline: ol
        }]
      };
    };
    return out;
  }
});
