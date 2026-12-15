/* Shared constants and numerical routines. Everything is in SI units. */
"use strict";

var C0 = 299792458;            // speed of light (m/s)
var MU0 = 4e-7 * Math.PI;      // vacuum permeability (H/m)
var EPS0 = 1 / (MU0 * C0 * C0);
var ETA0 = MU0 * C0;           // free-space impedance ≈ 376.73 Ω
var SIG_CU = 5.8e7;            // copper conductivity (S/m)
var PI = Math.PI;
var EULER = 0.5772156649015329;

/* Composite Simpson rule on [a, b] with n intervals. */
function simps(f, a, b, n) {
  if (n % 2 !== 0) n++;
  var h = (b - a) / n, s = f(a) + f(b);
  for (var i = 1; i < n; i++) s += (i % 2 === 0 ? 2 : 4) * f(a + i * h);
  return (h / 3) * s;
}

/* Bessel J0, rational approximation (fast, |err| < 1e-8). */
function J0(x) {
  var ax = Math.abs(x), y, z, xx, p1, q1;
  if (ax < 8.0) {
    y = x * x;
    return (57568490574.0 + y * (-13362590354.0 + y * (651619640.7 + y *
            (-11214424.18 + y * (77392.33017 + y * (-184.9052456)))))) /
           (57568490411.0 + y * (1029532985.0 + y * (9494680.718 + y *
            (59272.64853 + y * (267.8532712 + y)))));
  }
  z = 8.0 / ax; y = z * z; xx = ax - 0.785398164;
  p1 = 1.0 + y * (-1.098628627e-3 + y * (2.734510407e-5 + y * (-2.073370639e-6 + y * 2.093887211e-7)));
  q1 = -1.562499995e-2 + y * (1.430488765e-4 + y * (-6.911147651e-6 + y * (7.621095161e-7 + y * (-9.34945152e-8))));
  return Math.sqrt(0.636619772 / ax) * (Math.cos(xx) * p1 - z * Math.sin(xx) * q1);
}

/* Bessel Jn(x) of integer order from Bessel's integral; the trapezoid rule
   over a full period converges exponentially, so this is accurate to ~1e-14. */
function Jn(n, x) {
  var N = 48 + 2 * Math.ceil(Math.abs(x) + Math.abs(n)), s = 0;
  for (var i = 0; i < N; i++) {
    var t = 2 * PI * i / N;
    s += Math.cos(n * t - x * Math.sin(t));
  }
  return s / N;
}
/* Derivative J1'(x) = J0(x) − J1(x)/x */
function J1p(x) { return Math.abs(x) < 1e-12 ? 0.5 : Jn(0, x) - Jn(1, x) / x; }

/* Sine and cosine integrals by Simpson integration of smooth integrands. */
function Si(x) {
  if (x === 0) return 0;
  var n = 2 * Math.ceil(Math.max(100, 30 * Math.abs(x)));
  return simps(function (t) { return t === 0 ? 1 : Math.sin(t) / t; }, 0, x, n);
}
function Ci(x) {
  var n = 2 * Math.ceil(Math.max(100, 30 * Math.abs(x)));
  return EULER + Math.log(x) + simps(function (t) { return t === 0 ? 0 : (Math.cos(t) - 1) / t; }, 0, x, n);
}

/* Fresnel integrals C(x) = ∫₀ˣ cos(πt²/2) dt, S(x) = ∫₀ˣ sin(πt²/2) dt. */
function fresnel(x) {
  var sgn = x < 0 ? -1 : 1, ax = Math.abs(x), C, S;
  if (ax <= 3) {
    var t = PI * ax * ax / 2, t2 = t * t, termC = ax, termS = ax * t / 3, sC = 0, sS = 0;
    // C = Σ (−1)^n t^{2n} x /((2n)!(4n+1)),  S = Σ (−1)^n t^{2n+1} x /((2n+1)!(4n+3))
    var pc = ax, ps = ax * t;
    for (var n = 0; n < 60; n++) {
      termC = pc / (4 * n + 1);
      termS = ps / (4 * n + 3);
      sC += termC; sS += termS;
      if (Math.abs(termC) < 1e-17 && Math.abs(termS) < 1e-17) break;
      pc *= -t2 / ((2 * n + 1) * (2 * n + 2));
      ps *= -t2 / ((2 * n + 2) * (2 * n + 3));
    }
    C = sC; S = sS;
  } else {
    var z = PI * ax * ax, z2 = z * z;
    var f = (1 - 3 / z2 + 105 / (z2 * z2) - 10395 / (z2 * z2 * z2)) / (PI * ax);
    var g = (1 - 15 / z2 + 945 / (z2 * z2) - 135135 / (z2 * z2 * z2)) / (PI * PI * ax * ax * ax);
    var ph = PI * ax * ax / 2, s = Math.sin(ph), c = Math.cos(ph);
    C = 0.5 + f * s - g * c;
    S = 0.5 - f * c - g * s;
  }
  return [sgn * C, sgn * S];
}

/* ── Complex helpers, numbers as [re, im] ── */
function cadd(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
function csub(a, b) { return [a[0] - b[0], a[1] - b[1]]; }
function cmul(a, b) { return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]; }
function cdiv(a, b) { var d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; }
function cexpj(t) { return [Math.cos(t), Math.sin(t)]; }
function cabs2(a) { return a[0] * a[0] + a[1] * a[1]; }

/* Solve the complex linear system A x = b (Gaussian elimination, partial pivoting). */
function csolve(A, b) {
  var n = b.length, M = A.map(function (r, i) { return r.slice().concat([b[i]]); });
  for (var k = 0; k < n; k++) {
    var p = k, best = cabs2(M[k][k]);
    for (var i = k + 1; i < n; i++) { var v = cabs2(M[i][k]); if (v > best) { best = v; p = i; } }
    var tmp = M[k]; M[k] = M[p]; M[p] = tmp;
    for (i = k + 1; i < n; i++) {
      var f = cdiv(M[i][k], M[k][k]);
      for (var j = k; j <= n; j++) M[i][j] = csub(M[i][j], cmul(f, M[k][j]));
    }
  }
  var x = new Array(n);
  for (i = n - 1; i >= 0; i--) {
    var s = M[i][n];
    for (j = i + 1; j < n; j++) s = csub(s, cmul(M[i][j], x[j]));
    x[i] = cdiv(s, M[i][i]);
  }
  return x;
}

/* ── Microstrip helpers ── */
function ereffOf(er, h, W) { return (er + 1) / 2 + (er - 1) / 2 * Math.pow(1 + 12 * h / W, -0.5); }
function dLOf(h, W, ereff) { return 0.412 * h * (ereff + 0.3) * (W / h + 0.264) / ((ereff - 0.258) * (W / h + 0.8)); }
/* Width of a microstrip line of impedance Z on (er, h) — Wheeler/Hammerstad synthesis. */
function microstripWidth(Z, er, h) {
  var A = Z / 60 * Math.sqrt((er + 1) / 2) + (er - 1) / (er + 1) * (0.23 + 0.11 / er);
  var B = 377 * PI / (2 * Z * Math.sqrt(er));
  var wd = 8 * Math.exp(A) / (Math.exp(2 * A) - 2);
  if (!(wd > 0 && wd < 2)) {
    wd = (2 / PI) * (B - 1 - Math.log(2 * B - 1) + (er - 1) / (2 * er) * (Math.log(B - 1) + 0.39 - 0.61 / er));
  }
  return wd * h;
}

/* ── Thin-wire dipoles with sinusoidal current (induced-EMF method) ── */
/* Input (base-referenced) impedance of a centre-fed dipole of length l, wire radius a. */
function dipoleZin(l, a, k) {
  var kl = k * l, eta = ETA0;
  var Rr = eta / (2 * PI) * (EULER + Math.log(kl) - Ci(kl) +
           0.5 * Math.sin(kl) * (Si(2 * kl) - 2 * Si(kl)) +
           0.5 * Math.cos(kl) * (EULER + Math.log(kl / 2) + Ci(2 * kl) - 2 * Ci(kl)));
  var Xm = eta / (4 * PI) * (2 * Si(kl) + Math.cos(kl) * (2 * Si(kl) - Si(2 * kl)) -
           Math.sin(kl) * (2 * Ci(kl) - Ci(2 * kl) - Ci(2 * k * a * a / l)));
  var s2 = Math.pow(Math.sin(kl / 2), 2);
  return [Rr / s2, Xm / s2, Rr, Xm];
}
/* Mutual impedance between two parallel side-by-side dipoles (lengths l1, l2, spacing d),
   referenced to their base currents. Exact field of a sinusoidal current filament,
   integrated numerically along element 2. */
function mutualZ(l1, l2, d, k) {
  var h1 = l1 / 2, h2 = l2 / 2, c1 = Math.cos(k * h1), n = 240;
  function integrand(z, part) {
    var R1 = Math.sqrt(d * d + (z - h1) * (z - h1)), R2 = Math.sqrt(d * d + (z + h1) * (z + h1)), r = Math.sqrt(d * d + z * z);
    var re = Math.cos(k * R1) / R1 + Math.cos(k * R2) / R2 - 2 * c1 * Math.cos(k * r) / r;
    var im = -Math.sin(k * R1) / R1 - Math.sin(k * R2) / R2 + 2 * c1 * Math.sin(k * r) / r;
    return (part ? im : re) * Math.sin(k * (h2 - Math.abs(z)));
  }
  var Ire = 2 * simps(function (z) { return integrand(z, 0); }, 0, h2, n);
  var Iim = 2 * simps(function (z) { return integrand(z, 1); }, 0, h2, n);
  // Z21 = j η /(4π sin(kh1) sin(kh2)) · ∫ [...] I2 dz
  var f = ETA0 / (4 * PI * Math.sin(k * h1) * Math.sin(k * h2));
  return [-f * Iim, f * Ire];
}
/* Normalized far-field of a dipole of length l with sinusoidal current, per unit base current. */
function dipoleField(theta, l, k) {
  var st = Math.sin(theta);
  if (Math.abs(st) < 1e-9) return 0;
  return (Math.cos(k * l / 2 * Math.cos(theta)) - Math.cos(k * l / 2)) / (st * Math.sin(k * l / 2));
}

/* Numerical directivity of a power pattern P(θ, φ). Returns { D, thMax, phMax }. */
function numDirectivity(P, hemi, nT, nP) {
  nT = nT || 180; nP = nP || 360;
  var tMax = hemi ? PI / 2 : PI, dT = tMax / nT, dP = 2 * PI / nP, tot = 0, mx = 0, tm = 0, pm = 0;
  for (var i = 0; i < nT; i++) {
    var th = (i + 0.5) * dT, st = Math.sin(th);
    for (var j = 0; j < nP; j++) {
      var ph = (j + 0.5) * dP, v = P(th, ph);
      tot += v * st;
      if (v > mx) { mx = v; tm = th; pm = ph; }
    }
  }
  // check the poles and the broadside direction exactly as well
  [[0, 0], [PI, 0]].forEach(function (q) { if (!hemi || q[0] <= PI / 2) { var v = P(q[0], q[1]); if (v > mx) { mx = v; tm = q[0]; pm = q[1]; } } });
  return { D: 4 * PI * mx / (tot * dT * dP), thMax: tm, phMax: pm, Pmax: mx };
}

function dB10(x) { return 10 * Math.log10(x); }
function fmt(v, d) { return (typeof v !== 'number' || !isFinite(v)) ? '—' : v.toFixed(d); }
