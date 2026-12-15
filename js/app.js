/* UI: antenna-type registry, input forms, results, diagram and equations. */
"use strict";

var ANT = { list: [], byId: {}, current: null, vals: {} };
var GROUPS = ['Patch antennas', 'Arrays', 'Wire antennas', 'High gain', 'Wideband'];

var SUBSTRATES = [
  ['', '— custom —'],
  ['4.4,1.6,0.0013', 'FR4 (εᵣ = 4.4, h = 1.6 mm)'],
  ['2.2,1.575,0.0009', 'RT/duroid 5880 (εᵣ = 2.2)'],
  ['3.55,1.524,0.0037', 'RO4350B (εᵣ = 3.55)'],
  ['2.94,1.524,0.0012', 'RO3003 (εᵣ = 2.94)'],
  ['10.2,0.635,0.0023', 'RT/duroid 6010 (εᵣ = 10.2)'],
  ['9.8,0.635,0.0002', 'Alumina 96% (εᵣ = 9.8)']
];
/* Common substrate inputs, reused by the printed antennas. */
function substrateInputs(er, h, tand) {
  return [
    { id: 'preset', type: 'preset', label: 'Substrate preset' },
    { id: 'er', label: 'Relative permittivity εᵣ', val: er, step: 0.05, min: 1.01 },
    { id: 'hh', label: 'Substrate height h (mm)', val: h, step: 0.05, min: 0.01 },
    { id: 'tand', label: 'Loss tangent tan δ', val: tand, step: 0.0001, min: 0 }
  ];
}

function registerAntenna(a) { ANT.list.push(a); ANT.byId[a.id] = a; }

/* Small helpers for modules */
function item(l, v, u, eq) { return { l: l, v: v, u: u || '', eq: eq || '' }; }
function sec(title, items) { return { title: title, items: items }; }

function startApp() {
  var bar = document.getElementById('typebar');
  GROUPS.forEach(function (g) {
    var members = ANT.list.filter(function (a) { return a.group === g; });
    if (!members.length) return;
    var div = document.createElement('div'); div.className = 'typegroup';
    div.innerHTML = '<div class="typegroup-h">' + g + '</div><div class="typegroup-b"></div>';
    members.forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'tbtn'; b.dataset.id = a.id;
      b.innerHTML = a.name + (a.approx ? '<span class="approx">≈</span>' : '');
      if (a.approx) b.title = 'Empirical design rules: results are approximate';
      b.onclick = function () { selectType(a.id); };
      div.querySelector('.typegroup-b').appendChild(b);
    });
    bar.appendChild(div);
  });
  var h = (location.hash || '').replace('#', '');
  selectType(ANT.byId[h] ? h : ANT.list[0].id);
}

function selectType(id) {
  ANT.current = ANT.byId[id];
  PL.userRange = false;
  if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
  document.querySelectorAll('.tbtn').forEach(function (b) { b.classList.toggle('on', b.dataset.id === id); });
  if (!ANT.vals[id]) {
    ANT.vals[id] = {};
    ANT.current.inputs.forEach(function (f) { if (f.type !== 'preset') ANT.vals[id][f.id] = f.val; });
  }
  buildInputs();
  calc();
}

function buildInputs() {
  var a = ANT.current, v = ANT.vals[a.id], box = document.getElementById('inputs'), html = [];
  a.inputs.forEach(function (f) {
    var row = '<div class="field" data-fid="' + f.id + '"><label' + (f.type ? '' : ' for="in-' + f.id + '"') + '>' + f.label + '</label>';
    if (f.type === 'seg') {
      row += '<div class="seg" role="radiogroup" aria-label="' + f.label + '">';
      f.options.forEach(function (o) {
        var rid = 'in-' + f.id + '-' + o[0];
        row += '<input type="radio" name="in-' + f.id + '" id="' + rid + '" value="' + o[0] + '"' + (v[f.id] === o[0] ? ' checked' : '') +
          ' onchange="setVal(\'' + f.id + '\', this.value, true)"><label for="' + rid + '">' + o[1] + '</label>';
      });
      row += '</div>';
    } else if (f.type === 'select') {
      row += '<select id="in-' + f.id + '" onchange="setVal(\'' + f.id + '\', this.value, true)">' +
        f.options.map(function (o) { return '<option value="' + o[0] + '"' + (v[f.id] === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
    } else if (f.type === 'preset') {
      row += '<select id="in-preset" onchange="applyPreset(this.value)">' +
        SUBSTRATES.map(function (o) { return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('') + '</select>';
    } else {
      row += '<input type="number" id="in-' + f.id + '" value="' + v[f.id] + '" step="' + (f.step || 'any') + '"' +
        (f.min !== undefined ? ' min="' + f.min + '"' : '') + (f.max !== undefined ? ' max="' + f.max + '"' : '') +
        ' oninput="setVal(\'' + f.id + '\', this.value)">';
    }
    if (f.hint) row += '<small>' + f.hint + '</small>';
    html.push(row + '</div>');
  });
  box.innerHTML = html.join('');
  refreshVisibility();
}
function refreshVisibility() {
  var a = ANT.current, v = parsedVals();
  a.inputs.forEach(function (f) {
    var el = document.querySelector('[data-fid="' + f.id + '"]');
    if (el) el.classList.toggle('hidden', !!(f.show && !f.show(v)));
  });
}
function setVal(id, val, rebuild) {
  ANT.vals[ANT.current.id][id] = val;
  if (rebuild) { PL.userRange = false; refreshVisibility(); }
  calc();
}
function applyPreset(val) {
  if (!val) return;
  var p = val.split(','), v = ANT.vals[ANT.current.id];
  v.er = p[0]; v.hh = p[1]; v.tand = p[2];
  ['er', 'hh', 'tand'].forEach(function (k) { var el = document.getElementById('in-' + k); if (el) el.value = v[k]; });
  calc();
}
function parsedVals() {
  var a = ANT.current, raw = ANT.vals[a.id], out = {};
  a.inputs.forEach(function (f) {
    if (f.type === 'preset') return;
    out[f.id] = (f.type === 'seg' || f.type === 'select') ? raw[f.id] : parseFloat(raw[f.id]);
  });
  return out;
}

function calc() {
  var a = ANT.current, v = parsedVals(), R;
  var sb = document.getElementById('status-badge'), rb = document.getElementById('result-badge');
  try { R = a.compute(v); } catch (e) { R = { error: 'Could not compute: ' + e.message }; console.error(e); }
  document.getElementById('mode-tag').textContent = R.tag || a.name;
  if (R.error) {
    sb.innerHTML = '<div class="badge badge-err">' + R.error + '</div>';
    return;
  }
  sb.innerHTML = (R.warnings || []).map(function (w) { return '<div class="badge badge-warn">' + w + '</div>'; }).join('') +
    (a.approx ? '<div class="badge badge-warn">Empirical design rules: treat the numbers as a starting point and tune them in a full-wave simulator.</div>' : '');
  rb.innerHTML = R.ok ? '<div class="badge badge-ok">' + R.ok + '</div>' : (R.bad ? '<div class="badge badge-warn">' + R.bad + '</div>' : '');
  document.getElementById('mode-note').innerHTML = R.note || '';

  document.getElementById('results').innerHTML = R.sections.map(function (s) {
    return '<div class="sec-h">' + s.title + '</div><div class="mg">' + s.items.map(function (it) {
      return '<div class="m"><div class="ml">' + it.l + '</div><div><span class="mv">' + it.v + '</span> <span class="mu">' + it.u +
        '</span></div>' + (it.eq ? '<div class="meq">' + it.eq + '</div>' : '') + '</div>';
    }).join('') + '</div>';
  }).join('');

  var dc = document.getElementById('diagram-card');
  dc.classList.toggle('hidden', !R.diagram);
  if (R.diagram) {
    document.getElementById('diagram-title').textContent = 'Design layout — ' + (R.diagramTitle || 'top view (to scale)').replace(/^(Geometry|Layout|Array layout) — /, '');
    document.getElementById('diagram').innerHTML = R.diagram;
  }
  document.getElementById('eq-body').innerHTML = (R.eqs || []).map(function (e) {
    return '<tr><td>' + e[0] + '</td><td>' + e[1] + '</td><td>' + e[2] + '</td></tr>';
  }).join('');
  updatePlots(R);
}

/* SVG helpers for diagrams */
function svgWrap(w, h, body, label) {
  return '<svg viewBox="0 0 ' + w + ' ' + h + '" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block" role="img" aria-label="' + (label || 'Antenna geometry') + '">' + body + '</svg>';
}
function svgText(x, y, s, opt) {
  opt = opt || {};
  return '<text x="' + x + '" y="' + y + '" font-size="' + (opt.size || 9) + '" fill="' + (opt.fill || '#334155') + '" font-family="Inter,Segoe UI,system-ui,sans-serif"' +
    (opt.anchor ? ' text-anchor="' + opt.anchor + '"' : '') + (opt.weight ? ' font-weight="' + opt.weight + '"' : '') +
    (opt.rot ? ' transform="rotate(' + opt.rot + ',' + x + ',' + y + ')"' : '') + '>' + s + '</text>';
}
var COPPER = { fill: '#fbbf24', stroke: '#b45309' }, SUBST = { fill: '#d7eee3', stroke: '#7fbf9f' };
