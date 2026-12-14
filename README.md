# TDS Field Prep SHOP

Shop version of TDS Field Prep: build HVAC duct pieces, duct runs with taps and fittings, flat sheets with cutouts, brake parts, and racks, stands and hangers in 3D. Send a print for a quote. This version also opens a tech's job file and makes flat pattern DXFs for the plasma table, a stock cut list and a rough quote.

The tech version lives in TinySandwichSr/TDS-Field-Prep-APP and is built from this repo's source.

## Editing

The page is one file (`index.html`) so it works offline and on GitHub Pages. Don't edit it by hand. Edit `src/` and rebuild:

```
python3 build.py --app-out ../TDS-Field-Prep-APP
```

That writes `index.html`, `sw.js` and `manifest.webmanifest` here (SHOP) and in the APP folder (tech version, with every `#SHOP` block taken out so techs never get the cut files). Commit both repos.

- `src/app.js`: piece types, 3D, print, email, and (SHOP only) flat patterns and DXF.
- `src/body.html`, `src/app.css`, `src/base.css`: page and styles.
- `src/vendor/`: three.js r128, OrbitControls, Barlow fonts and the TDS logo, inlined at build time.

(c) 2026 TDS Fabrication LLC, all rights reserved. See LICENSE.
