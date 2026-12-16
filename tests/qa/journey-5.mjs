// Journey 5: the exception register, three ways, one set of rows.
//
// The seeded account `j5-<variant>@example.test` holds the demo portfolio (clients "Harbor Group" and "City
// Services"). It creates a read-only API key in /dashboard/api-keys (the secret is shown once), filters the portfolio
// by client "Harbor Group" through the filters panel, and exports the register as CSV and as PDF from the export
// dialog (opened and submitted with the keyboard). Both downloads are read and compared with
// `GET /api/v1/register?client=Harbor Group` (Bearer key, no cookie):
// - CSV: UTF-8 with BOM, the 13 register columns, exactly the API's rows (package, target API, required API), no row
//   of the other client;
// - PDF: a real PDF (header, trailer, page tree), embedded TrueType subsets, text decoded through the fonts' ToUnicode
//   maps holding each API row's package once per row and no package of the other client. In Arabic the account's
//   language is Arabic, so the document is: an embedded font whose name holds "Arabic", Arabic letters in the text,
//   and the table mirrored (the package column sits on the right half of the page; in English, on the left).
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { ORIGIN, heading, shows } from './helpers.mjs';
import { CROSS, go, layoutHolds, openAs, say, shot } from './journey-kit.mjs';

const J = 5;
const CLIENT = 'Harbor Group';
const OTHER = 'City Services';
/** Landscape A4 (apps/server/src/services/register/pdf.ts). */
const PAGE_WIDTH = 841.89;
const COLUMNS = 13;
/** An empty register cell (apps/server/src/services/register/table.ts). */
const DASH = '\u2014';

const lookup = (dict, key) => key.split('.').reduce((node, part) => node?.[part], dict);
function tr(variant, dict, key, values = {}) {
  let template = lookup(dict, key);
  if (typeof values.count === 'number') template = lookup(dict, `${key}_${new Intl.PluralRules(variant.locale).select(values.count)}`) ?? lookup(dict, `${key}_other`) ?? template;
  assert.equal(typeof template, 'string', `locale key ${key}`);
  return template.replace(/{{\s*(\w+)\s*}}/g, (_, name) => String(values[name] ?? ''));
}

async function readDownload(download) {
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  return Buffer.concat(chunks);
}

const api = async (key, path) => {
  const response = await fetch(`${ORIGIN}/api/v1${path}`, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' } });
  assert.equal(response.status, 200, `GET /api/v1${path}`);
  return (await response.json()).data;
};

/** RFC 4180 records (quoted cells, doubled quotes, line breaks inside quotes). */
function parseCsv(text) {
  const records = [];
  let cells = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { cells.push(cell); cell = ''; }
    else if (char === '\r' || char === '\n') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      cells.push(cell); records.push(cells); cells = []; cell = '';
    } else cell += char;
  }
  if (cell || cells.length) { cells.push(cell); records.push(cells); }
  return records;
}

/** Text of a pdfkit document: every shown string decoded through its font's ToUnicode map, with its x position. */
export function readPdf(bytes) {
  const text = bytes.toString('latin1');
  assert.ok(text.startsWith('%PDF-'), 'PDF header');
  assert.ok(/%%EOF\s*$/.test(text), 'PDF trailer');
  const objects = new Map();
  const start = /(\d+)\s+0\s+obj\b/g;
  for (let match = start.exec(text); match; match = start.exec(text)) {
    const at = match.index + match[0].length;
    const end = text.indexOf('endobj', at);
    const streamAt = text.indexOf('stream', at);
    if (streamAt !== -1 && (end === -1 || streamAt < end)) {
      const dict = text.slice(at, streamAt);
      let from = streamAt + 6;
      if (text[from] === '\r') from += 1;
      if (text[from] === '\n') from += 1;
      const length = /\/Length\s+(\d+)\b(?!\s+\d+\s+R)/.exec(dict);
      const to = length ? from + Number(length[1]) : text.indexOf('endstream', from);
      let data = bytes.subarray(from, to);
      if (/\/FlateDecode/.test(dict)) { try { data = inflateSync(data); } catch { data = Buffer.alloc(0); } }
      objects.set(Number(match[1]), { dict, stream: data });
      start.lastIndex = text.indexOf('endobj', to) + 6;
    } else {
      objects.set(Number(match[1]), { dict: text.slice(at, end), stream: null });
      start.lastIndex = end + 6;
    }
  }
  const ref = (dict, name) => { const found = new RegExp(`/${name}\\s+(\\d+)\\s+0\\s+R`).exec(dict); return found ? objects.get(Number(found[1])) : undefined; };
  const utf16 = hex => { let value = ''; for (let i = 0; i + 4 <= hex.length; i += 4) value += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16)); return value; };
  function cmap(source) {
    const map = new Map();
    for (const block of source.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) map.set(parseInt(m[1], 16), utf16(m[2]));
    for (const block of source.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(\[[^\]]*\]|<[0-9a-fA-F]*>)/g)) {
        const low = parseInt(m[1], 16);
        const high = parseInt(m[2], 16);
        if (m[3].startsWith('[')) [...m[3].matchAll(/<([0-9a-fA-F]*)>/g)].forEach((item, index) => map.set(low + index, utf16(item[1])));
        else { const base = m[3].slice(1, -1); for (let code = low; code <= high; code += 1) map.set(code, utf16(base.slice(0, -4)) + String.fromCharCode(parseInt(base.slice(-4), 16) + code - low)); }
      }
    }
    return map;
  }
  const fonts = new Map();
  const baseFonts = [];
  for (const object of objects.values()) {
    for (const block of object.dict.matchAll(/\/Font\s*<<([\s\S]*?)>>/g)) {
      for (const [, name, number] of block[1].matchAll(/\/([^\s/]+)\s+(\d+)\s+0\s+R/g)) {
        const font = objects.get(Number(number));
        if (!font || fonts.has(name)) continue;
        const unicode = ref(font.dict, 'ToUnicode');
        fonts.set(name, unicode?.stream ? cmap(unicode.stream.toString('latin1')) : new Map());
        const base = /\/BaseFont\s*\/([^\s/<>[\]]+)/.exec(font.dict);
        if (base) baseFonts.push(base[1]);
      }
    }
  }
  const tree = [...objects.values()].find(object => /\/Type\s*\/Pages\b/.test(object.dict));
  assert.ok(tree, 'page tree');
  const pageCount = Number(/\/Count\s+(\d+)/.exec(tree.dict)?.[1]);
  const kids = [.../\/Kids\s*\[([^\]]*)\]/.exec(tree.dict)[1].matchAll(/(\d+)\s+0\s+R/g)].map(m => objects.get(Number(m[1])));
  const runs = [];
  const operators = /\/([^\s/[\]<>()]+)\s+[-\d.]+\s+Tf|[-\d.]+\s+[-\d.]+\s+[-\d.]+\s+[-\d.]+\s+([-\d.]+)\s+[-\d.]+\s+Tm|\[((?:[^\]\\]|\\.)*)\]\s*TJ|<([0-9a-fA-F]*)>\s*Tj/g;
  for (const page of kids) {
    const contents = ref(page.dict, 'Contents');
    if (!contents?.stream) continue;
    let font = new Map();
    let x = 0;
    for (const m of contents.stream.toString('latin1').matchAll(operators)) {
      if (m[1]) font = fonts.get(m[1]) ?? new Map();
      else if (m[2]) x = Number(m[2]);
      else {
        const hexes = m[3] !== undefined ? [...m[3].matchAll(/<([0-9a-fA-F]*)>/g)].map(item => item[1]) : [m[4]];
        let shown = '';
        for (const hex of hexes) for (let i = 0; i + 4 <= hex.length; i += 4) shown += font.get(parseInt(hex.slice(i, i + 4), 16)) ?? '';
        runs.push({ x, text: shown });
      }
    }
  }
  return {
    pageCount,
    pages: kids.length,
    embedded: [...objects.values()].filter(object => /\/FontFile2\s+\d+\s+0\s+R/.test(object.dict)).length,
    baseFonts,
    runs,
    text: runs.map(run => run.text).join(''),
  };
}

const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Occurrences of a package name not continued by another package-name character. */
const occurrences = (text, packageName) => [...text.matchAll(new RegExp(`${escape(packageName)}(?![a-z0-9_.])`, 'g'))].length;
const rowKey = (packageName, target, required) => `${packageName}|${target}|${required}`;
const multiset = values => [...values].sort();

async function createKey(page, variant) {
  const t = say(variant, 'apiKeys');
  const common = say(variant, 'common');
  await go(page, variant, '/dashboard/api-keys');
  await heading(page, t.title);
  await layoutHolds(page, variant, 'API keys');
  await page.getByRole('button', { name: t.create.button, exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#api-key-name').fill(`QA register ${variant.name}`);
  await dialog.getByRole('button', { name: t.create.submit, exact: true }).click();
  const field = dialog.locator('#api-key-secret');
  await field.waitFor();
  const key = await field.inputValue();
  assert.match(key, /^[A-Za-z0-9_-]{24,}$/, 'API key');
  assert.equal(await field.getAttribute('type'), 'password', 'the key starts masked');
  await dialog.getByRole('button', { name: t.create.done, exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: common.actions.close, exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.ok(!(await page.content()).includes(key), 'the key is shown once');
  return key;
}

/** The account's language (synced from the app, `engagement.syncLocale`) decides the file's language. */
async function accountLocale(page, locale) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const response = await page.request.get(`${ORIGIN}/api/trpc/engagement.preferences`, { headers: { Origin: ORIGIN } });
    if (response.ok() && (await response.json())?.result?.data?.json?.locale === locale) return;
    await page.waitForTimeout(250);
  }
  throw new Error(`the account language did not become ${locale}`);
}

/**
 * Opens the export dialog: the header's Export register, or the same item under "More actions" when the header folds
 * its actions on a narrow screen. By keyboard: focus and Enter on each control.
 */
async function openExport(page, t, keyboard) {
  const direct = page.locator('main [data-header-action="export"] [data-guide="portfolio.export"]').filter({ visible: true });
  const more = page.getByRole('main').getByRole('button', { name: t.actions.more, exact: true });
  await direct.or(more).first().waitFor();
  const press = async control => {
    if (keyboard) { await control.focus(); await page.keyboard.press('Enter'); } else await control.click();
  };
  if (await direct.count()) return press(direct.first());
  await press(more);
  const item = page.getByRole('menuitem', { name: t.actions.export, exact: true });
  await item.waitFor();
  await press(item);
}

async function exportFile(page, variant, format) {
  const t = say(variant, 'portfolio');
  // Keyboard: the dialog opens and submits from focused buttons.
  // The previous export's dialog is gone first (its own export button carries the same name while it closes).
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await openExport(page, t, true);
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('heading', { name: t.register.title, exact: true }).waitFor();
  await dialog.getByText(tr(variant, t, 'register.filterClient', { value: CLIENT }), { exact: true }).waitFor();
  if (format === 'pdf') await dialog.locator('input[name="register-format"][value="pdf"]').check();
  await dialog.locator('#register-prepared-for').fill('Harbor Group board');
  const submit = dialog.getByRole('button', { name: t.register.export[format], exact: true });
  await submit.focus();
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
  assert.match(download.suggestedFilename(), new RegExp(`^sdkdue-register-\\d{4}-\\d{2}-\\d{2}\\.${format}$`), `${format} file name`);
  const bytes = await readDownload(download);
  await dialog.waitFor({ state: 'hidden' });
  return bytes;
}

export async function journey({ browser, errors, dir, variant }) {
  const t = say(variant, 'portfolio');
  const session = await openAs(browser, variant, { email: `j5-${variant.name}@example.test`, errors });
  try {
    const { page } = session;
    const key = await createKey(page, variant);
    await shot(page, dir, J, variant, '1-api-key');

    const register = await api(key, `/register?client=${encodeURIComponent(CLIENT)}`);
    const others = (await api(key, `/listings?client=${encodeURIComponent(OTHER)}`)).items.map(item => item.packageName);
    assert.ok(register.rows.length > 0, 'the demo portfolio has exceptions for the client');
    assert.ok(register.rows.every(row => row.client === CLIENT), 'the API register holds only the client');
    assert.ok(others.length > 0, 'the other client has listings');
    const apiRows = register.rows.map(row => rowKey(row.packageName, row.targetSdk ?? DASH, row.requiredSdk ?? DASH));

    // Filter the portfolio by client.
    await go(page, variant, '/dashboard');
    await heading(page, t.title);
    await page.getByRole('button', { name: t.actions.filters, exact: true }).click();
    await page.locator('#filter-client').click();
    await page.getByRole('option', { name: CLIENT, exact: true }).click();
    await page.waitForURL(url => url.searchParams.get('client') === CLIENT);
    await page.locator('#portfolio-filters').getByRole('button', { name: t.actions.done, exact: true }).click();
    await page.locator('#portfolio-filters').waitFor({ state: 'hidden' });
    await layoutHolds(page, variant, 'portfolio filtered by client');
    await shot(page, dir, J, variant, '2-filtered');
    await accountLocale(page, variant.locale);

    // CSV.
    const csvBytes = await exportFile(page, variant, 'csv');
    await shows(page, tr(variant, t, 'register.done', { rows: register.rows.length }));
    assert.deepEqual([...csvBytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'CSV starts with a UTF-8 BOM');
    const records = parseCsv(csvBytes.subarray(3).toString('utf8'));
    const tables = records.filter(record => record.length === COLUMNS);
    assert.ok(tables.length >= 1, 'CSV column header');
    const csvRows = tables.slice(1);
    assert.equal(csvRows.length, register.rows.length, 'CSV rows = API rows');
    assert.deepEqual(multiset(csvRows.map(cells => rowKey(cells[1], cells[4], cells[5]))), multiset(apiRows), 'CSV rows hold the API rows');
    for (const packageName of others) assert.ok(!csvRows.some(cells => cells[1] === packageName), `CSV leaves out ${packageName} (${OTHER})`);

    // PDF.
    const pdfBytes = await exportFile(page, variant, 'pdf');
    await shows(page, tr(variant, t, 'register.done', { rows: register.rows.length }));
    assert.ok(pdfBytes.length > 5_000, 'PDF size');
    const pdf = readPdf(pdfBytes);
    assert.ok(pdf.pageCount >= 1 && pdf.pageCount === pdf.pages, `PDF page tree (${pdf.pageCount} / ${pdf.pages})`);
    assert.ok(pdf.embedded > 0, 'fonts are embedded');
    assert.ok(pdf.baseFonts.length > 0 && pdf.baseFonts.every(name => /^[A-Z]{6}\+/.test(name)), `embedded subsets (${pdf.baseFonts.join(', ')})`);
    let total = 0;
    for (const packageName of new Set(register.rows.map(row => row.packageName))) {
      const expected = register.rows.filter(row => row.packageName === packageName).length;
      assert.equal(occurrences(pdf.text, packageName), expected, `PDF holds ${packageName} ${expected} time(s)`);
      total += expected;
    }
    assert.equal(total, register.rows.length, 'PDF rows = API rows');
    for (const packageName of others) assert.equal(occurrences(pdf.text, packageName), 0, `PDF leaves out ${packageName} (${OTHER})`);
    // The first line of each package cell (a long name may wrap inside its column).
    // A long package name breaks after `.` into pieces drawn one by one: a cell is found by its first or last piece.
    const packageRuns = pdf.runs.filter(run => run.text.length >= 4 && register.rows.some(row => row.packageName.startsWith(run.text) || row.packageName.endsWith(run.text)));
    assert.ok(packageRuns.length >= register.rows.length, `package cells located (${packageRuns.length} of ${register.rows.length}; runs: ${pdf.runs.filter(run => /\./.test(run.text)).slice(0, 30).map(run => JSON.stringify(run.text)).join(' ')})`);
    // A piece of a package name can also stand in another column (an evidence link naming the app), so each row needs
    // one piece of its own name on the expected half, not every match.
    const pieces = row => packageRuns.filter(run => row.packageName.startsWith(run.text) || row.packageName.endsWith(run.text));
    const cellsOn = side => register.rows.every(row => pieces(row).some(side));
    const placed = () => register.rows.map(row => `${row.packageName}: ${pieces(row).map(run => `${JSON.stringify(run.text)}@${Math.round(run.x)}`).join(' ')}`).join('; ');
    if (variant.locale === 'ar') {
      assert.ok(pdf.baseFonts.some(name => /Arabic/i.test(name)), `an Arabic font is embedded (${pdf.baseFonts.join(', ')})`);
      assert.match(pdf.text, /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/, 'the PDF text is Arabic');
      assert.ok(cellsOn(run => run.x > PAGE_WIDTH / 2), `right to left: every package cell is on the right half (${placed()})`);
    } else {
      assert.ok(!/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(pdf.text), 'the English PDF holds no Arabic text');
      assert.ok(cellsOn(run => run.x < PAGE_WIDTH / 2), `left to right: every package cell is on the left half (${placed()})`);
    }
    await shot(page, dir, J, variant, '3-exported');
  } finally { await session.close(); }
}

/** English dark at 390 px and Arabic light at desktop width: the filtered portfolio and the export dialog. */
export async function cross({ browser, errors, dir }) {
  for (const variant of CROSS) {
    const t = say(variant, 'portfolio');
    const session = await openAs(browser, variant, { email: 'j5-en@example.test', errors });
    try {
      const { page } = session;
      await go(page, variant, `/dashboard?client=${encodeURIComponent(CLIENT)}`);
      await heading(page, t.title);
      await page.locator('main a[href^="/dashboard/listings/"]').first().waitFor();
      await layoutHolds(page, variant, 'portfolio');
      await shot(page, dir, J, variant, 'portfolio');
      await openExport(page, t, false);
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('heading', { name: t.register.title, exact: true }).waitFor();
      await dialog.getByText(tr(variant, t, 'register.filterClient', { value: CLIENT }), { exact: true }).waitFor();
      await layoutHolds(page, variant, 'export dialog');
      await shot(page, dir, J, variant, 'export-dialog');
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
    } finally { await session.close(); }
  }
}
