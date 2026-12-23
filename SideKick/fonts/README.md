# SideKick fonts and icons

Served by SideKick itself, so every phone, tablet and browser draws the same letters, symbols and emoji.
`css/fonts.css` lists them. Do not delete or rename files here without updating `css/fonts.css`, `index.html` (preload) and `sw.js` (PRECACHE).

- `sk-emoji-v1.woff2`: colour emoji, up to Emoji 15.0 (Twemoji). Newer emoji, and number keycaps, still come from the device.
- `sk-symbols-v1.woff2`: one-colour arrows, stars, check marks and shapes.
- The rest: Inter (the app), Cousine (codes and timers, "SK Mono"), Gelasio (letters in Roleplaying, "SK Serif"), and the theme fonts.

Rebuild: `build-fonts.py` in the source folder (Python with fonttools and brotli, plus the npm packages it names).

## Credits and licences
- Emoji art: Twemoji, copyright Twitter, Inc and other contributors, CC-BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changed: repackaged as a font, spacing widened, extra combined forms.
- Emoji font build: twemoji-colr-font 15.0.3 / Mozilla twemoji-colr. SIL Open Font License 1.1.
- Symbols: Noto Sans Symbols, Symbols 2, Math and Runic, copyright The Noto Project Authors, SIL Open Font License 1.1; a few shapes from DejaVu Sans, copyright Bitstream, Inc. and the DejaVu contributors (Bitstream Vera licence). Combined and renamed.
- Inter, Cinzel, Cormorant Garamond, Fraunces, Nunito, Caveat, Press Start 2P, VT323, Gelasio, Cousine: SIL Open Font License 1.1 (https://openfontlicense.org), copyright their project authors.

