/* Exports: PNG of each plot, CSV of results / sweeps / pattern / field map, a printable report
   (save as PDF from the print dialog), and the geometry as DXF, a CST macro or an HFSS script.

   Geometry comes from R.geom (all lengths in mm):
     { name, f0, fa, fb, z0, t (metal thickness), sub: { er, tand, h, x0, x1, y0, y1 } | null,
       ground: { x0, x1, y0, y1 } | null,           // copper at z = 0 (below the substrate)
       parts: [ { kind: 'rect', name, x0, x1, y0, y1, z, notch?: { x0, x1, y0, y1 } }
                { kind: 'poly', name, pts: [[x, y]...], z }
                { kind: 'circle', name, cx, cy, r, z }
                { kind: 'cylz', name, cx, cy, r, z0, z1 }        // wire along z
                { kind: 'torus', name, R, r, z }
                { kind: 'line3d', name, pts: [[x, y, z]...] } ],  // DXF only
       port: { p1: [x, y, z], p2: [x, y, z] } | null, cad: true|false, note } */
"use strict";

function download(name, data, type) {
  var blob = data instanceof Blob ? data : new Blob([data], { type: type || 'text/plain' });
  var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function baseName() { return 'antenna-' + (ANT.current ? ANT.current.id : 'design'); }
function csvCell(v) { var s = String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
function csv(rows) { return '﻿' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n'; }
function n6(x) { return isFinite(x) ? +x.toPrecision(8) : ''; }

/* ── PNG ── */
function exportPNG(ids, name) {
  var cvs = ids.map(function (id) { return document.getElementById(id); }), W = 0, H = 0, pad = 16;
  cvs.forEach(function (c) { W += c.width; H = Math.max(H, c.height); });
  var out = document.createElement('canvas'); out.width = W + pad * (cvs.length + 1); out.height = H + 2 * pad;
  var ctx = out.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out.width, out.height);
  var x = pad; cvs.forEach(function (c) { ctx.drawImage(c, x, pad); x += c.width + pad; });
  out.toBlob(function (b) { download(baseName() + '-' + name + '.png', b); }, 'image/png');
}

/* ── CSV ── */
function exportResultsCSV() {
  var R = PL.R, rows = [['Section', 'Quantity', 'Value', 'Unit', 'Formula / note']];
  var v = parsedVals();
  ANT.current.inputs.forEach(function (f) { if (f.type !== 'preset' && !(f.show && !f.show(v))) rows.push(['Input', f.label, ANT.vals[ANT.current.id][f.id], '', '']); });
  (R.sections || []).forEach(function (s) { s.items.forEach(function (it) { rows.push([s.title, it.l, it.v, it.u, it.eq]); }); });
  download(baseName() + '-results.csv', csv(rows), 'text/csv');
}
function exportS11CSV() {
  var d = PL.s11; if (!d || d.err) return;
  var rows = [['f (GHz)', 'S11 (dB)', '|Gamma|', 'Gamma phase (deg)', 'R (ohm)', 'X (ohm)', 'VSWR', 'Radiation efficiency', 'Total efficiency'].concat(d.A ? ['Axial ratio (dB)'] : [])];
  d.F.forEach(function (f, i) {
    var g = d.G[i], m = Math.sqrt(cabs2(g));
    rows.push([n6(f), n6(d.D[i]), n6(m), n6(Math.atan2(g[1], g[0]) * 180 / PI), n6(d.Z[i][0]), n6(d.Z[i][1]), n6(vswrOf(g)), n6(d.E[i]), n6(d.E[i] * (1 - m * m))].concat(d.A ? [n6(d.A[i])] : []));
  });
  download(baseName() + '-s11.csv', csv(rows), 'text/csv');
}
function exportPatternCSV() {
  var spec = PL.pat && PL.pat.spec; if (!spec) return;
  var pk = spec.peak || 0, un = spec.unit || 'dBi', q = spec.qname || 'Gain', cuts = spec.cuts;
  var rows = [['Angle (deg)'].concat(cuts.map(function (c) { return c.name + ' ' + q + ' (' + un + ')'; }))];
  for (var t = -180; t <= 180; t += 1) rows.push([t].concat(cuts.map(function (c) { var v = cutValue(c, t); return n6(v + pk); })));
  rows.push([]); rows.push(['Full pattern (θ, φ grid, ' + q + ' ' + un + ')']); rows.push(['theta (deg)', 'phi (deg)', q + ' (' + un + ')']);
  for (var th = 0; th <= (spec.hemi ? 90 : 180); th += 2) for (var ph = 0; ph < 360; ph += 5) {
    var val = spec.P(th * PI / 180, ph * PI / 180);
    rows.push([th, ph, n6(Math.max(PL.FLOOR, 10 * Math.log10(Math.max(val / PL.pat.max, 1e-12))) + pk)]);
  }
  download(baseName() + '-pattern' + (spec.fG ? '-' + (+spec.fG.toPrecision(6)) + 'GHz' : '') + '.csv', csv(rows), 'text/csv');
}
function exportFieldCSV() {
  var C = PL.mon.cache; if (!C) return;
  var q = PL.mon.q, pl = C.pl, e = pl.ext, un = MON_UNITS[q], rows;
  if (C.data) {
    rows = [[pl.ul + ' (mm)', pl.vl + ' (mm)', '|' + q + '| peak (' + un + ')', q + '_' + pl.ul + ' re', q + '_' + pl.ul + ' im', q + '_' + pl.vl + ' re', q + '_' + pl.vl + ' im', q + '_normal re', q + '_normal im']];
    var du = e[1] - e[0], dv = e[3] - e[2];
    for (var j = 0; j < C.nv; j++) for (var i = 0; i < C.nu; i++) {
      var k = j * C.nu + i; if (!C.mask[k]) continue;
      var o = k * 6, d = C.data;
      rows.push([n6((e[0] + (i + 0.5) * du / C.nu) * 1e3), n6((e[3] - (j + 0.5) * dv / C.nv) * 1e3), n6(cellValue(d, o, false, 0)), n6(d[o]), n6(d[o + 1]), n6(d[o + 2]), n6(d[o + 3]), n6(d[o + 4]), n6(d[o + 5])]);
    }
  } else {
    rows = [[pl.ul + ' (mm)', pl.vl + ' (mm)', '|J_s| peak (A/m)', 'J re', 'J im']];
    C.wire.forEach(function (w) { w.pts.forEach(function (p, i) { rows.push([n6(p[0] * 1e3), n6(p[1] * 1e3), n6(cabs(w.I[i])), n6(w.I[i][0]), n6(w.I[i][1])]); }); });
  }
  rows.unshift(['# ' + MON_NAMES[q] + ' at ' + (+PL.mon.f.toPrecision(6)) + ' GHz, ' + pl.name + ', 1 W available at the port']);
  download(baseName() + '-field-' + q + '-' + (+PL.mon.f.toPrecision(6)) + 'GHz.csv', csv(rows), 'text/csv');
}

/* ── Report (print → Save as PDF) ── */
function exportReport() {
  document.getElementById('print-date').textContent = new Date().toLocaleString();
  window.print();
}

/* ── Geometry writers ── */
function geomCheck(fmt) {
  var g = PL.R.geom;
  if (!g) { alertNote('Geometry export is not available for this antenna type.'); return null; }
  if (fmt !== 'dxf' && !g.cad) { alertNote('Only the DXF export is available for this antenna: ' + (g.note || 'its shape needs CAD operations this export does not write.')); return null; }
  return g;
}
function alertNote(msg) { var el = document.getElementById('export-msg'); el.textContent = msg; el.classList.remove('hidden'); setTimeout(function () { el.classList.add('hidden'); }, 7000); }
function rectPts(p) {
  if (!p.notch) return [[p.x0, p.y0], [p.x1, p.y0], [p.x1, p.y1], [p.x0, p.y1]];
  var n = p.notch;   // notch cut in from the −x edge
  return [[p.x0, p.y0], [p.x1, p.y0], [p.x1, p.y1], [p.x0, p.y1], [p.x0, n.y1], [n.x1, n.y1], [n.x1, n.y0], [p.x0, n.y0]];
}
function f4(x) { return (Math.round(x * 1e4) / 1e4).toString(); }

function exportDXF() {
  var g = geomCheck('dxf'); if (!g) return;
  var o = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'];
  function poly(pts, layer, closed, z3) {
    o.push('0', 'POLYLINE', '8', layer, '66', '1', '70', String((closed ? 1 : 0) + (z3 ? 8 : 0)), '10', '0', '20', '0', '30', '0');
    pts.forEach(function (p) { o.push('0', 'VERTEX', '8', layer, '10', f4(p[0]), '20', f4(p[1]), '30', f4(p[2] || 0)); if (z3) o.push('70', '32'); });
    o.push('0', 'SEQEND', '8', layer);
  }
  function circle(cx, cy, r, layer) { o.push('0', 'CIRCLE', '8', layer, '10', f4(cx), '20', f4(cy), '30', '0', '40', f4(r)); }
  if (g.sub) poly([[g.sub.x0, g.sub.y0], [g.sub.x1, g.sub.y0], [g.sub.x1, g.sub.y1], [g.sub.x0, g.sub.y1]], 'SUBSTRATE', true);
  if (g.ground) poly([[g.ground.x0, g.ground.y0], [g.ground.x1, g.ground.y0], [g.ground.x1, g.ground.y1], [g.ground.x0, g.ground.y1]], 'GROUND', true);
  g.parts.forEach(function (p) {
    if (p.kind === 'rect') poly(rectPts(p), p.layer || 'TOP', true);
    else if (p.kind === 'poly') poly(p.pts, p.layer || 'TOP', true);
    else if (p.kind === 'circle') circle(p.cx, p.cy, p.r, p.layer || 'TOP');
    else if (p.kind === 'cylz') poly([[p.cx, p.cy, p.z0], [p.cx, p.cy, p.z1]], p.layer || 'WIRES', false, true);
    else if (p.kind === 'torus') circle(0, 0, p.R, p.layer || 'WIRES');
    else if (p.kind === 'line3d') poly(p.pts, p.layer || 'WIRES', !!p.closed, true);
  });
  if (g.port) poly([g.port.p1, g.port.p2], 'PORT', false, true);
  if (g.probe) circle(g.probe[0], g.probe[1], g.probe[2], 'FEED');
  o.push('0', 'ENDSEC', '0', 'EOF');
  download(baseName() + '.dxf', o.join('\r\n') + '\r\n', 'application/dxf');
}

function exportCST() {
  var g = geomCheck('cst'); if (!g) return;
  var L = [], t = g.t || 0.035, comp = 'antenna';
  function w() { for (var i = 0; i < arguments.length; i++) L.push(arguments[i]); }
  function q(x) { return '"' + f4(x) + '"'; }
  w("' CST Studio Suite macro written by the Antenna Design Calculator", "' " + g.name, "' Run it from Home > Macros > Run Macro (or paste into a new project's history). Check the port and the mesh before solving.", '', 'Sub Main ()', '');
  w('With Units', '    .Geometry "mm"', '    .Frequency "GHz"', '    .Time "ns"', 'End With', '');
  w('Solver.FrequencyRange ' + q(g.fa) + ', ' + q(g.fb), '');
  w('With Background', '    .ResetBackground', '    .Type "Normal"', 'End With', '');
  w('With Boundary', '    .Xmin "expanded open"', '    .Xmax "expanded open"', '    .Ymin "expanded open"', '    .Ymax "expanded open"', '    .Zmin "expanded open"', '    .Zmax "expanded open"', 'End With', '');
  if (g.sub) {
    w('With Material', '    .Reset', '    .Name "Substrate"', '    .FrqType "all"', '    .Type "Normal"', '    .Epsilon ' + q(g.sub.er), '    .Mu "1.0"', '    .TanD ' + q(g.sub.tand), '    .TanDFreq ' + q(g.f0), '    .TanDGiven "True"', '    .TanDModel "ConstTanD"', '    .Colour "0.55", "0.80", "0.65"', '    .Create', 'End With', '');
    w('With Brick', '    .Reset', '    .Name "substrate"', '    .Component "' + comp + '"', '    .Material "Substrate"', '    .Xrange ' + q(g.sub.x0) + ', ' + q(g.sub.x1), '    .Yrange ' + q(g.sub.y0) + ', ' + q(g.sub.y1), '    .Zrange "0", ' + q(g.sub.h), '    .Create', 'End With', '');
  }
  if (g.ground) w('With Brick', '    .Reset', '    .Name "ground"', '    .Component "' + comp + '"', '    .Material "PEC"', '    .Xrange ' + q(g.ground.x0) + ', ' + q(g.ground.x1), '    .Yrange ' + q(g.ground.y0) + ', ' + q(g.ground.y1), '    .Zrange ' + q(-t) + ', "0"', '    .Create', 'End With', '');
  g.parts.forEach(function (p, i) {
    var nm = p.name || ('part' + i);
    if (p.kind === 'rect') {
      w('With Brick', '    .Reset', '    .Name "' + nm + '"', '    .Component "' + comp + '"', '    .Material "PEC"', '    .Xrange ' + q(p.x0) + ', ' + q(p.x1), '    .Yrange ' + q(p.y0) + ', ' + q(p.y1), '    .Zrange ' + q(p.z) + ', ' + q(p.z + t), '    .Create', 'End With', '');
      if (p.notch) {
        w('With Brick', '    .Reset', '    .Name "' + nm + '_notch"', '    .Component "' + comp + '"', '    .Material "PEC"', '    .Xrange ' + q(p.notch.x0) + ', ' + q(p.notch.x1), '    .Yrange ' + q(p.notch.y0) + ', ' + q(p.notch.y1), '    .Zrange ' + q(p.z) + ', ' + q(p.z + t), '    .Create', 'End With');
        w('Solid.Subtract "' + comp + ':' + nm + '", "' + comp + ':' + nm + '_notch"', '');
      }
    } else if (p.kind === 'poly') {
      w('WCS.ActivateWCS "local"', 'WCS.SetOrigin "0", "0", ' + q(p.z));
      w('With Polygon', '    .Reset', '    .Name "' + nm + '_outline"', '    .Curve "curve' + i + '"', '    .Point ' + q(p.pts[0][0]) + ', ' + q(p.pts[0][1]));
      p.pts.slice(1).concat([p.pts[0]]).forEach(function (pt) { w('    .LineTo ' + q(pt[0]) + ', ' + q(pt[1])); });
      w('    .Create', 'End With');
      w('With ExtrudeCurve', '    .Reset', '    .Name "' + nm + '"', '    .Component "' + comp + '"', '    .Material "PEC"', '    .Thickness ' + q(t), '    .Twistangle "0.0"', '    .Taperangle "0.0"', '    .DeleteProfile "True"', '    .Curve "curve' + i + ':' + nm + '_outline"', '    .Create', 'End With');
      w('WCS.ActivateWCS "global"', '');
    } else if (p.kind === 'circle' || p.kind === 'cylz') {
      var z0 = p.kind === 'circle' ? p.z : p.z0, z1 = p.kind === 'circle' ? p.z + t : p.z1;
      w('With Cylinder', '    .Reset', '    .Name "' + nm + '"', '    .Component "' + comp + '"', '    .Material "PEC"', '    .OuterRadius ' + q(p.r), '    .InnerRadius "0.0"', '    .Axis "z"', '    .Zrange ' + q(z0) + ', ' + q(z1), '    .Xcenter ' + q(p.cx), '    .Ycenter ' + q(p.cy), '    .Segments "0"', '    .Create', 'End With', '');
    } else if (p.kind === 'torus') {
      w('With Torus', '    .Reset', '    .Name "' + nm + '"', '    .Component "' + comp + '"', '    .Material "PEC"', '    .OuterRadius ' + q(p.R + p.r), '    .InnerRadius ' + q(p.R - p.r), '    .Axis "z"', '    .Xcenter "0"', '    .Ycenter "0"', '    .Zcenter ' + q(p.z), '    .Segments "0"', '    .Create', 'End With', '');
    }
  });
  if (g.port) {
    w('With DiscretePort', '    .Reset', '    .PortNumber "1"', '    .Type "SParameter"', '    .Label ""', '    .Impedance ' + q(g.z0), '    .Voltage "1.0"', '    .Current "1.0"', '    .SetP1 "False", ' + g.port.p1.map(q).join(', '), '    .SetP2 "False", ' + g.port.p2.map(q).join(', '),
      '    .InvertDirection "False"', '    .LocalCoordinates "False"', '    .Monitor "True"', '    .Radius "0.0"', '    .Wire ""', '    .Position "end1"', '    .Create', 'End With', '');
  }
  [['Farfield', 'farfield'], ['Efield', 'e-field'], ['Hfield', 'h-field'], ['Surfacecurrent', 'surface current']].forEach(function (m) {
    w('With Monitor', '    .Reset', '    .Name "' + m[1] + ' (f=' + f4(g.f0) + ')"', '    .Domain "Frequency"', '    .FieldType "' + m[0] + '"', '    .MonitorValue ' + q(g.f0), '    .Create', 'End With', '');
  });
  w('End Sub');
  download(baseName() + '-cst.bas', L.join('\r\n') + '\r\n', 'text/plain');
}

function exportHFSS() {
  var g = geomCheck('hfss'); if (!g) return;
  var L = [], pec = [];
  function w() { for (var i = 0; i < arguments.length; i++) L.push(arguments[i]); }
  function mm(x) { return '"' + f4(x) + 'mm"'; }
  function attrs(name, mat, color, solveInside) {
    return '["NAME:Attributes", "Name:=", "' + name + '", "Flags:=", "", "Color:=", "' + color + '", "Transparency:=", ' + (mat === 'vacuum' ? '0.9' : '0.2') +
      ', "PartCoordinateSystem:=", "Global", "UDMId:=", "", "MaterialValue:=", "\\"' + mat + '\\"", "SolveInside:=", ' + (solveInside ? 'True' : 'False') + ']';
  }
  w('# Ansys HFSS script written by the Antenna Design Calculator', '# ' + g.name,
    '# Run it from Tools > Run Script in Ansys Electronics Desktop. It builds the geometry, materials, boundaries and a solution setup.',
    '# Metals are PEC sheets. Check the port and the setup before solving.', '',
    'import ScriptEnv', 'ScriptEnv.Initialize("Ansoft.ElectronicsDesktop")', 'oDesktop.RestoreWindow()',
    'oProject = oDesktop.NewProject()', 'oProject.InsertDesign("HFSS", "' + baseName() + '", "DrivenModal", "")', 'oDesign = oProject.SetActiveDesign("' + baseName() + '")',
    'oEditor = oDesign.SetActiveEditor("3D Modeler")', 'oEditor.SetModelUnits(["NAME:Units Parameter", "Units:=", "mm", "Rescale:=", False])', '');
  if (g.sub) {
    w('oDefMgr = oProject.GetDefinitionManager()',
      'oDefMgr.AddMaterial(["NAME:Substrate", "CoordinateSystemType:=", "Cartesian", "BulkOrSurfaceType:=", 1, ["NAME:PhysicsTypes", "set:=", ["Electromagnetic"]], "permittivity:=", "' + g.sub.er + '", "dielectric_loss_tangent:=", "' + g.sub.tand + '"])', '');
    w('oEditor.CreateBox(["NAME:BoxParameters", "XPosition:=", ' + mm(g.sub.x0) + ', "YPosition:=", ' + mm(g.sub.y0) + ', "ZPosition:=", "0mm", "XSize:=", ' + mm(g.sub.x1 - g.sub.x0) + ', "YSize:=", ' + mm(g.sub.y1 - g.sub.y0) + ', "ZSize:=", ' + mm(g.sub.h) + '], ' + attrs('Substrate', 'Substrate', '(143 175 143)', true) + ')');
  }
  if (g.ground) {
    w('oEditor.CreateRectangle(["NAME:RectangleParameters", "IsCovered:=", True, "XStart:=", ' + mm(g.ground.x0) + ', "YStart:=", ' + mm(g.ground.y0) + ', "ZStart:=", "0mm", "Width:=", ' + mm(g.ground.x1 - g.ground.x0) + ', "Height:=", ' + mm(g.ground.y1 - g.ground.y0) + ', "WhichAxis:=", "Z"], ' + attrs('Ground', 'pec', '(255 128 64)', false) + ')');
    pec.push('Ground');
  }
  g.parts.forEach(function (p, i) {
    var nm = (p.name || 'Part' + i).replace(/[^A-Za-z0-9_]/g, '_');
    if (p.kind === 'rect') {
      w('oEditor.CreateRectangle(["NAME:RectangleParameters", "IsCovered:=", True, "XStart:=", ' + mm(p.x0) + ', "YStart:=", ' + mm(p.y0) + ', "ZStart:=", ' + mm(p.z) + ', "Width:=", ' + mm(p.x1 - p.x0) + ', "Height:=", ' + mm(p.y1 - p.y0) + ', "WhichAxis:=", "Z"], ' + attrs(nm, 'pec', '(255 200 0)', false) + ')');
      if (p.notch) {
        w('oEditor.CreateRectangle(["NAME:RectangleParameters", "IsCovered:=", True, "XStart:=", ' + mm(p.notch.x0) + ', "YStart:=", ' + mm(p.notch.y0) + ', "ZStart:=", ' + mm(p.z) + ', "Width:=", ' + mm(p.notch.x1 - p.notch.x0) + ', "Height:=", ' + mm(p.notch.y1 - p.notch.y0) + ', "WhichAxis:=", "Z"], ' + attrs(nm + '_notch', 'pec', '(255 200 0)', false) + ')');
        w('oEditor.Subtract(["NAME:Selections", "Blank Parts:=", "' + nm + '", "Tool Parts:=", "' + nm + '_notch"], ["NAME:SubtractParameters", "KeepOriginals:=", False])');
      }
      pec.push(nm);
    } else if (p.kind === 'poly') {
      var pts = p.pts.concat([p.pts[0]]);
      w('oEditor.CreatePolyline(["NAME:PolylineParameters", "IsPolylineCovered:=", True, "IsPolylineClosed:=", True, ["NAME:PolylinePoints", ' +
        pts.map(function (pt) { return '["NAME:PLPoint", "X:=", ' + mm(pt[0]) + ', "Y:=", ' + mm(pt[1]) + ', "Z:=", ' + mm(p.z) + ']'; }).join(', ') + '], ["NAME:PolylineSegments", ' +
        p.pts.map(function (_, j) { return '["NAME:PLSegment", "SegmentType:=", "Line", "StartIndex:=", ' + j + ', "NoOfPoints:=", 2]'; }).join(', ') +
        '], ["NAME:PolylineXSection", "XSectionType:=", "None", "XSectionOrient:=", "Auto", "XSectionWidth:=", "0mm", "XSectionTopWidth:=", "0mm", "XSectionHeight:=", "0mm", "XSectionNumSegments:=", "0", "XSectionBendType:=", "Corner"]], ' + attrs(nm, 'pec', '(255 200 0)', false) + ')');
      pec.push(nm);
    } else if (p.kind === 'circle') {
      w('oEditor.CreateCircle(["NAME:CircleParameters", "IsCovered:=", True, "XCenter:=", ' + mm(p.cx) + ', "YCenter:=", ' + mm(p.cy) + ', "ZCenter:=", ' + mm(p.z) + ', "Radius:=", ' + mm(p.r) + ', "WhichAxis:=", "Z", "NumSegments:=", "0"], ' + attrs(nm, 'pec', '(255 200 0)', false) + ')');
      pec.push(nm);
    } else if (p.kind === 'cylz') {
      w('oEditor.CreateCylinder(["NAME:CylinderParameters", "XCenter:=", ' + mm(p.cx) + ', "YCenter:=", ' + mm(p.cy) + ', "ZCenter:=", ' + mm(p.z0) + ', "Radius:=", ' + mm(p.r) + ', "Height:=", ' + mm(p.z1 - p.z0) + ', "WhichAxis:=", "Z", "NumSides:=", "0"], ' + attrs(nm, 'pec', '(255 200 0)', false) + ')');
    } else if (p.kind === 'torus') {
      w('oEditor.CreateTorus(["NAME:TorusParameters", "XCenter:=", "0mm", "YCenter:=", "0mm", "ZCenter:=", ' + mm(p.z) + ', "MajorRadius:=", ' + mm(p.R) + ', "MinorRadius:=", ' + mm(p.r) + ', "WhichAxis:=", "Z"], ' + attrs(nm, 'pec', '(255 200 0)', false) + ')');
    }
  });
  // radiation box λ/4 beyond the structure
  var b = g.bbox, pad = 75 / g.fa;   // ≈ λ/4 at the lowest frequency, in mm
  w('', 'oEditor.CreateBox(["NAME:BoxParameters", "XPosition:=", ' + mm(b[0] - pad) + ', "YPosition:=", ' + mm(b[2] - pad) + ', "ZPosition:=", ' + mm(b[4] - pad) + ', "XSize:=", ' + mm(b[1] - b[0] + 2 * pad) + ', "YSize:=", ' + mm(b[3] - b[2] + 2 * pad) + ', "ZSize:=", ' + mm(b[5] - b[4] + 2 * pad) + '], ' + attrs('AirBox', 'vacuum', '(128 255 255)', true) + ')');
  w('oBnd = oDesign.GetModule("BoundarySetup")');
  if (pec.length) w('oBnd.AssignPerfectE(["NAME:PerfE1", "Objects:=", [' + pec.map(function (s) { return '"' + s + '"'; }).join(', ') + '], "InfGroundPlane:=", False])');
  w('oBnd.AssignRadiation(["NAME:Rad1", "Objects:=", ["AirBox"], "IsFssReference:=", False, "IsForPML:=", False])');
  if (g.port) {
    var p1 = g.port.p1, p2 = g.port.p2, wd = g.portWidth || 1;
    w('', '# Lumped port: a small vertical sheet across the feed gap, with its integration line from p1 to p2',
      'oEditor.CreateRectangle(["NAME:RectangleParameters", "IsCovered:=", True, "XStart:=", ' + mm(p1[0]) + ', "YStart:=", ' + mm(p1[1] - wd / 2) + ', "ZStart:=", ' + mm(p1[2]) + ', "Width:=", ' + mm(wd) + ', "Height:=", ' + mm(p2[2] - p1[2]) + ', "WhichAxis:=", "X"], ' + attrs('PortSheet', 'vacuum', '(255 0 0)', false) + ')',
      'oBnd.AssignLumpedPort(["NAME:1", "Objects:=", ["PortSheet"], "RenormalizeAllTerminals:=", True, "DoDeembed:=", False, ["NAME:Modes", ["NAME:Mode1", "ModeNum:=", 1, "UseIntLine:=", True, ["NAME:IntLine", "Start:=", [' + p1.map(mm).join(', ') + '], "End:=", [' + p2.map(mm).join(', ') + ']], "AlignmentGroup:=", 0, "CharImp:=", "Zpi", "RenormImp:=", "' + g.z0 + 'ohm"]], "ShowReporterFilter:=", False, "ReporterFilter:=", [True], "Impedance:=", "' + g.z0 + 'ohm"])');
  }
  w('', 'oSetup = oDesign.GetModule("AnalysisSetup")',
    'oSetup.InsertSetup("HfssDriven", ["NAME:Setup1", "Frequency:=", "' + f4(g.f0) + 'GHz", "MaximumPasses:=", 12, "MaxDeltaS:=", 0.02])',
    'oSetup.InsertFrequencySweep("Setup1", ["NAME:Sweep1", "IsEnabled:=", True, "RangeType:=", "LinearCount", "RangeStart:=", "' + f4(g.fa) + 'GHz", "RangeEnd:=", "' + f4(g.fb) + 'GHz", "RangeCount:=", 401, "Type:=", "Interpolating", "SaveFields:=", False])',
    'oProject.SaveAs("' + baseName() + '.aedt", True)');
  download(baseName() + '-hfss.py', L.join('\n') + '\n', 'text/x-python');
}

/* Bounding box (mm) for the radiation box. */
function geomBBox(g) {
  var b = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9];
  function add(x, y, z) { b[0] = Math.min(b[0], x); b[1] = Math.max(b[1], x); b[2] = Math.min(b[2], y); b[3] = Math.max(b[3], y); b[4] = Math.min(b[4], z); b[5] = Math.max(b[5], z); }
  if (g.sub) { add(g.sub.x0, g.sub.y0, 0); add(g.sub.x1, g.sub.y1, g.sub.h); }
  if (g.ground) { add(g.ground.x0, g.ground.y0, 0); add(g.ground.x1, g.ground.y1, 0); }
  g.parts.forEach(function (p) {
    if (p.kind === 'rect') { add(p.x0, p.y0, p.z); add(p.x1, p.y1, p.z); }
    else if (p.kind === 'poly') p.pts.forEach(function (q) { add(q[0], q[1], p.z); });
    else if (p.kind === 'circle') { add(p.cx - p.r, p.cy - p.r, p.z); add(p.cx + p.r, p.cy + p.r, p.z); }
    else if (p.kind === 'cylz') { add(p.cx - p.r, p.cy - p.r, p.z0); add(p.cx + p.r, p.cy + p.r, p.z1); }
    else if (p.kind === 'torus') { add(-p.R - p.r, -p.R - p.r, p.z - p.r); add(p.R + p.r, p.R + p.r, p.z + p.r); }
    else if (p.kind === 'line3d') p.pts.forEach(function (q) { add(q[0], q[1], q[2]); });
  });
  return b;
}
function finishGeom(g) { g.bbox = geomBBox(g); g.t = g.t || 0.035; return g; }

function updateExportButtons(R) {
  var g = R.geom;
  document.getElementById('ex-dxf').disabled = !g;
  document.getElementById('ex-cst').disabled = !g || !g.cad;
  document.getElementById('ex-hfss').disabled = !g || !g.cad;
  document.getElementById('ex-s11').disabled = !R.s11;
  document.getElementById('ex-pat').disabled = !R.pattern;
  document.getElementById('ex-field').disabled = !R.fields;
  document.getElementById('ex-geom-note').textContent = !g ? 'Geometry export is not available for this type.' : (g.note || '');
}
