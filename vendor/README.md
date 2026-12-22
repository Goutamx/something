# Vendored LiquidGlass bundle

- Package: `@ybouane/liquidglass` 1.0.3
- Upstream: https://github.com/ybouane/liquidglass
- Bundle: `ybouane-liquidglass-1.0.3.js` (ES module, self-contained distribution)
- Upstream package metadata declares the MIT license; see `LIQUIDGLASS-LICENSE.txt`.
- The bundle includes `html-to-image` 1.11.13 (MIT); see `THIRD-PARTY-NOTICES.txt`.

The upstream npm metadata has an empty `author` field and its source archive has
no standalone license file. The LiquidGlass notice uses the GitHub repository
owner/commit author (`ybouane`) as the attribution; the bundled html-to-image
notice is copied from its published 1.11.13 package.

The browser app is served as static files, so this pinned bundle is kept local for
reliable same-origin loading and offline service-worker caching. The local CSS
material remains the fallback when WebGL or module loading is unavailable.
