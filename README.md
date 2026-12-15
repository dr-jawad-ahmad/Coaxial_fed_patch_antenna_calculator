# Antenna design calculator

A free, browser-based antenna design calculator. Plain HTML, CSS and JavaScript with no dependencies and no build step.

**Live:** https://dr-jawad-ahmad.github.io/Coaxial_fed_patch_antenna_calculator/

## Antenna types

| Group | Types | Model |
|---|---|---|
| Patch | Rectangular / square (coax, inset, edge feed with λ/4 transformer), circular, circularly polarized (nearly square or truncated corners) | Transmission-line and cavity models, numerical G₁/G₁₂, Jackson Q factors |
| Arrays | Linear and planar patch arrays with beam steering, uniform or Dolph–Chebyshev taper | Element pattern × array factor, numerical directivity |
| Wire | Dipole, monopole, small loop, axial-mode helix | Induced-EMF impedance (Si/Ci), small-loop formulas, Kraus helix formulas |
| High gain | Yagi-Uda, optimum-gain pyramidal horn | Coupled-element induced-EMF solver; Fresnel-integral aperture model |
| Wideband (approximate) | UWB printed disc monopole, Vivaldi | Empirical design rules |

Each page shows dimensions, impedance, S₁₁ over a frequency range you choose, gain, a rotatable 3D pattern and two 2D cuts. The equations used are listed on every page.

## Files

- `index.html` – page layout
- `css/app.css` – styles
- `js/math.js` – Bessel, Si/Ci, Fresnel, complex algebra, dipole self and mutual impedance
- `js/plots.js` – S₁₁, 3D pattern and polar-cut plots
- `js/app.js` – antenna-type selector, inputs and results
- `js/antennas/*.js` – one file per antenna family

Link a page directly with its type, for example `#yagi`, `#horn` or `#circ`.
