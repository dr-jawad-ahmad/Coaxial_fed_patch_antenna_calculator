/* Generic plots: S11 / return loss, 3D radiation pattern and 2D polar cuts.
   Each antenna module returns a result R with:
     R.s11     = { f0, span, Z(fGHz) -> [re, im], Z0, points?, ar?(fGHz) -> AR dB, note? }  (or null)
     R.pattern = { P(θ, φ) -> power, hemi, cuts: [{ name, phi, label }], decor?, axisNote? }  (or null) */
"use strict";

var PL = { R: null, userRange: false, view: { az: -0.75, el: 0.45 }, FLOOR: -40, s11: null, pat: null };
var FONT = '"Inter","Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif';

function setupCanvas(cv) {
  var dpr = window.devicePixelRatio || 1;
  if (!cv.dataset.h) cv.dataset.h = cv.getAttribute('height');
  var w = cv.clientWidth || 600, h = +cv.dataset.h;
  if (cv.dataset.square) h = Math.min(h, w);
  cv.style.height = h + 'px';
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  var ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx: ctx, w: w, h: h };
}
function niceStep(x) {
  var p10 = Math.pow(10, Math.floor(Math.log10(x))), n = x / p10;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * p10;
}
var VIR = [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]];
function cmap(t, k) {
  k = k || 1;
  t = Math.min(1, Math.max(0, t)) * (VIR.length - 1);
  var i = Math.min(VIR.length - 2, Math.floor(t)), f = t - i, a = VIR[i], b = VIR[i + 1];
  return 'rgb(' + Math.round(k * (a[0] + (b[0] - a[0]) * f)) + ',' + Math.round(k * (a[1] + (b[1] - a[1]) * f)) + ',' + Math.round(k * (a[2] + (b[2] - a[2]) * f)) + ')';
}

function updatePlots(R) {
  PL.R = R;
  var s11Card = document.getElementById('card-s11'), patRow = document.getElementById('row-pattern');
  s11Card.classList.toggle('hidden', !R.s11);
  document.getElementById('row-imp').classList.toggle('hidden', !R.s11);
  patRow.classList.toggle('hidden', !R.pattern);
  document.getElementById('plots-note').innerHTML = R.plotsNote || '';
  document.getElementById('plots-note').classList.toggle('hidden', !R.plotsNote);
  if (R.s11) {
    document.getElementById('s11-sub').textContent = R.s11.note || '';
    if (!PL.userRange) {
      var span = R.s11.span || 0.1, f0 = R.s11.f0;
      document.getElementById('fstart').value = +(f0 * (1 - span)).toPrecision(5);
      document.getElementById('fstop').value = +(f0 * (1 + span)).toPrecision(5);
    }
    computeS11();
  }
  if (R.pattern) {
    var u = R.pattern.peak !== undefined ? (R.pattern.unit || 'dBi') : 'dB';
    document.getElementById('p3d-sub').textContent = (R.pattern.peak !== undefined ? 'Gain in ' + u + ', peak ' + R.pattern.peak.toFixed(2) + ' ' + u + ', 40 dB range' : 'Relative dB') + '. Drag to rotate.';
    document.getElementById('pcut-sub').textContent = R.pattern.peak !== undefined ? 'Gain in ' + u + ' (outer ring = peak ' + R.pattern.peak.toFixed(2) + ' ' + u + ')' : 'Relative dB';
    preparePattern(); draw3D(); drawCuts();
  }
}

/* ── S11 ── */
function computeS11() {
  var s = PL.R.s11, fa = parseFloat(document.getElementById('fstart').value), fb = parseFloat(document.getElementById('fstop').value);
  if (!(fa > 0) || !(fb > fa)) { PL.s11 = { err: 'Enter a start frequency above 0 and a stop frequency above it.' }; drawS11(); return; }
  var N = s.points || 601, F = [], D = [], A = [], Zs = [], G = [], E = [];
  for (var i = 0; i < N; i++) {
    var f = fa + (fb - fa) * i / (N - 1), z = s.Z(f);
    var g = cdiv([z[0] - s.Z0, z[1]], [z[0] + s.Z0, z[1]]), g2 = cabs2(g);
    F.push(f); D.push(Math.max(-60, 10 * Math.log10(g2))); Zs.push(z); G.push(g);
    E.push(s.eff === undefined ? NaN : (typeof s.eff === 'function' ? s.eff(f) : s.eff));
    if (s.ar) A.push(s.ar(f));
  }
  PL.s11 = { F: F, D: D, A: s.ar ? A : null, fa: fa, fb: fb, Z: Zs, G: G, E: E, Z0: s.Z0 };
  PL.hk = undefined;
  drawS11(); drawImpedance();
}
function drawS11(hoverX) {
  var cv = document.getElementById('cS11'), S = setupCanvas(cv), ctx = S.ctx, d = PL.s11, rd = document.getElementById('s11-read');
  if (!d) return;
  if (d.err) { rd.textContent = d.err; return; }
  var F = d.F, D = d.D, N = F.length, fa = d.fa, fb = d.fb;
  var dmin = Math.min.apply(null, D), imin = D.indexOf(dmin);
  var yMin = Math.min(-30, Math.floor((dmin - 3) / 10) * 10), yMax = 0;
  var hasAR = !!d.A;
  var m = { l: 62, r: hasAR ? 58 : 18, t: 18, b: 48 }, W = S.w - m.l - m.r, H = S.h - m.t - m.b;
  var X = function (f) { return m.l + (f - fa) / (fb - fa) * W; };
  var Yp = function (v) { return m.t + (yMax - v) / (yMax - yMin) * H; };
  var arMax = 12, Ya = function (v) { return m.t + (arMax - Math.min(v, arMax)) / arMax * H; };

  var lo = null, hi = null;
  for (var i = 0; i < N; i++) if (D[i] <= -10) { if (lo === null) lo = F[i]; hi = F[i]; }
  if (lo !== null) { ctx.fillStyle = 'rgba(37,99,235,.08)'; ctx.fillRect(X(lo), m.t, X(hi) - X(lo), H); }

  ctx.font = '13px ' + FONT; ctx.fillStyle = '#475569'; ctx.lineWidth = 1;
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (var v = yMax; v >= yMin; v -= 5) {
    ctx.beginPath(); ctx.moveTo(m.l, Yp(v)); ctx.lineTo(m.l + W, Yp(v));
    ctx.strokeStyle = v % 10 === 0 ? '#e2e8f0' : '#f1f5f9'; ctx.stroke();
    if (v % 10 === 0) ctx.fillText(v, m.l - 8, Yp(v));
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
  ctx.save(); ctx.translate(16, m.t + H / 2); ctx.rotate(-PI / 2); ctx.textBaseline = 'middle'; ctx.fillStyle = '#2563eb'; ctx.fillText('|S₁₁| (dB)', 0, 0); ctx.restore();
  if (hasAR) {
    ctx.font = '13px ' + FONT; ctx.fillStyle = '#c2410c'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (v = 0; v <= arMax; v += 3) ctx.fillText(v, m.l + W + 8, Ya(v));
    ctx.save(); ctx.translate(S.w - 12, m.t + H / 2); ctx.rotate(PI / 2); ctx.textAlign = 'center'; ctx.font = '600 14px ' + FONT; ctx.fillText('Axial ratio (dB)', 0, 0); ctx.restore();
  }

  ctx.setLineDash([6, 5]); ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(m.l, Yp(-10)); ctx.lineTo(m.l + W, Yp(-10)); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#dc2626'; ctx.font = '12px ' + FONT; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
  ctx.fillText('−10 dB', m.l + W - 6, Yp(-10) - 3);

  ctx.save(); ctx.beginPath(); ctx.rect(m.l, m.t, W, H); ctx.clip();
  if (hasAR) {
    ctx.setLineDash([2, 4]); ctx.strokeStyle = 'rgba(194,65,12,.6)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(m.l, Ya(3)); ctx.lineTo(m.l + W, Ya(3)); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = '#ea580c'; ctx.lineWidth = 2.2; ctx.beginPath();
    for (i = 0; i < N; i++) { if (i) ctx.lineTo(X(F[i]), Ya(d.A[i])); else ctx.moveTo(X(F[i]), Ya(d.A[i])); }
    ctx.stroke();
  }
  ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.beginPath();
  for (i = 0; i < N; i++) { var px = X(F[i]), py = Yp(D[i]); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
  ctx.stroke(); ctx.restore();

  var mx = X(F[imin]), my = Yp(dmin);
  ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(mx, my, 4.5, 0, 2 * PI); ctx.fill();
  ctx.font = '600 13px ' + FONT; ctx.textBaseline = 'top';
  ctx.textAlign = mx > m.l + W * 0.75 ? 'right' : 'left';
  ctx.fillText(F[imin].toFixed(dec + 2) + ' GHz, ' + dmin.toFixed(1) + ' dB', mx + (ctx.textAlign === 'left' ? 8 : -8), Math.min(my + 6, m.t + H - 18));

  if (hoverX !== undefined && hoverX >= m.l && hoverX <= m.l + W) {
    var k = Math.round((hoverX - m.l) / W * (N - 1)), hx = X(F[k]);
    ctx.strokeStyle = 'rgba(15,23,42,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(hx, m.t); ctx.lineTo(hx, m.t + H); ctx.stroke();
    ctx.fillStyle = '#2563eb'; ctx.beginPath(); ctx.arc(hx, Yp(D[k]), 4.5, 0, 2 * PI); ctx.fill();
    ctx.fillStyle = '#0f172a'; ctx.font = '600 13px ' + FONT; ctx.textBaseline = 'bottom';
    ctx.textAlign = hx > m.l + W * 0.7 ? 'right' : 'left';
    ctx.fillText(F[k].toFixed(dec + 2) + ' GHz: ' + D[k].toFixed(2) + ' dB' + (hasAR ? ', AR ' + d.A[k].toFixed(2) + ' dB' : ''),
      hx + (ctx.textAlign === 'left' ? 8 : -8), m.t + 18);
  }
  PL.s11geo = { m: m, W: W };

  var bw = lo !== null && lo > fa && hi < fb
    ? '−10 dB bandwidth: ' + lo.toFixed(dec + 2) + ' – ' + hi.toFixed(dec + 2) + ' GHz (' + ((hi - lo) * 1000).toPrecision(4) + ' MHz, ' + ((hi - lo) / F[imin] * 100).toFixed(2) + ' %).'
    : (lo === null ? 'S₁₁ does not reach −10 dB in this range.' : 'The −10 dB band extends past the plotted range; widen it.');
  var arTxt = '';
  if (hasAR) {
    var amin = Math.min.apply(null, d.A), ia = d.A.indexOf(amin), al = null, ah = null;
    for (i = 0; i < N; i++) if (d.A[i] <= 3) { if (al === null) al = F[i]; ah = F[i]; }
    arTxt = ' Best axial ratio ' + amin.toFixed(2) + ' dB at ' + F[ia].toFixed(dec + 2) + ' GHz' +
      (al !== null ? '; 3 dB AR band ' + ((ah - al) / F[ia] * 100).toFixed(2) + ' %.' : '.');
  }
  rd.textContent = 'Minimum ' + dmin.toFixed(1) + ' dB at ' + F[imin].toFixed(dec + 2) + ' GHz. ' + bw + arTxt;
}

/* ── Pattern sampling, shared by 3D and cuts ── */
function preparePattern() {
  var p = PL.R.pattern, nT = p.res ? p.res[0] : 36, nP = p.res ? p.res[1] : 72, tMax = p.hemi ? PI / 2 : PI, grid = [], mx = 0;
  for (var i = 0; i <= nT; i++) {
    var th = tMax * i / nT, row = [];
    for (var j = 0; j <= nP; j++) { var v = p.P(th, 2 * PI * j / nP); row.push(v); if (v > mx) mx = v; }
    grid.push(row);
  }
  if (p.Pmax && p.Pmax > mx) mx = p.Pmax;
  PL.pat = { grid: grid, nT: nT, nP: nP, tMax: tMax, max: mx };
}
function relDB(v) { return Math.max(PL.FLOOR, 10 * Math.log10(Math.max(v / PL.pat.max, 1e-12))); }

function draw3D() {
  var cv = document.getElementById('c3d'), S = setupCanvas(cv), ctx = S.ctx, P = PL.pat, pat = PL.R.pattern;
  if (!P) return;
  var pts = [];
  for (var i = 0; i <= P.nT; i++) {
    var th = P.tMax * i / P.nT, row = [];
    for (var j = 0; j <= P.nP; j++) {
      var ph = 2 * PI * j / P.nP, db = relDB(P.grid[i][j]), rr = (db - PL.FLOOR) / -PL.FLOOR;
      row.push({ x: rr * Math.sin(th) * Math.cos(ph), y: rr * Math.sin(th) * Math.sin(ph), z: rr * Math.cos(th), db: db });
    }
    pts.push(row);
  }
  var ca = Math.cos(PL.view.az), sa = Math.sin(PL.view.az), ce = Math.cos(PL.view.el), se = Math.sin(PL.view.el);
  var cx = S.w * 0.46, cy = S.h * (pat.hemi ? 0.62 : 0.5), sc = Math.min(S.w * 0.34, S.h * (pat.hemi ? 0.5 : 0.36));
  function proj(x, y, z) {
    var xr = x * ca - y * sa, yr = x * sa + y * ca;
    return { X: cx + sc * xr, Y: cy - sc * (yr * se + z * ce), d: -yr * ce + z * se };
  }
  var Lx = -ce * sa - 0.35 * ca, Ly = -ce * ca + 0.35 * sa, Lz = se + 0.5, Ln = Math.hypot(Lx, Ly, Lz);
  Lx /= Ln; Ly /= Ln; Lz /= Ln;
  var polys = [];
  if (pat.hemi) {
    var g = 1.15;
    polys.push({ p: [proj(-g, -g, 0), proj(g, -g, 0), proj(g, g, 0), proj(-g, g, 0)], d: -9, fill: 'rgba(148,163,184,.22)', stroke: 'rgba(100,116,139,.5)' });
  }
  (pat.decor || []).forEach(function (q) {
    polys.push({ p: q.pts.map(function (v) { return proj(v[0], v[1], v[2]); }), d: q.front ? 9 : -8.9, fill: q.fill || 'rgba(217,119,6,.75)', stroke: q.stroke || '#b45309', line: q.line });
  });
  for (i = 0; i < P.nT; i++) for (j = 0; j < P.nP; j++) {
    var a = pts[i][j], b = pts[i][j + 1], c = pts[i + 1][j + 1], e = pts[i + 1][j];
    var q = [proj(a.x, a.y, a.z), proj(b.x, b.y, b.z), proj(c.x, c.y, c.z), proj(e.x, e.y, e.z)];
    var ux = c.x - a.x, uy = c.y - a.y, uz = c.z - a.z, vx = e.x - b.x, vy = e.y - b.y, vz = e.z - b.z;
    var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz) || 1;
    var shade = 0.62 + 0.38 * Math.abs((nx * Lx + ny * Ly + nz * Lz) / nl);
    var col = cmap(((a.db + b.db + c.db + e.db) / 4 - PL.FLOOR) / -PL.FLOOR, shade);
    polys.push({ p: q, d: (q[0].d + q[1].d + q[2].d + q[3].d) / 4, fill: col, stroke: col });
  }
  polys.sort(function (u, v) { return u.d - v.d; });
  ctx.lineWidth = 0.6; ctx.lineJoin = 'round';
  polys.forEach(function (o) {
    ctx.beginPath(); ctx.moveTo(o.p[0].X, o.p[0].Y);
    for (var k = 1; k < o.p.length; k++) ctx.lineTo(o.p[k].X, o.p[k].Y);
    if (o.line) { ctx.strokeStyle = o.stroke; ctx.lineWidth = o.line; ctx.stroke(); ctx.lineWidth = 0.6; return; }
    ctx.closePath(); ctx.fillStyle = o.fill; ctx.fill(); ctx.strokeStyle = o.stroke; ctx.stroke();
  });
  var O = proj(0, 0, 0);
  [['x', 1.35, 0, 0, '#dc2626'], ['y', 0, 1.35, 0, '#16a34a'], ['z', 0, 0, 1.3, '#2563eb']].forEach(function (A) {
    var Pp = proj(A[1], A[2], A[3]);
    ctx.strokeStyle = A[4]; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(O.X, O.Y); ctx.lineTo(Pp.X, Pp.Y); ctx.stroke();
    ctx.fillStyle = A[4]; ctx.font = '700 15px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(A[0], Pp.X + (Pp.X - O.X) * 0.08, Pp.Y + (Pp.Y - O.Y) * 0.08);
  });
  var bx = S.w - 46, by = 30, bh = S.h - 90;
  for (var k = 0; k < bh; k++) { ctx.fillStyle = cmap(1 - k / bh); ctx.fillRect(bx, by + k, 14, 1.2); }
  ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1; ctx.strokeRect(bx, by, 14, bh);
  ctx.fillStyle = '#334155'; ctx.font = '12px ' + FONT; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  var pk = pat.peak !== undefined ? pat.peak : 0, un = pat.peak !== undefined ? (pat.unit || 'dBi') : 'dB';
  for (var dv = 0; dv >= PL.FLOOR; dv -= 10) ctx.fillText((pk + dv).toFixed(dv === 0 ? 1 : 0), bx - 5, by + bh * (dv / PL.FLOOR));
  ctx.textAlign = 'center'; ctx.font = '600 12px ' + FONT; ctx.fillText(un, bx + 7, by - 14);
  ctx.textAlign = 'left'; ctx.font = '600 13px ' + FONT; ctx.fillStyle = '#334155';
  if (pat.label) ctx.fillText(pat.label, 12, S.h - 16);
}

(function () {
  var cv = document.getElementById('c3d'), drag = null;
  cv.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, y: e.clientY, az: PL.view.az, el: PL.view.el }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', function (e) {
    if (!drag) return;
    PL.view.az = drag.az - (e.clientX - drag.x) * 0.01;
    PL.view.el = Math.max(-1.5, Math.min(1.5, drag.el + (e.clientY - drag.y) * 0.01));
    draw3D();
  });
  ['pointerup', 'pointercancel'].forEach(function (n) { cv.addEventListener(n, function () { drag = null; }); });
  var s = document.getElementById('cS11');
  s.addEventListener('mousemove', function (e) {
    if (!PL.s11 || PL.s11.err || !PL.s11geo) return;
    var g = PL.s11geo, x = e.clientX - this.getBoundingClientRect().left;
    PL.hk = x >= g.m.l && x <= g.m.l + g.W ? Math.round((x - g.m.l) / g.W * (PL.s11.F.length - 1)) : undefined;
    drawS11(x); drawImpedance();
  });
  s.addEventListener('mouseleave', function () { if (PL.s11) { PL.hk = undefined; drawS11(); drawImpedance(); } });
  var rsz;
  window.addEventListener('resize', function () {
    clearTimeout(rsz);
    rsz = setTimeout(function () { if (!PL.R) return; if (PL.R.s11) { drawS11(); drawImpedance(); } if (PL.R.pattern) { draw3D(); drawCuts(); } }, 120);
  });
})();

/* ── 2D polar cuts ── */
function cutValue(cut, tDeg) {
  var p = PL.R.pattern;
  if (cut.theta !== undefined) return relDB(p.P(cut.theta, tDeg * PI / 180));
  var phi = cut.phi, th = Math.abs(tDeg) * PI / 180, ph = tDeg < 0 ? phi + PI : phi;
  if (p.hemi && th > PI / 2) return PL.FLOOR;
  return relDB(p.P(th, ph));
}
function cutHPBW(cut) {
  var vals = [], best = -1e9, ib = 0;
  for (var t = -180; t <= 180; t += 0.25) { var v = cutValue(cut, t); vals.push(v); if (v > best) { best = v; ib = vals.length - 1; } }
  var n = vals.length, l = ib, r = ib;
  while (l > 0 && vals[l] > best - 3) l--;
  while (r < n - 1 && vals[r] > best - 3) r++;
  if (vals[l] > best - 3 || vals[r] > best - 3) return NaN;
  return (r - l) * 0.25;
}
function drawPolar(id, cut, color) {
  var cv = document.getElementById(id), S = setupCanvas(cv), ctx = S.ctx, hemi = PL.R.pattern.hemi && cut.theta === undefined, FL = PL.FLOOR;
  var cx = S.w / 2, cy = S.h / 2 + 4, R = Math.min(S.w, S.h) / 2 - 30;
  var rad = function (db) { return R * (Math.max(db, FL) - FL) / -FL; };
  if (hemi) { ctx.fillStyle = 'rgba(148,163,184,.12)'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, PI); ctx.fill(); }
  ctx.lineWidth = 1; ctx.font = '11px ' + FONT;
  for (var d = 0; d >= FL; d -= 10) {
    ctx.beginPath(); ctx.arc(cx, cy, rad(d), 0, 2 * PI); ctx.strokeStyle = d === 0 ? '#94a3b8' : '#e2e8f0'; ctx.stroke();
    if (d > FL) { var pk = PL.R.pattern.peak || 0; ctx.fillStyle = '#64748b'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText((pk + d).toFixed(d === 0 ? 1 : 0), cx + 3, cy - rad(d) - 1); }
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '12px ' + FONT;
  for (var a = -180; a < 180; a += 30) {
    var ar = a * PI / 180;
    ctx.strokeStyle = '#eef2f7'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + R * Math.sin(ar), cy - R * Math.cos(ar)); ctx.stroke();
    ctx.fillStyle = '#475569'; ctx.fillText(a + '°', cx + (R + 16) * Math.sin(ar), cy - (R + 14) * Math.cos(ar));
  }
  if (hemi) {
    ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.stroke();
    ctx.fillStyle = '#64748b'; ctx.font = '11px ' + FONT; ctx.fillText('ground plane', cx, cy + 14);
  }
  ctx.strokeStyle = color; ctx.fillStyle = color.replace('rgb', 'rgba').replace(')', ',.12)'); ctx.lineWidth = 2.4;
  ctx.beginPath();
  var lim = hemi ? 90 : 180;
  for (var t = -lim; t <= lim; t += 0.25) {
    var tr = t * PI / 180, rr = rad(cutValue(cut, t)), x = cx + rr * Math.sin(tr), y = cy - rr * Math.cos(tr);
    if (t === -lim) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  if (hemi) ctx.lineTo(cx, cy);
  ctx.closePath(); ctx.fill(); ctx.stroke();
}
function drawCuts() {
  var cuts = PL.R.pattern.cuts, cols = ['rgb(37,99,235)', 'rgb(13,148,136)'], txt = [];
  cuts.forEach(function (c, i) {
    document.getElementById('cut' + i + '-t').textContent = c.name;
    drawPolar('cut' + i, c, cols[i]);
    var bw = cutHPBW(c), hemiCut = PL.R.pattern.hemi && c.theta === undefined;
    txt.push(c.short + ' ' + (hemiCut && bw >= 179 ? 'about 180° (no 3 dB drop above the ground)' : isFinite(bw) ? bw.toFixed(1) + '°' : 'none (never 3 dB down)'));
  });
  document.getElementById('pat-note').textContent = 'Half-power beamwidth: ' + txt.join(', ') + '. ' + (PL.R.pattern.note || '');
}
