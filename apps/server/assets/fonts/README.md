# Fonts embedded in the exception register PDF

The same faces and subsets the web app serves (`apps/web/public/fonts/`, from the `@fontsource`
packages, version 5.3.x), unpacked from WOFF2 to TrueType by `make og-assets` (`scripts/woff2-to-ttf.py`,
pinned fonttools). The PDF writer (pdfkit/fontkit) cannot subset WOFF2 composite glyphs, so it reads these TTF files
and embeds only the glyphs a document uses.

| File | Family | Licence |
|---|---|---|
| `ibm-plex-sans-*` | IBM Plex Sans | SIL Open Font License 1.1, `LICENSE-IBM-Plex-Sans.txt` |
| `ibm-plex-sans-arabic-*` | IBM Plex Sans Arabic | SIL Open Font License 1.1, `LICENSE-IBM-Plex-Sans-Arabic.txt` |
| `ibm-plex-mono-*` | IBM Plex Mono | SIL Open Font License 1.1, `LICENSE-IBM-Plex-Mono.txt` |
| `newsreader-*` | Newsreader | SIL Open Font License 1.1, `LICENSE-Newsreader.txt` |
