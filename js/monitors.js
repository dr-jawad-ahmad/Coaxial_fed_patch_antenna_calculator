/* Field monitor and pattern-at-frequency.
   Each antenna module may return
     R.fields(fGHz)    -> { model, note, info?, planes: [{ name, ext:[u0,u1,v0,v1] (m), ul, vl, res?,
                             E(u,v), H(u,v), J(u,v)  -> [cu, cv, cn] complex or null (outside),
                             Jwire?: [{ pts: [[u,v]...], I: [complex A/m at each point] }],
                             outline: [{ pts: [[u,v]...], closed?, fill?, dot? }], q: ['E','H','J'] }] }
     R.patternAt(fGHz) -> { P(θ, φ) }   (same orientation and cuts as R.pattern)
   Fields are peak phasors for 1 W available (incident) power at the port. */
"use strict";

PL.mon = { f: null, user: false, plane: 0, q: 'E', disp: 'mag', phase: 0, scale: 'db', vmin: null, vmax: null, arrows: true, playing: false, cache: null };
PL.patView = 'gain';

/* ── Port quantities at a frequency, shared by the monitor and the pattern ── */
function portAt(fG) {
  var R = PL.R, s = R.s11, out = { f: fG, Pacc: 1, gam: null, Z: null, erad: 1 };
  if (s) {
    var z = s.Z(fG), g = cdiv([z[0] - s.Z0, z[1]], [z[0] + s.Z0, z[1]]);
    out.Z = z; out.gam = g; out.Pacc = 1 - cabs2(g); out.Z0 = s.Z0;
    out.erad = s.eff === undefined ? 1 : (typeof s.eff === 'function' ? s.eff(fG) : s.eff);
  } else if (R.pattern && R.pattern.dir) out.erad = Math.pow(10, R.pattern.peak / 10) / R.pattern.dir;
  return out;
}
function designF() { var R = PL.R; return R.f0 || (R.s11 ? R.s11.f0 : null); }

/* ── Pattern at the monitor frequency ── */
function patternFor(fG) {
  var R = PL.R, base = R.pattern, f0 = designF();
  var same = !R.patternAt || !f0 || Math.abs(fG - f0) < 1e-9 * f0;
  var spec = {}; for (var k in base) spec[k] = base[k];
  var D = base.dir;
  if (!same) {
    var p = R.patternAt(fG), nT = base.hemi ? 90 : 120, nP = 180;
    if (!PL.patD0 || PL.patD0.R !== R) PL.patD0 = { R: R, d: numDirectivity(base.P, base.hemi, nT, nP).D };
    var d1 = numDirectivity(p.P, base.hemi, nT, nP);
    spec.P = p.P; spec.Pmax = d1.Pmax;
    if (D) D = D * d1.D / PL.patD0.d;
  }
  var port = portAt(fG), un = base.unit || 'dBi';
  if (D) {
    var g = D * port.erad, val = PL.patView === 'dir' ? D : PL.patView === 'real' ? g * Math.max(port.Pacc, 1e-12) : g;
    spec.peak = dB10(val);
    var name = PL.patView === 'dir' ? 'Directivity' : PL.patView === 'real' ? 'Realized gain' : 'Gain';
    spec.label = name + ' ' + fmt(spec.peak, 2) + ' ' + un + ' at ' + (+fG.toPrecision(6)) + ' GHz' + (PL.patView !== 'dir' ? ' · D ' + fmt(dB10(D), 2) + ' ' + un : '');
    spec.qname = name;
  }
  spec.fG = fG;
  return spec;
}

/* ── Monitor UI glue ── */
function monitorUpdate(R) {
  var card = document.getElementById('card-mon'), f0 = designF(), patF = document.getElementById('pat-f-wrap');
  patF.classList.toggle('hidden', !R.patternAt || !f0);
  document.getElementById('pat-view').classList.toggle('hidden', !R.pattern || !R.pattern.dir);
  if (!PL.mon.user || !(PL.mon.f > 0)) PL.mon.f = f0;
  if (f0) { document.getElementById('pat-f').value = +PL.mon.f.toPrecision(6); document.getElementById('mon-f').value = +PL.mon.f.toPrecision(6); }
  card.classList.toggle('hidden', !R.fields);
  PL.mon.cache = null;
  if (R.fields) { buildPlaneSelect(); computeMonitor(); }
}
function setMonF(v, src) {
  var f = parseFloat(v);
  if (!(f > 0)) return;
  PL.mon.f = f; PL.mon.user = true;
  if (src !== 'pat') document.getElementById('pat-f').value = v;
  if (src !== 'mon') document.getElementById('mon-f').value = v;
  if (PL.R.pattern) { preparePattern(); draw3D(); drawCuts(); updatePatternText(); }
  if (PL.R.fields) { PL.mon.cache = null; computeMonitor(); }
}
function resetMonF() { PL.mon.user = false; PL.mon.f = designF(); setMonF(String(+PL.mon.f.toPrecision(6))); PL.mon.user = false; }
function setPatView(v) { PL.patView = v; preparePattern(); draw3D(); drawCuts(); updatePatternText(); }
function buildPlaneSelect() {
  var sp = PL.R.fields(PL.mon.f), sel = document.getElementById('mon-plane'), q = PL.mon.q;
  var ok = sp.planes.map(function (p, i) { return [p, i]; }).filter(function (x) { return x[0].q.indexOf(q) >= 0; });
  if (!ok.length) { PL.mon.q = 'E'; return buildPlaneSelect(); }
  if (!ok.some(function (x) { return x[1] === PL.mon.plane; })) PL.mon.plane = ok[0][1];
  sel.innerHTML = ok.map(function (x) { return '<option value="' + x[1] + '"' + (x[1] === PL.mon.plane ? ' selected' : '') + '>' + x[0].name + '</option>'; }).join('');
  ['E', 'H', 'J'].forEach(function (k) {
    var has = sp.planes.some(function (p) { return p.q.indexOf(k) >= 0; });
    document.getElementById('mq-' + k).disabled = !has;
    document.getElementById('mq-' + k).checked = PL.mon.q === k;
  });
}
function setMonQ(q) { PL.mon.q = q; PL.mon.vmin = PL.mon.vmax = null; PL.mon.cache = null; buildPlaneSelect(); computeMonitor(); }
function setMonPlane(i) { PL.mon.plane = +i; PL.mon.vmin = PL.mon.vmax = null; PL.mon.cache = null; computeMonitor(); }
function setMonScale(s) { PL.mon.scale = s; PL.mon.vmin = PL.mon.vmax = null; drawMonitor(); }
function setMonRange() {
  var a = parseFloat(document.getElementById('mon-min').value), b = parseFloat(document.getElementById('mon-max').value);
  PL.mon.vmin = isFinite(a) ? a : null; PL.mon.vmax = isFinite(b) ? b : null; drawMonitor();
}
function autoMonRange() { PL.mon.vmin = PL.mon.vmax = null; drawMonitor(); }
function toggleMonPlay(btn) {
  PL.mon.playing = !PL.mon.playing; btn.textContent = PL.mon.playing ? 'Pause' : 'Animate';
  if (PL.mon.playing) { PL.mon.disp = 'inst'; document.getElementById('md-inst').checked = true; step(); }
  function step() {
    if (!PL.mon.playing) return;
    PL.mon.phase = (PL.mon.phase + 6) % 360; document.getElementById('mon-ph').value = PL.mon.phase;
    drawMonitor(); requestAnimationFrame(step);
  }
}

/* ── Sampling ── */
function computeMonitor() {
  var t0 = performance.now(), sp = PL.R.fields(PL.mon.f), pl = sp.planes[PL.mon.plane], q = PL.mon.q;
  if (!pl) { PL.mon.plane = 0; pl = sp.planes[0]; }
  var e = pl.ext, du = e[1] - e[0], dv = e[3] - e[2], N = pl.res || 150;
  var nu = du >= dv ? N : Math.max(20, Math.round(N * du / dv)), nv = du >= dv ? Math.max(20, Math.round(N * dv / du)) : N;
  var data = null, wire = null;
  if (q === 'J' && pl.Jwire) wire = pl.Jwire;
  else {
    var fn = pl[q]; data = new Float64Array(nu * nv * 6); var mask = new Uint8Array(nu * nv);
    for (var j = 0; j < nv; j++) {
      var v = e[3] - (j + 0.5) * dv / nv;
      for (var i = 0; i < nu; i++) {
        var u = e[0] + (i + 0.5) * du / nu, c = fn(u, v), o = (j * nu + i) * 6;
        if (!c) continue;
        mask[j * nu + i] = 1;
        data[o] = c[0][0]; data[o + 1] = c[0][1]; data[o + 2] = c[1][0]; data[o + 3] = c[1][1]; data[o + 4] = c[2][0]; data[o + 5] = c[2][1];
      }
    }
  }
  PL.mon.cache = { sp: sp, pl: pl, nu: nu, nv: nv, data: data, mask: mask, wire: wire, ms: performance.now() - t0 };
  monitorInfo(sp);
  drawMonitor();
}
function cellValue(d, o, inst, wt) {
  if (!inst) return Math.sqrt(d[o] * d[o] + d[o + 1] * d[o + 1] + d[o + 2] * d[o + 2] + d[o + 3] * d[o + 3] + d[o + 4] * d[o + 4] + d[o + 5] * d[o + 5]);
  var c = Math.cos(wt), s = Math.sin(wt), a = d[o] * c - d[o + 1] * s, b = d[o + 2] * c - d[o + 3] * s, n = d[o + 4] * c - d[o + 5] * s;
  return Math.sqrt(a * a + b * b + n * n);
}
function turbo(t) {
  t = Math.min(1, Math.max(0, t));
  var r = 34.61 + t * (1172.33 - t * (10793.56 - t * (33300.12 - t * (38394.49 - t * 14825.05))));
  var g = 23.31 + t * (557.33 + t * (1225.33 - t * (3574.96 - t * (1073.77 + t * 707.56))));
  var b = 27.2 + t * (3211.1 - t * (15327.97 - t * (27814 - t * (22569.18 - t * 6838.66))));
  return [Math.max(0, Math.min(255, r)), Math.max(0, Math.min(255, g)), Math.max(0, Math.min(255, b))];
}
var MON_UNITS = { E: 'V/m', H: 'A/m', J: 'A/m' }, MON_NAMES = { E: '|E|', H: '|H|', J: '|J_s|' };

function drawMonitor(hover) {
  var C = PL.mon.cache; if (!C) return;
  var cv = document.getElementById('cMon'), S = setupCanvas(cv), ctx = S.ctx, pl = C.pl, e = pl.ext, q = PL.mon.q;
  var inst = PL.mon.disp === 'inst', wt = PL.mon.phase * PI / 180, dB = PL.mon.scale === 'db';
  var m = { l: 64, r: 104, t: 16, b: 50 }, AW = S.w - m.l - m.r, AH = S.h - m.t - m.b;
  var du = e[1] - e[0], dv = e[3] - e[2], sc = Math.min(AW / du, AH / dv), W = du * sc, H = dv * sc, x0 = (S.w - (W + m.l + m.r)) / 2 + m.l, y0 = m.t + (AH - H) / 2;
  var X = function (u) { return x0 + (u - e[0]) * sc; }, Y = function (v) { return y0 + (e[3] - v) * sc; };
  // values and auto range (99th percentile so the singular points at wires and edges do not dominate)
  var vals = [], i, k;
  if (C.data) {
    for (k = 0; k < C.nu * C.nv; k++) if (C.mask[k]) vals.push(cellValue(C.data, k * 6, inst, wt));
  } else C.wire.forEach(function (w) { w.I.forEach(function (c) { vals.push(inst ? Math.abs(c[0] * Math.cos(wt) - c[1] * Math.sin(wt)) : cabs(c)); }); });
  var sorted = vals.slice().sort(function (a, b) { return a - b; }), top = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * (C.data ? 0.99 : 1) ))] || 1;
  if (!C.data && sorted.length) top = sorted[sorted.length - 1];
  var magTop = top;
  if (inst && C.data) { var mv = []; for (k = 0; k < C.nu * C.nv; k++) if (C.mask[k]) mv.push(cellValue(C.data, k * 6, false, 0)); mv.sort(function (a, b) { return a - b; }); magTop = mv[Math.floor(mv.length * 0.99)] || top; }
  if (inst && !C.data) { magTop = 0; C.wire.forEach(function (w) { w.I.forEach(function (c) { magTop = Math.max(magTop, cabs(c)); }); }); }
  var autoMax = dB ? Math.ceil(20 * Math.log10(magTop || 1e-12)) : niceCeil(magTop), autoMin = dB ? autoMax - 40 : 0;
  var vmax = PL.mon.vmax !== null ? PL.mon.vmax : autoMax, vmin = PL.mon.vmin !== null ? PL.mon.vmin : autoMin;
  if (!(vmax > vmin)) vmax = vmin + 1;
  if (document.activeElement !== document.getElementById('mon-min')) document.getElementById('mon-min').value = +vmin.toPrecision(4);
  if (document.activeElement !== document.getElementById('mon-max')) document.getElementById('mon-max').value = +vmax.toPrecision(4);
  var norm = function (x) { var y = dB ? 20 * Math.log10(Math.max(x, 1e-30)) : x; return (y - vmin) / (vmax - vmin); };

  ctx.fillStyle = '#f1f5f9'; ctx.fillRect(x0, y0, W, H);
  if (C.data) {
    var img = ctx.createImageData(C.nu, C.nv), px = img.data;
    for (k = 0; k < C.nu * C.nv; k++) {
      if (!C.mask[k]) { px[k * 4 + 3] = 0; continue; }
      var col = turbo(norm(cellValue(C.data, k * 6, inst, wt)));
      px[k * 4] = col[0]; px[k * 4 + 1] = col[1]; px[k * 4 + 2] = col[2]; px[k * 4 + 3] = 255;
    }
    var off = document.createElement('canvas'); off.width = C.nu; off.height = C.nv; off.getContext('2d').putImageData(img, 0, 0);
    ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(off, x0, y0, W, H); ctx.restore();
  }
  // outlines
  (pl.outline || []).forEach(function (o) {
    ctx.beginPath();
    if (o.dot) { ctx.arc(X(o.pts[0][0]), Y(o.pts[0][1]), o.dot, 0, 2 * PI); ctx.fillStyle = o.fill || '#dc2626'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.stroke(); return; }
    o.pts.forEach(function (p, j) { if (j) ctx.lineTo(X(p[0]), Y(p[1])); else ctx.moveTo(X(p[0]), Y(p[1])); });
    if (o.closed) ctx.closePath();
    if (o.fill) { ctx.fillStyle = o.fill; ctx.fill(); }
    ctx.strokeStyle = o.stroke || 'rgba(15,23,42,.75)'; ctx.lineWidth = o.width || 1.4; ctx.setLineDash(o.dash || []); ctx.stroke(); ctx.setLineDash([]);
  });
  // wire currents
  if (!C.data) {
    C.wire.forEach(function (w) {
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(5, Math.min(12, (w.width || 0) * sc));
      for (var s = 0; s < w.pts.length - 1; s++) {
        var c1 = w.I[s], c2 = w.I[s + 1], a1 = inst ? Math.abs(c1[0] * Math.cos(wt) - c1[1] * Math.sin(wt)) : cabs(c1), a2 = inst ? Math.abs(c2[0] * Math.cos(wt) - c2[1] * Math.sin(wt)) : cabs(c2);
        var col = turbo(norm((a1 + a2) / 2));
        ctx.strokeStyle = 'rgb(' + col.map(Math.round).join(',') + ')';
        ctx.beginPath(); ctx.moveTo(X(w.pts[s][0]), Y(w.pts[s][1])); ctx.lineTo(X(w.pts[s + 1][0]), Y(w.pts[s + 1][1])); ctx.stroke();
      }
    });
  }
  // arrows of the in-plane part, at phase ωt
  if (PL.mon.arrows && C.data) {
    var step = 26, cs = W / C.nu, arrowMax = 0, arr = [], aw = wt;
    if (!inst) {   // magnitude view: draw arrows at the phase where the in-plane field is largest overall
      var sr = 0, si = 0;
      for (k = 0; k < C.nu * C.nv; k++) if (C.mask[k]) {
        var d = C.data, b = k * 6;
        sr += d[b] * d[b] - d[b + 1] * d[b + 1] + d[b + 2] * d[b + 2] - d[b + 3] * d[b + 3];
        si += 2 * (d[b] * d[b + 1] + d[b + 2] * d[b + 3]);
      }
      aw = -0.5 * Math.atan2(si, sr);
    }
    for (var py = y0 + step / 2; py < y0 + H; py += step) for (var pxx = x0 + step / 2; pxx < x0 + W; pxx += step) {
      var ci = Math.floor((pxx - x0) / cs), cj = Math.floor((py - y0) / cs), kk = cj * C.nu + ci;
      if (ci < 0 || cj < 0 || ci >= C.nu || cj >= C.nv || !C.mask[kk]) continue;
      var o = kk * 6, c0 = Math.cos(aw), s0 = Math.sin(aw), au = C.data[o] * c0 - C.data[o + 1] * s0, av = C.data[o + 2] * c0 - C.data[o + 3] * s0, am = Math.hypot(au, av);
      arr.push([pxx, py, au, av, am]); if (am > arrowMax) arrowMax = am;
    }
    var ref = magTop || arrowMax;
    ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 1.4;
    arr.forEach(function (a) {
      var len = Math.min(1, Math.sqrt(a[4] / ref)) * step * 0.85; if (len < 3) return;
      var ux = a[2] / a[4], uy = -a[3] / a[4], hx = a[0] + ux * len / 2, hy = a[1] + uy * len / 2, tx = a[0] - ux * len / 2, ty = a[1] - uy * len / 2;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - ux * 5 - uy * 3, hy - uy * 5 + ux * 3); ctx.lineTo(hx - ux * 5 + uy * 3, hy - uy * 5 - ux * 3); ctx.closePath(); ctx.fill();
    });
  }
  // axes in mm
  ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1; ctx.strokeRect(x0, y0, W, H);
  ctx.fillStyle = '#475569'; ctx.font = '12px ' + FONT;
  var tick = niceStep(Math.max(du, dv) * 1e3 / 7);
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (var t = Math.ceil(e[0] * 1e3 / tick) * tick; t <= e[1] * 1e3 + 1e-9; t += tick) ctx.fillText(+t.toPrecision(6), X(t / 1e3), y0 + H + 6);
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (t = Math.ceil(e[2] * 1e3 / tick) * tick; t <= e[3] * 1e3 + 1e-9; t += tick) ctx.fillText(+t.toPrecision(6), x0 - 6, Y(t / 1e3));
  ctx.fillStyle = '#334155'; ctx.font = '600 13px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillText(pl.ul + ' (mm)', x0 + W / 2, y0 + H + 24);
  ctx.save(); ctx.translate(x0 - 52, y0 + H / 2); ctx.rotate(-PI / 2); ctx.textBaseline = 'middle'; ctx.fillText(pl.vl + ' (mm)', 0, 0); ctx.restore();
  // colour bar
  var bx = x0 + W + 26, by = Math.max(m.t + 18, y0), bh = Math.min(S.h - m.t - m.b - 30, y0 + H - by);
  for (i = 0; i < bh; i++) { var cc = turbo(1 - i / bh); ctx.fillStyle = 'rgb(' + cc.map(Math.round).join(',') + ')'; ctx.fillRect(bx, by + i, 16, 1.5); }
  ctx.strokeStyle = '#94a3b8'; ctx.strokeRect(bx, by, 16, bh);
  ctx.fillStyle = '#334155'; ctx.font = '12px ' + FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  for (i = 0; i <= 5; i++) { var val = vmax - (vmax - vmin) * i / 5; ctx.fillText(fmtScale(val, dB), bx + 21, by + bh * i / 5); }
  ctx.font = '600 12px ' + FONT; ctx.textAlign = 'center';
  ctx.fillText(dB ? 'dB' + (q === 'E' ? 'V/m' : 'A/m') : MON_UNITS[q], bx + 8, by - 11);
  PL.mon.geo = { x0: x0, y0: y0, W: W, H: H, sc: sc, e: e };
  var rd = document.getElementById('mon-read');
  var peak = 0; vals.forEach(function (x) { if (x > peak) peak = x; });
  var base = MON_NAMES[q] + (inst ? ' at ωt = ' + Math.round(PL.mon.phase) + '°' : ' (peak amplitude)') + ': max ' + fmtSI(peak, MON_UNITS[q]) +
    (C.data ? ', 99th percentile ' + fmtSI(top, MON_UNITS[q]) : '') + '.';
  if (hover) {
    var hu = e[0] + (hover[0] - x0) / sc, hv = e[3] - (hover[1] - y0) / sc;
    if (hu >= e[0] && hu <= e[1] && hv >= e[2] && hv <= e[3] && C.data) {
      var hi = Math.floor((hu - e[0]) / du * C.nu), hj = Math.floor((e[3] - hv) / dv * C.nv), hk = hj * C.nu + hi;
      base = pl.ul + ' = ' + (hu * 1e3).toFixed(2) + ' mm, ' + pl.vl + ' = ' + (hv * 1e3).toFixed(2) + ' mm: ' + MON_NAMES[q] + ' = ' + (C.mask[hk] ? fmtSI(cellValue(C.data, hk * 6, inst, wt), MON_UNITS[q]) : 'outside the modelled region');
    }
  }
  rd.textContent = base;
}
function niceCeil(x) { if (!(x > 0)) return 1; var p = Math.pow(10, Math.floor(Math.log10(x))), n = x / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
function fmtScale(v, dB) { if (dB) return v.toFixed(Math.abs(v) < 10 ? 1 : 0); var a = Math.abs(v); return a === 0 ? '0' : a >= 1e4 || a < 0.01 ? v.toExponential(1) : +v.toPrecision(3) + ''; }
function fmtSI(v, u) { var a = Math.abs(v); return (a >= 1e4 || (a < 0.01 && a > 0) ? v.toExponential(2) : v.toPrecision(4)) + ' ' + u; }

function monitorInfo(sp) {
  var p = portAt(PL.mon.f), R = PL.R, tiles = [];
  if (p.Z) {
    var gm = Math.sqrt(cabs2(p.gam));
    tiles.push(['Input impedance', fmtZ(p.Z), ''], ['S₁₁', fmt(20 * Math.log10(Math.max(gm, 1e-6)), 2), 'dB'], ['VSWR', gm < 1 ? fmt((1 + gm) / (1 - gm), 3) : '∞', ''],
      ['Accepted power', fmt(p.Pacc, 4), 'W (of 1 W)']);
  }
  tiles.push(['Radiation efficiency', fmt(p.erad * 100, 1), '%'], ['Total efficiency', fmt(p.erad * p.Pacc * 100, 1), '%']);
  if (R.pattern && R.pattern.dir) {
    var keep = PL.patView, un = R.pattern.unit || 'dBi';
    PL.patView = 'gain'; var g = patternFor(PL.mon.f).peak; PL.patView = keep;
    tiles.push(['Gain', fmt(g, 2), un], ['Realized gain', fmt(g + 10 * Math.log10(Math.max(p.Pacc, 1e-12)), 2), un]);
  }
  (sp.info || []).forEach(function (t) { tiles.push(t); });
  document.getElementById('mon-info').innerHTML = tiles.map(function (t) {
    return '<div class="m"><div class="ml">' + t[0] + '</div><div><span class="mv mv-sm">' + t[1] + '</span> <span class="mu">' + t[2] + '</span></div></div>';
  }).join('');
  document.getElementById('mon-note').innerHTML = '<b>Model:</b> ' + sp.model + '. ' + (sp.note || '') + ' Fields are peak values for 1 W available power at the port (the mismatch at this frequency is included).';
  document.getElementById('mon-sub').textContent = 'At ' + (+PL.mon.f.toPrecision(6)) + ' GHz';
}

function updatePatternText() {
  var p = PL.pat && PL.pat.spec; if (!p) return;
  var u = p.peak !== undefined ? (p.unit || 'dBi') : 'dB', nm = (p.qname || 'Gain') + (PL.patView === 'real' ? '' : '');
  document.getElementById('p3d-sub').textContent = (p.peak !== undefined ? nm + ' in ' + u + ', peak ' + p.peak.toFixed(2) + ' ' + u + ', 40 dB range' : 'Relative dB') + (p.fG ? ', ' + (+p.fG.toPrecision(6)) + ' GHz' : '') + '. Drag to rotate.';
  document.getElementById('pcut-sub').textContent = p.peak !== undefined ? nm + ' in ' + u + ' (outer ring = peak ' + p.peak.toFixed(2) + ' ' + u + ')' : 'Relative dB';
}

(function () {
  var cv = document.getElementById('cMon');
  cv.addEventListener('mousemove', function (e) { var r = this.getBoundingClientRect(); if (PL.mon.cache && !PL.mon.playing) drawMonitor([e.clientX - r.left, e.clientY - r.top]); });
  cv.addEventListener('mouseleave', function () { if (PL.mon.cache && !PL.mon.playing) drawMonitor(); });
  window.addEventListener('resize', function () { setTimeout(function () { if (PL.mon.cache) drawMonitor(); }, 130); });
})();
