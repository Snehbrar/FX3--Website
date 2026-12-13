# afilmbyjshn

Portfolio site for Jashan: Punjabi music videos and film, Vancouver.
Plain static site, no build step. Netlify publishes the repo root.

## Files
- `index.html` the page (lens hero, statement, portfolio, West Coast stills, Connect form)
- `styles.css` all styles; one typeface (Inter, self-hosted in `assets/fonts`, OFL licence included)
- `lens.js` the signature lens: Canvas 2D, scroll-driven iris and push-in; no WebGL needed
- `main.js` nav, scroll reveals, YouTube click-to-load players, Connect form validation and submission
- `thank-you/` confirmation page used when the form is sent without JavaScript
- `assets/img` stills rendered procedurally for this site (no stock or downloaded photos), in WebP and JPEG at 1280 and 2400 px
- `netlify.toml` response headers only (caching, basic security headers)

## Still to fill in
- Jashan's direct email or Instagram: see the `PLACEHOLDER` comment in the Connect section of `index.html`.

## Netlify Forms
The `connect` form is static HTML with `data-netlify="true"`, so Netlify detects it at deploy time once form detection is enabled for the project.
