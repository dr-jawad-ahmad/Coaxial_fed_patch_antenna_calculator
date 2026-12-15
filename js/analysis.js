/* Impedance views built from the S11 sweep: Smith chart, VSWR, Z(f) = R + jX,
   radiation and total efficiency. They share the sweep and the hover marker with the S11 plot. */
"use strict";

PL.aux = 'vswr';

function drawImpedance() {
  if (!PL.s11 || PL.s11.err) return;
  drawSmith(); drawAux();
}
function fmtZ(z) { return z[0].toFixed(1) + (z[1] >= 0 ? ' + j' : ' − j') + Math.abs(z[1]).toFixed(1) + ' Ω'; }
function vswrOf(g) { var m = Math.sqrt(cabs2(g)); return m >= 1 ? Infinity : (1 + m) / (1 - m); }
function bestIndex(d) { var b = 0; for (var i = 1; i < d.D.length; i++) if (d.D[i] < d.D[b]) b = i; return b; }
function fDec(d) { var step = niceStep((d.fb - d.fa) / 8); return Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) + 2; }

/* ── Smith chart ── */
function drawSmith() {
  var cv = document.getElementById('cSmith'), S = setupCanvas(cv), ctx = S.ctx, d = PL.s11;
  var R = Math.min(S.w, S.h) / 2 - 26, cx = S.w / 2, cy = S.h / 2;
  var P = function (g) { return [cx + R * g[0], cy - R * g[1]]; };
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * PI); ctx.fillStyle = '#fbfdff'; ctx.fill();
  ctx.clip();
  ctx.lineWidth = 1; ctx.strokeStyle = '#dbe3ee';
  [0.2, 0.5, 1, 2, 5].forEach(function (r) {   // constant resistance
    ctx.beginPath(); ctx.arc(cx + R * r / (1 + r), cy, R / (1 + r), 0, 2 * PI); ctx.stroke();
  });
  [0.2, 0.5, 1, 2, 5].forEach(function (x) {   // constant reactance
    [x, -x].forEach(function (xx) { ctx.beginPath(); ctx.arc(cx + R, cy - R / xx, R / Math.abs(xx), 0, 2 * PI); ctx.stroke(); });
  });
  ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.stroke();
  // VSWR = 2 circle
  ctx.setLineDash([5, 4]); ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(cx, cy, R / 3, 0, 2 * PI); ctx.stroke(); ctx.setLineDash([]);
  // locus
  ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2.4; ctx.lineJoin = 'round'; ctx.beginPath();
  d.G.forEach(function (g, i) { var p = P(g); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
  ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * PI); ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.2; ctx.stroke();
  // labels
  ctx.fillStyle = '#64748b'; ctx.font = '11px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  [0, 0.2, 0.5, 1, 2, 5].forEach(function (r) { var gx = (r - 1) / (r + 1); ctx.fillText(r === 0 ? '0' : String(r), cx + R * gx + (r === 0 ? 7 : 0), cy + 3); });
  ctx.textBaseline = 'middle';
  [0.2, 0.5, 1, 2, 5].forEach(function (x) {
    [x, -x].forEach(function (xx) {
      var g = cdiv([-1, xx], [1, xx]);   // z = jx on the rim: Γ = (jx − 1)/(jx + 1)
      ctx.fillText((xx > 0 ? '+j' : '−j') + Math.abs(xx), cx + (R + 15) * g[0], cy - (R + 12) * g[1]);
    });
  });
  // markers: start, stop, best match, hover
  var n = d.G.length, s0 = P(d.G[0]), s1 = P(d.G[n - 1]), ib = bestIndex(d), pb = P(d.G[ib]);
  ctx.fillStyle = '#0f766e'; ctx.fillRect(s0[0] - 4, s0[1] - 4, 8, 8);
  ctx.fillStyle = '#7c3aed'; ctx.beginPath(); ctx.moveTo(s1[0], s1[1] - 5); ctx.lineTo(s1[0] + 5, s1[1] + 4); ctx.lineTo(s1[0] - 5, s1[1] + 4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(pb[0], pb[1], 4.5, 0, 2 * PI); ctx.fill();
  if (PL.hk !== undefined) {
    var ph = P(d.G[PL.hk]);
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(ph[0], ph[1], 6, 0, 2 * PI); ctx.stroke();
  }
  var dec = fDec(d), k = PL.hk !== undefined ? PL.hk : ib, z = d.Z[k], g = d.G[k];
  document.getElementById('smith-read').textContent = (PL.hk !== undefined ? '' : 'Best match: ') + d.F[k].toFixed(dec) + ' GHz: Z = ' + fmtZ(z) +
    ', |Γ| = ' + Math.sqrt(cabs2(g)).toFixed(3) + ' ∠ ' + (Math.atan2(g[1], g[0]) * 180 / PI).toFixed(1) + '°. Square = start, triangle = stop, red circle = VSWR 2.';
  document.getElementById('smith-sub').textContent = 'Normalized to Z₀ = ' + d.Z0 + ' Ω, ' + d.fa + ' – ' + d.fb + ' GHz';
  PL.smithGeo = { cx: cx, cy: cy, R: R };
}

/* ── VSWR / impedance / efficiency versus frequency ── */
function linePlot(cv, F, series, y0, y1, opt) {
  var S = setupCanvas(cv), ctx = S.ctx, fa = F[0], fb = F[F.length - 1];
  var m = { l: 62, r: 18, t: 18, b: 48 }, W = S.w - m.l - m.r, H = S.h - m.t - m.b;
  var X = function (f) { return m.l + (f - fa) / (fb - fa) * W; }, Y = function (v) { return m.t + (y1 - v) / (y1 - y0) * H; };
  ctx.font = '13px ' + FONT; ctx.fillStyle = '#475569'; ctx.lineWidth = 1;
  var ys = opt.ystep || niceStep((y1 - y0) / 6), yd = Math.max(0, -Math.floor(Math.log10(ys) + 1e-9));
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (var v = Math.ceil(y0 / ys - 1e-9) * ys; v <= y1 + 1e-9; v += ys) {
    ctx.beginPath(); ctx.moveTo(m.l, Y(v)); ctx.lineTo(m.l + W, Y(v)); ctx.strokeStyle = '#e2e8f0'; ctx.stroke();
    ctx.fillText(v.toFixed(yd), m.l - 8, Y(v));
  }
  var step = niceStep((fb - fa) / 8), dec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (var t = Math.ceil(fa / step - 1e-9) * step; t <= fb + 1e-9; t += step) {
    ctx.beginPath(); ctx.moveTo(X(t), m.t); ctx.lineTo(X(t), m.t + H); ctx.strokeStyle = '#eef2f7'; ctx.stroke();
    ctx.fillText(t.toFixed(dec), X(t), m.t + H + 8);
  }
  ctx.strokeStyle = '#94a3b8'; ctx.strokeRect(m.l, m.t, W, H);
  ctx.fillStyle = '#334155'; ctx.font = '600 14px ' + FONT;
  ctx.fillText('Frequency (GHz)', m.l + W / 2, m.t + H + 28);
  ctx.save(); ctx.translate(16, m.t + H / 2); ctx.rotate(-PI / 2); ctx.textBaseline = 'middle'; ctx.fillText(opt.ylabel, 0, 0); ctx.restore();
  (opt.hlines || []).forEach(function (hl) {
    if (hl[0] < y0 || hl[0] > y1) return;
    ctx.setLineDash([6, 5]); ctx.strokeStyle = hl[1]; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(m.l, Y(hl[0])); ctx.lineTo(m.l + W, Y(hl[0])); ctx.stroke(); ctx.setLineDash([]);
    if (hl[2]) { ctx.fillStyle = hl[1]; ctx.font = '12px ' + FONT; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.fillText(hl[2], m.l + W - 6, Y(hl[0]) - 3); }
  });
  ctx.save(); ctx.beginPath(); ctx.rect(m.l, m.t, W, H); ctx.clip();
  series.forEach(function (sr) {
    ctx.strokeStyle = sr.color; ctx.lineWidth = sr.width || 2.4; ctx.lineJoin = 'round'; ctx.setLineDash(sr.dash || []);
    ctx.beginPath(); var on = false;
    for (var i = 0; i < F.length; i++) {
      var y = sr.y[i]; if (!isFinite(y)) { on = false; continue; }
      y = Math.max(y0 - (y1 - y0), Math.min(y1 + (y1 - y0), y));
      if (on) ctx.lineTo(X(F[i]), Y(y)); else ctx.moveTo(X(F[i]), Y(y)); on = true;
    }
    ctx.stroke(); ctx.setLineDash([]);
  });
  ctx.restore();
  // legend
  var lx = m.l + 10, ly = m.t + 10;
  ctx.font = '600 12px ' + FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  series.forEach(function (sr) {
    if (!sr.label) return;
    ctx.strokeStyle = sr.color; ctx.lineWidth = 2.4; ctx.setLineDash(sr.dash || []);
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + 20, ly); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#334155'; ctx.fillText(sr.label, lx + 26, ly); ly += 18;
  });
  if (opt.hk !== undefined) {
    var hx = X(F[opt.hk]);
    ctx.strokeStyle = 'rgba(15,23,42,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(hx, m.t); ctx.lineTo(hx, m.t + H); ctx.stroke();
    series.forEach(function (sr) {
      var y = sr.y[opt.hk]; if (!isFinite(y) || y < y0 || y > y1) return;
      ctx.fillStyle = sr.color; ctx.beginPath(); ctx.arc(hx, Y(y), 4.5, 0, 2 * PI); ctx.fill();
    });
  }
  return { m: m, W: W };
}

function drawAux() {
  var d = PL.s11; if (!d || d.err) return;
  var cv = document.getElementById('cAux'), mode = PL.aux, F = d.F, n = F.length, dec = fDec(d), ib = bestIndex(d), k = PL.hk !== undefined ? PL.hk : ib;
  var title = document.getElementById('aux-title'), sub = document.getElementById('aux-sub'), rd = document.getElementById('aux-read'), geo;
  var effOk = d.E.some(isFinite);
  document.getElementById('aux-eff').disabled = !effOk;
  if (mode === 'eff' && !effOk) mode = 'vswr';
  if (mode === 'vswr') {
    var V = d.G.map(vswrOf), vmin = Math.min.apply(null, V.filter(isFinite)), top = vmin < 4 ? 6 : Math.min(30, Math.ceil(vmin * 2));
    title.textContent = 'VSWR'; sub.textContent = 'Voltage standing-wave ratio on a ' + d.Z0 + ' Ω line';
    geo = linePlot(cv, F, [{ y: V, color: '#2563eb', width: 2.6 }], 1, top, { ylabel: 'VSWR', hlines: [[2, '#dc2626', 'VSWR 2'], [1.5, '#f59e0b', 'VSWR 1.5']], hk: PL.hk, ystep: top <= 6 ? 0.5 : undefined });
    var lo = null, hi = null;
    for (var i = 0; i < n; i++) if (V[i] <= 2) { if (lo === null) lo = F[i]; hi = F[i]; }
    rd.textContent = F[k].toFixed(dec) + ' GHz: VSWR ' + (isFinite(V[k]) ? V[k].toFixed(3) : '∞') + '. ' +
      (lo === null ? 'VSWR stays above 2 in this range.' : 'VSWR ≤ 2 from ' + lo.toFixed(dec) + ' to ' + hi.toFixed(dec) + ' GHz (' + ((hi - lo) / F[ib] * 100).toFixed(2) + ' %).');
  } else if (mode === 'z') {
    var Rr = d.Z.map(function (z) { return z[0]; }), Xx = d.Z.map(function (z) { return z[1]; });
    var all = Rr.concat(Xx).concat([0, d.Z0]), lo2 = Math.min.apply(null, all), hi2 = Math.max.apply(null, all), pad = (hi2 - lo2) * 0.06 || 1;
    title.textContent = 'Input impedance Z = R + jX'; sub.textContent = 'At the feed point, in ohms';
    geo = linePlot(cv, F, [{ y: Rr, color: '#2563eb', label: 'R (resistance)' }, { y: Xx, color: '#ea580c', label: 'X (reactance)' }], lo2 - pad, hi2 + pad,
      { ylabel: 'Impedance (Ω)', hlines: [[d.Z0, '#0f766e', 'Z₀ = ' + d.Z0 + ' Ω'], [0, '#64748b', '']], hk: PL.hk });
    var xr = null;
    for (i = 1; i < n; i++) if (Xx[i - 1] * Xx[i] <= 0 && Xx[i - 1] !== Xx[i]) { xr = F[i - 1] + (F[i] - F[i - 1]) * Xx[i - 1] / (Xx[i - 1] - Xx[i]); break; }
    rd.textContent = F[k].toFixed(dec) + ' GHz: Z = ' + fmtZ(d.Z[k]) + '. ' + (xr !== null ? 'X = 0 at ' + xr.toFixed(dec) + ' GHz.' : 'X does not cross zero in this range.');
  } else {
    var Er = d.E.map(function (e) { return e * 100; }), Et = d.E.map(function (e, j) { return e * (1 - cabs2(d.G[j])) * 100; });
    title.textContent = 'Efficiency'; sub.textContent = 'Radiation efficiency and total efficiency = radiation × (1 − |Γ|²)' + (PL.R.s11.effNote ? ' (' + PL.R.s11.effNote + ')' : '');
    geo = linePlot(cv, F, [{ y: Er, color: '#0f766e', label: 'Radiation efficiency', dash: [7, 4] }, { y: Et, color: '#2563eb', label: 'Total efficiency' }], 0, 100,
      { ylabel: 'Efficiency (%)', hk: PL.hk, ystep: 10 });
    var tmax = Math.max.apply(null, Et), it = Et.indexOf(tmax);
    rd.textContent = F[k].toFixed(dec) + ' GHz: radiation ' + Er[k].toFixed(1) + ' %, total ' + Et[k].toFixed(1) + ' % (' + (10 * Math.log10(Math.max(Et[k] / 100, 1e-12))).toFixed(2) +
      ' dB). Best total ' + tmax.toFixed(1) + ' % at ' + F[it].toFixed(dec) + ' GHz.';
  }
  PL.auxGeo = geo;
}

(function () {
  var a = document.getElementById('cAux'), s = document.getElementById('cSmith');
  function setHover(k) { if (PL.hk === k) return; PL.hk = k; drawS11(k === undefined ? undefined : PL.s11geo.m.l + k / (PL.s11.F.length - 1) * PL.s11geo.W); drawImpedance(); }
  a.addEventListener('mousemove', function (e) {
    if (!PL.s11 || PL.s11.err || !PL.auxGeo) return;
    var g = PL.auxGeo, x = e.clientX - this.getBoundingClientRect().left;
    setHover(x >= g.m.l && x <= g.m.l + g.W ? Math.round((x - g.m.l) / g.W * (PL.s11.F.length - 1)) : undefined);
  });
  s.addEventListener('mousemove', function (e) {
    if (!PL.s11 || PL.s11.err || !PL.smithGeo) return;
    var r = this.getBoundingClientRect(), g = PL.smithGeo, gx = (e.clientX - r.left - g.cx) / g.R, gy = -(e.clientY - r.top - g.cy) / g.R, best = 1e9, bk;
    PL.s11.G.forEach(function (G, i) { var dd = (G[0] - gx) * (G[0] - gx) + (G[1] - gy) * (G[1] - gy); if (dd < best) { best = dd; bk = i; } });
    setHover(best < 0.01 ? bk : undefined);
  });
  [a, s].forEach(function (el) { el.addEventListener('mouseleave', function () { if (PL.s11 && !PL.s11.err) setHover(undefined); }); });
})();
