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

Each page shows dimensions, impedance, S₁₁ over a frequency range you choose, a Smith chart, VSWR, Z(f) = R + jX, radiation and total efficiency, gain, a rotatable 3D pattern and two 2D cuts. The equations used are listed on every page.

A **field monitor** shows the E-field, H-field and surface current at any frequency you pick, as a colour map with arrows, a peak or instantaneous (phase ωt, animated) view, and an editable dB or linear scale. The same frequency drives the 3D pattern and cuts, which can show gain, realized gain or directivity. The field models are analytical: cavity modes for the patches, the exact fields of the sinusoidal current for dipoles, monopoles and Yagi elements, short-element summation for the loop and helix, and the TE₁₀ aperture field for the horn. Fields are scaled to 1 W available at the port.

**Exports:** a PNG button on every plot; CSV files of the results, the S₁₁/impedance sweep, the pattern (cuts and full θ-φ grid) and the field map; a printable report (choose *Save as PDF* in the print dialog); and the geometry as DXF (all types except the UWB designs), a CST Studio macro or an Ansys HFSS script (patches, arrays, dipole, monopole, loop and Yagi). The CST and HFSS scripts build the geometry, materials, boundaries, a port where the feed is a probe, gap or line, and field monitors; check the port and mesh before solving.

**Compare two designs:** save the current design as A or B (any two types), and the page overlays their S₁₁ and pattern cuts on one absolute scale and lists every input and result side by side with the difference. Saved designs stay in the browser.

Printed antennas have a substrate library (FR4, Rogers RT/duroid, RO3000, RO4000 and TMM, Taconic, Arlon, alumina, quartz) that fills in εᵣ, tan δ and a common thickness. Check the values against the current datasheet.

## Files

- `index.html` – page layout
- `css/app.css` – styles
- `js/math.js` – Bessel, Si/Ci, Fresnel, complex algebra, dipole self and mutual impedance
- `js/plots.js` – S₁₁, 3D pattern and polar-cut plots
- `js/analysis.js` – Smith chart, VSWR, impedance and efficiency plots
- `js/fields.js` – near-field formulas (dipole closed form, short current elements, patch cavity mode)
- `js/monitors.js` – field monitor and pattern-at-frequency
- `js/export.js` – PNG, CSV, report, DXF, CST and HFSS exports
- `js/compare.js` – side-by-side comparison of two saved designs
- `js/app.js` – antenna-type selector, inputs and results
- `js/antennas/*.js` – one file per antenna family

Link a page directly with its type, for example `#yagi`, `#horn` or `#circ`.
