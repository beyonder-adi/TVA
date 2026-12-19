# TVA Identity Generator

Static site: `index.html`, `style.css`, `app.js`, plus your untouched templates in `assets/`.

## Run
- **Hosted** (any static host / GitHub Pages / Netlify): upload the folder as-is.
- **Local**: `python3 -m http.server 8000` in this folder, then open http://localhost:8000
- **Double-click `index.html`**: works too. Browsers block canvas export for images read straight from disk, so the page will ask you to select the two template PNGs once (they stay on your device).

## Template geometry (original 3030 x 4800 px)
- Photo frame interior: x 733, y 2196, 1565 x 2018
- Number strip text area: centre x 1530, y 699, digit height 122 px
- Name: two lower plates (centres x 1013 / 2015, y 4610) or the slim dark band under the photo (y 4253)

All of these constants are at the top of `app.js`.
