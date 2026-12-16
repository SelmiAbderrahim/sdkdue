"""`make og-assets`: unpack every woff2 face in a folder to TTF, so librsvg/fontconfig can draw it.

Fontsource names Newsreader's static instances "Newsreader 16pt 16pt <Weight>"; the family is renamed to plain
"Newsreader" so the SVG sources can ask for it by the name the web app uses.
"""

import pathlib
import sys

from fontTools.ttLib import TTFont

source, target = (pathlib.Path(arg) for arg in sys.argv[1:3])
for path in sorted(source.glob("*.woff2")):
    font = TTFont(path)
    font.flavor = None
    if path.name.startswith("newsreader-"):
        names = font["name"]
        for record in list(names.names):
            if record.nameID in (1, 16):
                names.setName("Newsreader", record.nameID, record.platformID, record.platEncID, record.langID)
    font.save(target / f"{path.stem}.ttf")
    print(f"unpacked {path.name}")
