/* Compare two designs side by side: snapshots A and B (kept in localStorage), a table of the
   computed values, overlaid S11 and overlaid pattern cuts. Works across antenna types. */
"use strict";

var CMP = { A: null, B: null };
try { var saved = JSON.parse(localStorage.getItem('antennaCompare') || '{}'); CMP.A = saved.A || null; CMP.B = saved.B || null; } catch (e) { /* storage off */ }
var CMP_COL = { A: '#2563eb', B: '#ea580c' };

function snapshot() {
  var R = PL.R, a = ANT.current, v = parsedVals(), s = { type: a.id, name: a.name, tag: R.tag || a.name, vals: JSON.parse(JSON.stringify(ANT.vals[a.id])), time: Date.now() };
  s.inputs = a.inputs.filter(function (f) { return f.type !== 'preset' && !(f.show && !f.show(v)); }).map(function (f) {
    var raw = ANT.vals[a.id][f.id], txt = raw;
    if (f.options) f.options.forEach(function (o) { if (o[0] === raw) txt = o[1]; });
    return [f.label, String(txt)];
  });
  s.results = [];
  (R.sections || []).forEach(function (sc) { sc.items.forEach(function (it) { s.results.push([sc.title, it.l, it.v, it.u]); }); });
  if (PL.s11 && !PL.s11.err && R.s11) s.s11 = { F: PL.s11.F.slice(), D: PL.s11.D.slice(), Z0: PL.s11.Z0 };
  if (R.pattern && PL.pat) {
    var spec = PL.pat.spec;
    s.pat = { peak: spec.peak || 0, unit: spec.unit || 'dBi', q: spec.qname || 'Gain', hemi: !!spec.hemi, f: spec.fG || null, cuts: spec.cuts.map(function (c) {
      var vals = []; for (var t = -180; t <= 180; t += 1) vals.push(cutValue(c, t)); return { name: c.name, hemi: spec.hemi && c.theta === undefined, vals: vals };
    }) };
  }
  return s;
}
function saveDesign(slot) {
  CMP[slot] = snapshot();
  try { localStorage.setItem('antennaCompare', JSON.stringify({ A: CMP.A, B: CMP.B })); } catch (e) { /* storage full or off */ }
  drawCompare();
}
function clearDesign(slot) { CMP[slot] = null; try { localStorage.setItem('antennaCompare', JSON.stringify({ A: CMP.A, B: CMP.B })); } catch (e) { /* ignore */ } drawCompare(); }
function loadDesign(slot) {
  var s = CMP[slot]; if (!s || !ANT.byId[s.type]) return;
  ANT.vals[s.type] = JSON.parse(JSON.stringify(s.vals));
  selectType(s.type);
  document.getElementById('typebar').scrollIntoView({ behavior: 'smooth' });
}

function drawCompare() {
  var A = CMP.A, B = CMP.B;
  ['A', 'B'].forEach(function (k) {
    var s = CMP[k], el = document.getElementById('cmp-' + k);
    el.innerHTML = s ? '<b>' + s.tag + '</b><br><span class="cmp-time">saved ' + new Date(s.time).toLocaleString() + '</span>' : '<span class="cmp-time">empty</span>';
    document.getElementById('cmp-load-' + k).disabled = !s;
    document.getElementById('cmp-clear-' + k).disabled = !s;
  });
  var body = document.getElementById('cmp-body');
  document.getElementById('card-compare').classList.toggle('cmp-empty', !(A && B));
  if (!A || !B) { body.classList.add('hidden'); document.getElementById('cmp-hint').classList.remove('hidden'); return; }
  body.classList.remove('hidden'); document.getElementById('cmp-hint').classList.add('hidden');
  // table: inputs, then results matched by section and label
  var rows = [], keyed = {}, order = [];
  function add(sec, l, va, vb, u) { var k = sec + '|' + l; if (!keyed[k]) { keyed[k] = { sec: sec, l: l, u: u, a: '', b: '' }; order.push(k); } if (va !== null) keyed[k].a = va; if (vb !== null) keyed[k].b = vb; }
  A.inputs.forEach(function (r) { add('Inputs', r[0], r[1], null, ''); });
  B.inputs.forEach(function (r) { add('Inputs', r[0], null, r[1], ''); });
  A.results.forEach(function (r) { add(r[0], r[1], r[2], null, r[3]); });
  B.results.forEach(function (r) { add(r[0], r[1], null, r[2], r[3]); });
  var last = '';
  order.forEach(function (k) {
    var r = keyed[k], na = parseFloat(r.a), nb = parseFloat(r.b), diff = '';
    if (/^-?[\d.]+(e[-+]?\d+)?$/i.test(String(r.a).trim()) && /^-?[\d.]+(e[-+]?\d+)?$/i.test(String(r.b).trim()) && isFinite(na) && isFinite(nb)) {
      var d = nb - na; diff = d === 0 ? '' : (d > 0 ? '+' : '') + +d.toPrecision(4) + (r.u ? ' ' + r.u : '');
    }
    if (r.sec !== last) { rows.push('<tr class="cmp-sec"><td colspan="4">' + r.sec + '</td></tr>'); last = r.sec; }
    var same = String(r.a) === String(r.b);
    rows.push('<tr' + (same ? ' class="cmp-same"' : '') + '><td>' + r.l + '</td><td>' + (r.a === '' ? '—' : r.a + ' <span class="mu">' + (r.u || '') + '</span>') + '</td><td>' + (r.b === '' ? '—' : r.b + ' <span class="mu">' + (r.u || '') + '</span>') + '</td><td>' + diff + '</td></tr>');
  });
  document.getElementById('cmp-table').innerHTML = '<thead><tr><th>Quantity</th><th style="color:' + CMP_COL.A + '">Design A</th><th style="color:' + CMP_COL.B + '">Design B</th><th>B − A</th></tr></thead><tbody>' + rows.join('') + '</tbody>';
  drawCmpS11(); drawCmpCuts();
}

function drawCmpS11() {
  var A = CMP.A, B = CMP.B, wrap = document.getElementById('cmp-s11-wrap');
  var have = [A, B].filter(function (s) { return s && s.s11; });
  wrap.classList.toggle('hidden', !have.length);
  if (!have.length) return;
  var cv = document.getElementById('cCmpS11'), S = setupCanvas(cv), ctx = S.ctx;
  var fa = Math.min.apply(null, have.map(function (s) { return s.s11.F[0]; })), fb = Math.max.apply(null, have.map(function (s) { return s.s11.F[s.s11.F.length - 1]; }));
  var dmin = Math.min.apply(null, have.map(function (s) { return Math.min.apply(null, s.s11.D); })), yMin = Math.min(-30, Math.floor((dmin - 3) / 10) * 10);
  var m = { l: 62, r: 18, t: 18, b: 48 }, W = S.w - m.l - m.r, H = S.h - m.t - m.b;
  var X = function (f) { return m.l + (f - fa) / (fb - fa) * W; }, Y = function (v) { return m.t + (-v) / (-yMin) * H; };
  ctx.font = '13px ' + FONT; ctx.fillStyle = '#475569'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (var v = 0; v >= yMin; v -= 10) { ctx.strokeStyle = '#e2e8f0'; ctx.beginPath(); ctx.moveTo(m.l, Y(v)); ctx.lineTo(m.l + W, Y(v)); ctx.stroke(); ctx.fillText(v, m.l - 8, Y(v)); }
  var step = niceStep((fb - fa) / 8), dec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (var t = Math.ceil(fa / step - 1e-9) * step; t <= fb + 1e-9; t += step) { ctx.strokeStyle = '#eef2f7'; ctx.beginPath(); ctx.moveTo(X(t), m.t); ctx.lineTo(X(t), m.t + H); ctx.stroke(); ctx.fillText(t.toFixed(dec), X(t), m.t + H + 8); }
  ctx.strokeStyle = '#94a3b8'; ctx.strokeRect(m.l, m.t, W, H);
  ctx.fillStyle = '#334155'; ctx.font = '600 14px ' + FONT; ctx.fillText('Frequency (GHz)', m.l + W / 2, m.t + H + 28);
  ctx.save(); ctx.translate(16, m.t + H / 2); ctx.rotate(-PI / 2); ctx.textBaseline = 'middle'; ctx.fillText('|S₁₁| (dB)', 0, 0); ctx.restore();
  ctx.setLineDash([6, 5]); ctx.strokeStyle = '#dc2626'; ctx.beginPath(); ctx.moveTo(m.l, Y(-10)); ctx.lineTo(m.l + W, Y(-10)); ctx.stroke(); ctx.setLineDash([]);
  ctx.save(); ctx.beginPath(); ctx.rect(m.l, m.t, W, H); ctx.clip();
  [['A', A], ['B', B]].forEach(function (p) {
    if (!p[1] || !p[1].s11) return;
    var d = p[1].s11; ctx.strokeStyle = CMP_COL[p[0]]; ctx.lineWidth = 2.6; ctx.beginPath();
    d.F.forEach(function (f, i) { if (i) ctx.lineTo(X(f), Y(d.D[i])); else ctx.moveTo(X(f), Y(d.D[i])); }); ctx.stroke();
  });
  ctx.restore();
  legend(ctx, m.l + 12, m.t + 12);
  var txt = [['A', A], ['B', B]].filter(function (p) { return p[1] && p[1].s11; }).map(function (p) {
    var d = p[1].s11, i = d.D.indexOf(Math.min.apply(null, d.D)), lo = null, hi = null;
    d.F.forEach(function (f, j) { if (d.D[j] <= -10) { if (lo === null) lo = f; hi = f; } });
    return p[0] + ': minimum ' + d.D[i].toFixed(1) + ' dB at ' + d.F[i].toFixed(dec + 2) + ' GHz' + (lo !== null ? ', −10 dB band ' + ((hi - lo) * 1000).toPrecision(4) + ' MHz' : '');
  });
  document.getElementById('cmp-s11-read').textContent = txt.join('. ') + '.';
}
function legend(ctx, x, y) {
  ctx.font = '600 13px ' + FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ['A', 'B'].forEach(function (k, i) {
    if (!CMP[k]) return;
    ctx.strokeStyle = CMP_COL[k]; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y + i * 18); ctx.lineTo(x + 22, y + i * 18); ctx.stroke();
    ctx.fillStyle = '#334155'; ctx.fillText('Design ' + k, x + 28, y + i * 18);
  });
}
function drawCmpCuts() {
  var A = CMP.A, B = CMP.B, wrap = document.getElementById('cmp-cut-wrap');
  var have = [A, B].filter(function (s) { return s && s.pat; });
  wrap.classList.toggle('hidden', !have.length);
  if (!have.length) return;
  var top = Math.max.apply(null, have.map(function (s) { return s.pat.peak; })), FL = 40;
  [0, 1].forEach(function (ci) {
    var cv = document.getElementById('cCmpCut' + ci), S = setupCanvas(cv), ctx = S.ctx, cx = S.w / 2, cy = S.h / 2 + 6, R = Math.min(S.w, S.h) / 2 - 32;
    var rad = function (db) { return R * Math.max(0, db - (top - FL)) / FL; };
    ctx.font = '11px ' + FONT; ctx.lineWidth = 1;
    for (var d = 0; d <= FL; d += 10) {
      ctx.beginPath(); ctx.arc(cx, cy, R * (FL - d) / FL, 0, 2 * PI); ctx.strokeStyle = d === 0 ? '#94a3b8' : '#e2e8f0'; ctx.stroke();
      if (d < FL) { ctx.fillStyle = '#64748b'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText((top - d).toFixed(d === 0 ? 1 : 0), cx + 3, cy - R * (FL - d) / FL - 1); }
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '12px ' + FONT;
    for (var a = -180; a < 180; a += 30) { var ar = a * PI / 180; ctx.strokeStyle = '#eef2f7'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + R * Math.sin(ar), cy - R * Math.cos(ar)); ctx.stroke(); ctx.fillStyle = '#475569'; ctx.fillText(a + '°', cx + (R + 16) * Math.sin(ar), cy - (R + 14) * Math.cos(ar)); }
    var names = [];
    [['A', A], ['B', B]].forEach(function (p) {
      if (!p[1] || !p[1].pat || !p[1].pat.cuts[ci]) return;
      var c = p[1].pat.cuts[ci], pk = p[1].pat.peak; names.push(p[0] + ': ' + c.name);
      ctx.strokeStyle = CMP_COL[p[0]]; ctx.lineWidth = 2.4; ctx.beginPath();
      c.vals.forEach(function (val, i) {
        var t = (i - 180) * PI / 180, rr = c.hemi && Math.abs(i - 180) > 90 ? 0 : rad(val + pk), x = cx + rr * Math.sin(t), y = cy - rr * Math.cos(t);
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      });
      ctx.stroke();
    });
    legend(ctx, 8, S.h - 30);
    var uniq = names.map(function (n) { return n.slice(3); });
    document.getElementById('cmp-cut' + ci + '-t').textContent = uniq.length === 2 && uniq[0] === uniq[1] ? uniq[0] : names.join(' · ');
  });
  document.getElementById('cmp-cut-note').textContent = have.map(function (s) { return (s === A ? 'A' : 'B') + ': ' + s.pat.q.toLowerCase() + ' peak ' + s.pat.peak.toFixed(2) + ' ' + s.pat.unit + (s.pat.f ? ' at ' + (+s.pat.f.toPrecision(6)) + ' GHz' : ''); }).join(' · ') + '. Both on one absolute scale; outer ring = the higher peak.';
}
window.addEventListener('resize', function () { setTimeout(function () { if (CMP.A && CMP.B) { drawCmpS11(); drawCmpCuts(); } }, 140); });
