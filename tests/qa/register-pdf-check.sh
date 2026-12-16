#!/bin/sh
# Text and page checks of the rendered register (run in the sdkdue-qa-pdftools image by `make register-pdf-check`).
set -eu
cd /out
fail() { echo "register-pdf-check: $*" >&2; exit 1; }
for l in en ar; do
	pages=$(pdfinfo register-$l.pdf | awk '/^Pages:/ {print $2}')
	[ "$pages" -ge 2 ] || fail "$l: expected several pages, got $pages"
	pdffonts register-$l.pdf | tail -n +3 | awk '{ if ($(NF-4) != "yes") exit 1 }' || fail "$l: a font is not embedded"
	pdftotext -layout register-$l.pdf register-$l.txt
	for page in $(seq 1 "$pages"); do
		pdftotext -f "$page" -l "$page" -layout register-$l.pdf - > page.txt
		grep -q "$page / $pages" page.txt || fail "$l: page number missing on page $page"
	done
	pdftoppm -r 60 -png register-$l.pdf page-$l
done
t=register-en.txt
for text in "Target API exception register" "Prepared for: Acme Logistics GmbH" "Rule set: cycle 2026" "PACKAGE NAME" "REQUIRED" "LATEST EVIDENCE" "not affiliated" "com.acme.field." "service33"; do
	grep -q "$text" $t || fail "en: missing \"$text\""
done
[ "$(grep -c 'PACKAGE NAME' $t)" -ge 2 ] || fail "en: the table header is not repeated"
a=register-ar.txt
# Arabic text is extracted from shaped glyphs (presentation forms), so these checks stay on Latin data and layout.
for text in "com.acme.field." "service33" "SDKDue" "(v1)" "13/12/2026"; do
	grep -q "$text" $a || fail "ar: missing \"$text\""
done
[ "$(grep -c 'com.acme.field.' $a)" -eq 34 ] || fail "ar: expected 34 rows"
[ "$(grep -c 'com.acme.field.' $t)" -eq 34 ] || fail "en: expected 34 rows"
echo "register-pdf-check: ok (en $(pdfinfo register-en.pdf | awk '/^Pages:/ {print $2}') pages, ar $(pdfinfo register-ar.pdf | awk '/^Pages:/ {print $2}') pages)"
