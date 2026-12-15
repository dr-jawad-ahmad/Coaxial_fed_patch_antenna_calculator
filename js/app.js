/* UI: antenna-type registry, input forms, results, diagram and equations. */
"use strict";

var ANT = { list: [], byId: {}, current: null, vals: {} };
var GROUPS = ['Patch antennas', 'Arrays', 'Wire antennas', 'High gain', 'Wideband'];

/* Substrate library: [name, εᵣ, tan δ, typical h (mm)]. εᵣ and tan δ are datasheet values near 10 GHz
   (Rogers RO4003C and RO4350B use Rogers' recommended design Dk). Always check the current datasheet. */
var SUBSTRATE_LIB = [
  ['Generic', [
    ['FR4 (standard epoxy glass)', 4.4, 0.02, 1.6],
    ['Alumina 99.6 %', 9.9, 0.0001, 0.635],
    ['Fused quartz', 3.78, 0.0001, 0.254]
  ]],
  ['Rogers RT/duroid', [
    ['RT/duroid 5880', 2.20, 0.0009, 1.575],
    ['RT/duroid 5870', 2.33, 0.0012, 0.787],
    ['RT/duroid 6002', 2.94, 0.0012, 1.524],
    ['RT/duroid 6006', 6.15, 0.0027, 1.27],
    ['RT/duroid 6010.2LM', 10.2, 0.0023, 0.635]
  ]],
  ['Rogers RO3000 / RO4000', [
    ['RO3003', 3.00, 0.0010, 0.762],
    ['RO3035', 3.50, 0.0015, 0.762],
    ['RO3006', 6.15, 0.0020, 0.64],
    ['RO3010', 10.2, 0.0022, 0.64],
    ['RO4003C (design Dk)', 3.55, 0.0027, 0.813],
    ['RO4350B (design Dk)', 3.66, 0.0037, 0.762]
  ]],
  ['Rogers TMM', [
    ['TMM3', 3.27, 0.0020, 1.524],
    ['TMM4', 4.50, 0.0020, 1.524],
    ['TMM6', 6.00, 0.0023, 1.524],
    ['TMM10', 9.20, 0.0022, 1.27],
    ['TMM10i', 9.80, 0.0020, 1.27]
  ]],
  ['Taconic (AGC)', [
    ['TLY-5', 2.20, 0.0009, 1.575],
    ['TLX-8', 2.55, 0.0019, 0.787],
    ['TLC-30', 3.00, 0.0030, 0.787],
    ['RF-35', 3.50, 0.0018, 0.762]
  ]],
  ['Arlon', [
    ['DiClad 880', 2.17, 0.0009, 0.787],
    ['AD255C', 2.55, 0.0014, 0.762],
    ['AD1000', 10.2, 0.0023, 0.635]
  ]]
];
var STD_THICKNESS = [0.127, 0.254, 0.381, 0.4, 0.508, 0.635, 0.762, 0.787, 0.8, 0.813, 1.0, 1.016, 1.27, 1.524, 1.575, 1.6, 2.0, 3.048, 3.175];
function substrateOptions() {
  return '<option value="">— custom —</option>' + SUBSTRATE_LIB.map(function (g, gi) {
    return '<optgroup label="' + g[0] + '">' + g[1].map(function (m, mi) {
      return '<option value="' + gi + ',' + mi + '">' + m[0] + ' — εᵣ ' + m[1] + ', tan δ ' + m[2] + '</option>';
    }).join('') + '</optgroup>';
  }).join('');
}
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
        substrateOptions() + '</select><small>Sets εᵣ, tan δ and a common thickness. Edit any value afterwards.</small>';
    } else {
      row += '<input type="number" id="in-' + f.id + '" value="' + v[f.id] + '" step="' + (f.step || 'any') + '"' + (f.id === 'hh' ? ' list="std-h"' : '') +
        (f.min !== undefined ? ' min="' + f.min + '"' : '') + (f.max !== undefined ? ' max="' + f.max + '"' : '') +
        ' oninput="setVal(\'' + f.id + '\', this.value)">';
    }
    if (f.hint) row += '<small>' + f.hint + '</small>';
    html.push(row + '</div>');
  });
  html.push('<datalist id="std-h">' + STD_THICKNESS.map(function (t) { return '<option value="' + t + '">'; }).join('') + '</datalist>');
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
  var p = val.split(','), m = SUBSTRATE_LIB[+p[0]][1][+p[1]], v = ANT.vals[ANT.current.id];
  v.er = String(m[1]); v.tand = String(m[2]); v.hh = String(m[3]);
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
  var eqs = (R.eqs || []).concat(R.s11 ? [
    ['Γ, S₁₁', 'Γ = (Zᵢₙ − Z₀) / (Zᵢₙ + Z₀), S₁₁ = 20 log₁₀|Γ|', 'Reflection coefficient (Smith chart plots Γ)'],
    ['VSWR', 'VSWR = (1 + |Γ|) / (1 − |Γ|)', 'Voltage standing-wave ratio'],
    ['e_total', 'e_total = e_rad · (1 − |Γ|²)', 'Total efficiency: radiation efficiency times mismatch efficiency']
  ] : []);
  document.getElementById('eq-body').innerHTML = eqs.map(function (e) {
    return '<tr><td>' + e[0] + '</td><td>' + e[1] + '</td><td>' + e[2] + '</td></tr>';
  }).join('');
  updatePlots(R);
  updateExportButtons(R);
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
