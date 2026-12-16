# Third-party notices

SDKDue is licensed under the [GNU Affero General Public License](LICENSE), version 3 or later. It derives from the code of
Pulsy. The parts below belong to others and keep their own licenses.

## Fonts

The web app serves these fonts and the register PDF embeds them. They are under the SIL Open Font License 1.1; the full texts are beside
the files, in `apps/web/public/fonts/` and `apps/server/assets/fonts/`.

| Font | License file |
|---|---|
| IBM Plex Sans | `LICENSE-IBM-Plex-Sans.txt` |
| IBM Plex Sans Arabic | `LICENSE-IBM-Plex-Sans-Arabic.txt` |
| IBM Plex Mono | `LICENSE-IBM-Plex-Mono.txt` |
| Newsreader | `LICENSE-Newsreader.txt` |

## Copied code

The components in `apps/web/src/components/ui/` started as copies from [shadcn/ui](https://ui.shadcn.com) and were changed here:

```text
MIT License

Copyright (c) 2023 shadcn

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Facts from Google

The policy rules in `apps/server/policy-rules.json` are facts that we read on Google's public pages. Each rule names its
source. Google Play and Android are trademarks of Google LLC. SDKDue is not affiliated with, endorsed by or sponsored by Google.

## Dependencies

Packages are installed from npm and are not part of this repository. These are the licenses of everything that the running app needs.
All of them can be combined with the AGPL. `make dependencies-check` fails when a package brings another one.

| License | Packages |
|---|---|
| `MIT` | All packages that are not named below |
| `ISC` | `anymatch`, `fastq`, `glob-parent`, `inherits`, `lru-cache`, `lucide-react`, `picocolors`, `saxes`, `semver`, `setprototypeof`, `siginfo`, `yaml` |
| `Apache-2.0` | `@drizzle-team/brocli`, `@swc/helpers`, `class-variance-authority`, `didyoumean`, `drizzle-orm`, `expect-type`, `react-helmet-async`, `ts-interface-checker`, `typescript`, `xml-name-validator` |
| `BSD-3-Clause` | `istanbul-lib-coverage`, `istanbul-lib-report`, `istanbul-reports`, `qs`, `source-map`, `source-map-js`, `tough-cookie` |
| `BSD-2-Clause` | `domelementtype`, `domhandler`, `domutils`, `entities`, `webidl-conversions` |
| `Unlicense` | `isbot`, `postgres` |
| `MIT-0` | `@csstools/color-helpers` |
| `(MIT AND Zlib)` | `pako` |
| `0BSD` | `tslib` |
