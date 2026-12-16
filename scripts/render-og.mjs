/**
 * Rasterize the public social-preview assets.
 *
 * `og-image.svg` is a correct 1200x630 card, but Facebook, LinkedIn, Slack, and
 * X all refuse to render an SVG `og:image` — so the site effectively had no
 * social preview. This rasterizes it to PNG, and emits a square logo for
 * `Organization.logo` in the landing JSON-LD (which was pointing at the wide OG
 * banner, contrary to Google's org-logo guidance).
 *
 * Docker-only, like every other build step here — run it via `make og-assets`,
 * which points fontconfig at the theme's own faces (`apps/web/public/fonts`, see
 * `scripts/og-fonts.conf`) so librsvg draws Newsreader and IBM Plex as the SVG asks.
 *
 * It also packs `favicon.ico` (16, 32 and 48 px PNG frames) from
 * `favicon.svg`: crawlers and older browsers request `/favicon.ico` whatever
 * the page declares.
 *
 * Usage: node scripts/render-og.mjs [favicon]   (`favicon` renders only the icon)
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "apps/web/public");

/**
 * Square app icon ("Ledger" theme): the favicon's shapes at 512 px. Text-free on purpose: an org logo is
 * rendered small, and glyphs at that size turn to mush.
 */
const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 48 48" role="img" aria-label="SDKDue">
	<rect width="48" height="48" rx="11" fill="#1D3F6E"/>
	<rect x="11" y="12" width="26" height="25" rx="4" fill="#FFFFFF"/>
	<path d="M11 16a4 4 0 0 1 4-4h18a4 4 0 0 1 4 4v4H11z" fill="#F0B429"/>
	<path d="M24 33.5V25M19.5 28.5L24 24l4.5 4.5" fill="none" stroke="#1D3F6E" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

/** ICO container with PNG frames (supported by every browser since IE Vista). */
export function packIco(frames) {
	const header = Buffer.alloc(6);
	header.writeUInt16LE(0, 0);
	header.writeUInt16LE(1, 2);
	header.writeUInt16LE(frames.length, 4);
	let offset = 6 + frames.length * 16;
	const entries = frames.map(({ size, png }) => {
		const entry = Buffer.alloc(16);
		entry.writeUInt8(size >= 256 ? 0 : size, 0);
		entry.writeUInt8(size >= 256 ? 0 : size, 1);
		entry.writeUInt8(0, 2);
		entry.writeUInt8(0, 3);
		entry.writeUInt16LE(1, 4);
		entry.writeUInt16LE(32, 6);
		entry.writeUInt32LE(png.length, 8);
		entry.writeUInt32LE(offset, 12);
		offset += png.length;
		return entry;
	});
	return Buffer.concat([header, ...entries, ...frames.map((frame) => frame.png)]);
}

async function renderFavicon() {
	const svg = await readFile(path.join(publicDir, "favicon.svg"));
	const frames = [];
	for (const size of [16, 32, 48]) {
		frames.push({ size, png: await sharp(svg, { density: 384 }).resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9 }).toBuffer() });
	}
	const icoPath = path.join(publicDir, "favicon.ico");
	await writeFile(icoPath, packIco(frames));
	console.log(`wrote ${path.relative(root, icoPath)} (16, 32, 48 px)`);
}

async function render() {
	await renderFavicon();
	if (process.argv[2] === "favicon") return;
	const ogSvg = await readFile(path.join(publicDir, "og-image.svg"));
	const ogPng = path.join(publicDir, "og-image.png");
	await sharp(ogSvg, { density: 144 })
		.resize(1200, 630, { fit: "fill" })
		.png({ compressionLevel: 9 })
		.toFile(ogPng);
	console.log(`wrote ${path.relative(root, ogPng)} (1200x630)`);

	const logoPng = path.join(publicDir, "logo-512.png");
	await sharp(Buffer.from(LOGO_SVG), { density: 144 })
		.resize(512, 512, { fit: "fill" })
		.png({ compressionLevel: 9 })
		.toFile(logoPng);
	console.log(`wrote ${path.relative(root, logoPng)} (512x512)`);

	// Keep the square source alongside the raster so the mark can be re-rendered
	// at another size without reverse-engineering it out of this script.
	const logoSvgPath = path.join(publicDir, "logo.svg");
	await writeFile(logoSvgPath, `${LOGO_SVG}\n`);
	console.log(`wrote ${path.relative(root, logoSvgPath)}`);

	// Maskable icon (full bleed, content inside the 80 % safe zone) for the web app manifest.
	const maskable = path.join(publicDir, "icon-maskable-512.png");
	await sharp(await readFile(path.join(publicDir, "icon-maskable.svg")), { density: 1024 }).resize(512, 512, { fit: "fill" }).png({ compressionLevel: 9 }).toFile(maskable);
	console.log(`wrote ${path.relative(root, maskable)} (512x512)`);

	// Home-screen icons: the manifest's 192 px one, and Apple's, full bleed (iOS cuts the corners and fills transparency black).
	const icon192 = path.join(publicDir, "icon-192.png");
	await sharp(Buffer.from(LOGO_SVG), { density: 144 }).resize(192, 192, { fit: "fill" }).png({ compressionLevel: 9 }).toFile(icon192);
	console.log(`wrote ${path.relative(root, icon192)} (192x192)`);
	const touchIcon = path.join(publicDir, "apple-touch-icon.png");
	await sharp(await readFile(path.join(publicDir, "icon-maskable.svg")), { density: 384 }).resize(180, 180, { fit: "fill" }).flatten({ background: "#1D3F6E" }).png({ compressionLevel: 9 }).toFile(touchIcon);
	console.log(`wrote ${path.relative(root, touchIcon)} (180x180)`);

	// The mark for email headers: a PNG on the sender's own domain (many mail clients do not draw SVG).
	const emailMark = path.join(publicDir, "email-mark.png");
	await sharp(await readFile(path.join(publicDir, "mark.svg")), { density: 384 }).resize(96, 96, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9 }).toFile(emailMark);
	console.log(`wrote ${path.relative(root, emailMark)} (96x96)`);
}

render().catch((error) => {
	console.error(error);
	process.exit(1);
});
