/* Wideband printed antennas from empirical design rules (marked approximate). */
"use strict";

var UWB_PLOTS_NOTE = '<b>Plots are not shown for this antenna:</b> its impedance and pattern change across a very wide band and depend on the ground plane and feed details, which closed-form models cannot predict reliably. Use these dimensions as a starting point in a full-wave simulator.';

registerAntenna({
  id: 'uwbmono', name: 'UWB printed disc monopole', group: 'Wideband', approx: true,
  inputs: [
    { id: 'fl', label: 'Lower band edge f_L (GHz)', val: 3.1, step: 0.1, min: 0.1 }
  ].concat(substrateInputs(4.4, 1.6, 0.02)).concat([
    { id: 'gap', label: 'Feed gap p, disc to ground (mm)', val: 1, step: 0.1, min: 0.05 },
    { id: 'z0', label: 'Feed impedance Z₀ (Ω)', val: 50, step: 1, min: 1 }
  ]),
  compute: function (v) {
    if (!(v.fl > 0) || !(v.er >= 1) || !(v.hh > 0) || !(v.gap > 0)) return { error: 'Enter positive values.' };
    var kf = Math.sqrt((v.er + 1) / 2);
    var sum = 7.2 / (v.fl * kf);            // L + r + p, in cm
    var a = (sum - v.gap / 10) / 2.25;       // cm; disc: L = 2a, r = a/4
    if (!(a > 0)) return { error: 'The feed gap is too large for this frequency.' };
    var amm = a * 10, h = v.hh * 1e-3, W0 = microstripWidth(v.z0, v.er, h) * 1e3, lamL = C0 / (v.fl * 1e9) * 1e3;
    var Lg = Math.max(amm * 0.9, lamL / 8), Ws = 2 * amm + lamL / 6, Ls = Lg + v.gap + 2 * amm + 2;
    var out = {
      tag: 'Printed circular-disc monopole · UWB (≈)', warnings: [],
      sections: [
        sec('Radiator', [
          item('Disc radius a', fmt(amm, 2), 'mm', 'f_L = 7.2 / [(L + r + p) k] GHz, cm'),
          item('Disc diameter', fmt(2 * amm, 2), 'mm', 'L = 2a'),
          item('Equivalent cylinder radius r', fmt(amm / 4, 2), 'mm', 'r = a/4 (equal area)'),
          item('Feed gap p', fmt(v.gap, 2), 'mm', 'disc bottom to ground edge'),
          item('Substrate factor k', fmt(kf, 3), '', '√((εᵣ + 1)/2)')
        ]),
        sec('Feed and board (starting values)', [
          item('Feed line width W₀', fmt(W0, 2), 'mm', 'microstrip for Z₀'),
          item('Partial ground length Lg', fmt(Lg, 1), 'mm', 'tune for matching'),
          item('Board width', fmt(Ws, 1), 'mm', '≈ 2a + λ_L/6'),
          item('Board length', fmt(Ls, 1), 'mm', 'Lg + p + 2a + margin'),
          item('Expected band', fmt(v.fl, 2) + ' – ~' + fmt(v.fl * 3.5, 1), 'GHz', 'typically > 3:1')
        ])
      ],
      ok: 'Disc radius ≈ ' + fmt(amm, 2) + ' mm for a lower band edge of ' + v.fl + ' GHz',
      note: 'The lower band edge follows from treating the disc as an equivalent cylindrical monopole (Agrawal et al.). The upper edge, the matching and the pattern depend mostly on the feed gap and the partial ground, so tune Lg and p in a simulator. The pattern is roughly omnidirectional (like a dipole) at the low end and becomes irregular at the high end.',
      eqs: [
        ['f_L', 'f_L = 7.2 / [(L + r + p) · k] GHz, dimensions in cm', 'Lower band edge of a planar monopole'],
        ['Disc', 'L = 2a, r = a/4 (from 2πrL = πa²)', 'Equivalent cylinder of a circular disc'],
        ['k', 'k = √εₑff ≈ √((εᵣ + 1)/2)', 'Printed-substrate correction'],
        ['W₀', 'Wheeler/Hammerstad microstrip synthesis', 'Feed line']
      ],
      s11: null, pattern: null, plotsNote: UWB_PLOTS_NOTE
    };
    var o = [], s = Math.min(150 / Ls, 150 / Ws), x0 = 120 - Ws * s / 2, y0 = 6;
    o.push('<rect x="' + x0 + '" y="' + y0 + '" width="' + Ws * s + '" height="' + Ls * s + '" fill="' + SUBST.fill + '" stroke="' + SUBST.stroke + '"/>');
    o.push('<rect x="' + x0 + '" y="' + (y0 + Ls * s - Lg * s) + '" width="' + Ws * s + '" height="' + Lg * s + '" fill="#94a3b8" fill-opacity=".45" stroke="#64748b" stroke-dasharray="3,2"/>');
    var cy = y0 + Ls * s - (Lg + v.gap + amm) * s;
    o.push('<rect x="' + (120 - W0 * s / 2) + '" y="' + (cy + amm * s - 1) + '" width="' + W0 * s + '" height="' + ((Lg + v.gap) * s + 1) + '" fill="' + COPPER.fill + '" stroke="' + COPPER.stroke + '" stroke-width=".6"/>');
    o.push('<circle cx="120" cy="' + cy + '" r="' + amm * s + '" fill="' + COPPER.fill + '" stroke="' + COPPER.stroke + '" stroke-width="1.2"/>');
    o.push(svgText(120, cy + 3, '2a = ' + fmt(2 * amm, 1) + ' mm', { size: 9, anchor: 'middle' }));
    o.push(svgText(x0 + 4, y0 + Ls * s - 4, 'partial ground (back side)', { size: 8, fill: '#334155' }));
    out.diagram = svgWrap(240, 165, o.join(''), 'UWB disc monopole');
    return out;
  }
});

registerAntenna({
  id: 'vivaldi', name: 'Vivaldi (tapered slot)', group: 'Wideband', approx: true,
  inputs: [
    { id: 'fl', label: 'Lower frequency f_L (GHz)', val: 2, step: 0.1, min: 0.1 },
    { id: 'fh', label: 'Upper frequency f_H (GHz)', val: 12, step: 0.1, min: 0.1 }
  ].concat(substrateInputs(3.55, 0.508, 0.0037)).concat([
    { id: 'ws', label: 'Slot width at the throat w_s (mm)', val: 0.3, step: 0.05, min: 0.05 },
    { id: 'rr', label: 'Taper opening rate R (1/mm)', val: 0.06, step: 0.005, min: 0.001 }
  ]),
  compute: function (v) {
    if (!(v.fl > 0) || !(v.fh > v.fl) || !(v.er >= 1) || !(v.hh > 0) || !(v.ws > 0) || !(v.rr > 0)) return { error: 'Enter positive values with f_H above f_L.' };
    var lamL = C0 / (v.fl * 1e9) * 1e3, lamH = C0 / (v.fh * 1e9) * 1e3;
    var Wap = lamL / 2, Lt = lamL, R = v.rr;
    var E = Math.exp(R * Lt), c1 = (Wap / 2 - v.ws / 2) / (E - 1), c2 = (v.ws / 2 * E - Wap / 2) / (E - 1);
    var eeff = 1 + (v.er - 1) / 2 * 0.5;   // rough average for a slot on a thin substrate
    var Ws = Wap + lamH, Ls = Lt + lamL / 4;
    var pts = [];
    for (var i = 0; i <= 10; i++) { var x = Lt * i / 10; pts.push([x, c1 * Math.exp(R * x) + c2]); }
    var w = [];
    if (v.ws > lamH / 8) w.push('The throat slot is wide compared with λ at f_H; narrow it to extend the upper band.');
    var out = {
      tag: 'Vivaldi tapered-slot antenna (≈)', warnings: w,
      sections: [
        sec('Taper', [
          item('Aperture width W_ap', fmt(Wap, 1), 'mm', '≥ λ_L / 2'),
          item('Taper length L_t', fmt(Lt, 1), 'mm', '≈ λ_L (longer gives more gain)'),
          item('Throat slot width w_s', fmt(v.ws, 2), 'mm', 'sets the feed impedance and f_H'),
          item('Opening rate R', fmt(R, 3), '1/mm', ''),
          item('c₁', fmt(c1, 5), 'mm', '(W_ap/2 − w_s/2) / (e^{RL} − 1)'),
          item('c₂', fmt(c2, 4), 'mm', '(w_s/2 · e^{RL} − W_ap/2) / (e^{RL} − 1)')
        ]),
        sec('Board (starting values)', [
          item('Board width', fmt(Ws, 1), 'mm', 'W_ap + λ_H'),
          item('Board length', fmt(Ls, 1), 'mm', 'L_t + λ_L/4 (stub and feed)'),
          item('Slotline stub', fmt(lamH * 1e0 / 4 / Math.sqrt(eeff), 1), 'mm', '≈ λg/4 at f_H, circular stub'),
          item('Bandwidth ratio', fmt(v.fh / v.fl, 2) + ' : 1', '', ''),
          item('Typical gain', '6 – 12', 'dBi', 'rises with frequency')
        ]),
        sec('Taper profile y(x) = ±(c₁e^{Rx} + c₂)', pts.filter(function (_, i) { return i % 2 === 0; }).map(function (p) { return item('x = ' + fmt(p[0], 1) + ' mm', fmt(p[1], 3), 'mm', 'half-width'); }))
      ],
      ok: 'Exponential taper from ' + fmt(v.ws, 2) + ' mm to ' + fmt(Wap, 1) + ' mm over ' + fmt(Lt, 1) + ' mm',
      note: 'The lower frequency is set mainly by the aperture width and taper length, the upper one by the throat slot and the microstrip-to-slot transition. The rules here are the common starting points; the feed transition must be designed and tuned in a simulator.',
      eqs: [
        ['Taper', 'y(x) = ±(c₁ e^{Rx} + c₂), y(0) = w_s/2, y(L_t) = W_ap/2', 'Exponential profile'],
        ['c₁, c₂', 'c₁ = (W_ap/2 − w_s/2)/(e^{RL_t} − 1), c₂ = (w_s/2 · e^{RL_t} − W_ap/2)/(e^{RL_t} − 1)', 'Profile constants'],
        ['W_ap', 'W_ap ≳ λ_L / 2', 'Aperture sets the lowest frequency'],
        ['L_t', 'L_t ≳ λ_L / 2 … λ_L', 'Longer tapers give better match and gain']
      ],
      s11: null, pattern: null, plotsNote: UWB_PLOTS_NOTE
    };
    var o = [], s = Math.min(220 / Ls, 150 / Ws), x0 = 10, cy = 80, path1 = [], path2 = [];
    o.push('<rect x="' + x0 + '" y="' + (cy - Ws * s / 2) + '" width="' + Ls * s + '" height="' + Ws * s + '" fill="' + COPPER.fill + '" stroke="' + COPPER.stroke + '"/>');
    var xs0 = x0 + (Ls - Lt) * s;
    for (var j = 0; j <= 60; j++) { var xx = Lt * j / 60, yy = c1 * Math.exp(R * xx) + c2; path1.push((xs0 + xx * s).toFixed(1) + ',' + (cy - yy * s).toFixed(1)); path2.push((xs0 + xx * s).toFixed(1) + ',' + (cy + yy * s).toFixed(1)); }
    o.push('<polygon points="' + path1.join(' ') + ' ' + path2.reverse().join(' ') + '" fill="' + SUBST.fill + '" stroke="' + COPPER.stroke + '"/>');
    o.push('<circle cx="' + (xs0 - lamH / 6 * s) + '" cy="' + cy + '" r="' + Math.max(3, lamH / 6 * s) + '" fill="' + SUBST.fill + '" stroke="' + COPPER.stroke + '"/>');
    o.push(svgText(x0 + Ls * s - 2, cy + 3, 'beam →', { size: 9, anchor: 'end', fill: '#1d4ed8' }));
    o.push(svgText(x0 + Ls * s / 2, 158, 'W_ap = ' + fmt(Wap, 1) + ' mm, L_t = ' + fmt(Lt, 1) + ' mm', { size: 9, anchor: 'middle' }));
    out.diagram = svgWrap(240, 162, o.join(''), 'Vivaldi layout');
    out.diagramTitle = 'Layout — top view (to scale)';
    return out;
  }
});
