This repository is a Chrome extension (Manifest V3) published in the Chrome Web Store at https://chromewebstore.google.com/detail/lfimncjldjkopggdallfpodibehmadil

It runs as a content script on https://laws.e-gov.go.jp/ to convert kanji numerals to Arabic numerals and to jump to articles.

- Target only the latest Chrome. Don't add polyfills or fallbacks for other browsers.
- Keep the build output as a single IIFE file named `main.js`. Chrome loads content scripts as classic scripts, so the output can't contain `import` or `export` statements, and `public/manifest.json` refers to that filename.
- Don't change `matches` or add permissions in `public/manifest.json` without asking, because that can trigger a Chrome Web Store review and a permission warning for existing users.
- To verify changes, run `npx biome check`, `npx tsc`, `node --test`, and `npx vite build`.

Before changing anything specific to Chrome extensions, check the official documentation instead of relying on memory: https://developer.chrome.com/docs/extensions/reference/manifest/content-scripts
