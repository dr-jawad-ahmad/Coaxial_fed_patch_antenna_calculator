/* Near-field physics for the field monitors. Complex numbers are [re, im]; vectors are
   arrays of three complex numbers. Time convention e^{jωt}. SI units throughout. */
"use strict";

function cscale(a, s) { return [a[0] * s, a[1] * s]; }
function cjmul(a) { return [-a[1], a[0]]; }            // j·a
function cexpmj(t) { return [Math.cos(t), -Math.sin(t)]; } // e^{−jt}
function cabs(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1]); }
function vzero() { return [[0, 0], [0, 0], [0, 0]]; }
function vaddTo(acc, v) { for (var i = 0; i < 3; i++) { acc[i][0] += v[i][0]; acc[i][1] += v[i][1]; } return acc; }

/* Centre-fed thin dipole along z (from −hl to +hl) with the sinusoidal current
   I(z) = Im sin[k(hl − |z|)]. Exact fields of that current (closed form), at
   cylindrical (ρ, z). Returns complex { Erho, Ez, Hphi }. */
function dipoleNearField(Im, hl, k, rho, z) {
  var R1 = Math.sqrt(rho * rho + (z - hl) * (z - hl)), R2 = Math.sqrt(rho * rho + (z + hl) * (z + hl)), r = Math.sqrt(rho * rho + z * z);
  var e1 = cexpmj(k * R1), e2 = cexpmj(k * R2), e0 = cexpmj(k * r), ckh = Math.cos(k * hl);
  var sz = [e1[0] / R1 + e2[0] / R2 - 2 * ckh * e0[0] / r, e1[1] / R1 + e2[1] / R2 - 2 * ckh * e0[1] / r];
  var sr = [(z - hl) * e1[0] / R1 + (z + hl) * e2[0] / R2 - 2 * z * ckh * e0[0] / r,
            (z - hl) * e1[1] / R1 + (z + hl) * e2[1] / R2 - 2 * z * ckh * e0[1] / r];
  var sh = [e1[0] + e2[0] - 2 * ckh * e0[0], e1[1] + e2[1] - 2 * ckh * e0[1]];
  var c = ETA0 / (4 * PI);
  return {
    Ez: cmul(Im, cscale(cjmul(sz), -c)),
    Erho: cmul(Im, cscale(cjmul(sr), c / rho)),
    Hphi: cmul(Im, cscale(cjmul(sh), 1 / (4 * PI * rho)))
  };
}

/* Short current element I·dl along unit vector d at the origin; field at vector R (exact
   Hertzian-dipole expressions, near and far terms). Adds into E and H accumulators. */
function hertzAdd(Idl, d, R, k, E, H) {
  var r = Math.sqrt(R[0] * R[0] + R[1] * R[1] + R[2] * R[2]);
  if (r < 1e-12) return;
  var u = [R[0] / r, R[1] / r, R[2] / r], ud = u[0] * d[0] + u[1] * d[1] + u[2] * d[2], kr = k * r;
  var ph = cexpmj(kr);
  // radial factor 2(1 + 1/(jkr))/r², transverse factor jk/r (1 + 1/(jkr) − 1/(kr)²), H factor jk/r (1 + 1/(jkr))
  var a1 = [1, -1 / kr], a2 = [1 - 1 / (kr * kr), -1 / kr];
  var fr = cscale(a1, 2 / (r * r)), ft = cjmul(cscale(a2, k / r)), fh = cjmul(cscale(a1, k / r));
  var cE = cmul(Idl, cscale(ph, ETA0 / (4 * PI))), cH = cmul(Idl, cscale(ph, 1 / (4 * PI)));
  var er = cmul(cE, fr), et = cmul(cE, ft), hh = cmul(cH, fh);
  var dxu = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  for (var i = 0; i < 3; i++) {
    var tv = u[i] * ud - d[i];   // (û(û·d) − d) = θ̂ sinθ for d = ẑ
    E[i][0] += er[0] * ud * u[i] + et[0] * tv; E[i][1] += er[1] * ud * u[i] + et[1] * tv;
    H[i][0] += hh[0] * dxu[i]; H[i][1] += hh[1] * dxu[i];
  }
}
/* Field of a piecewise-linear current path: pts (m), I at each segment midpoint. */
function pathField(pts, Iseg, P, k, image) {
  var E = vzero(), H = vzero();
  for (var s = 0; s < pts.length - 1; s++) {
    var a = pts[s], b = pts[s + 1], dl = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.sqrt(dl[0] * dl[0] + dl[1] * dl[1] + dl[2] * dl[2]);
    if (!(L > 0)) continue;
    var d = [dl[0] / L, dl[1] / L, dl[2] / L], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    hertzAdd(cscale(Iseg[s], L), d, [P[0] - m[0], P[1] - m[1], P[2] - m[2]], k, E, H);
    if (image) hertzAdd(cscale(Iseg[s], L), [-d[0], -d[1], d[2]], [P[0] - m[0], P[1] - m[1], P[2] + m[2]], k, E, H);
  }
  return { E: E, H: H };
}

/* Rectangular-patch TM₁₀ cavity field. Patch centred at (cx, cy), length L along x
   (resonant), width W along y. V is the complex edge voltage. Returns plane vectors
   [x, y, z] for E, H (inside the cavity) and the surface current J on the patch. */
function rectCavity(V, L, W, h, w, x, y, cx, cy, dirY) {
  var u = dirY ? y - cy : x - cx, v = dirY ? x - cx : y - cy, Lr = dirY ? W : L, Wr = dirY ? L : W;
  if (Math.abs(u) > Lr / 2 || Math.abs(v) > Wr / 2) return null;
  var xi = u + Lr / 2, ez = cscale(V, Math.cos(PI * xi / Lr) / h);
  var hv = cjmul(cscale(V, PI / (Lr * h * w * MU0) * Math.sin(PI * xi / Lr)));   // H along the width direction
  // J = −ẑ × H: for H along +y the current is along +x
  var Hx = dirY ? cscale(hv, -1) : [0, 0], Hy = dirY ? [0, 0] : hv;
  return { E: [[0, 0], [0, 0], ez], H: [Hx, Hy, [0, 0]], J: [Hy, cscale(Hx, -1), [0, 0]] };
}
