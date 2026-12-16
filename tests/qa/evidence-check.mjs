import { readdirSync, readFileSync, lstatSync } from 'node:fs';
import { resolve, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { redact, sensitiveFindings } from './redaction.mjs';

// Evidence intentionally uses small JSON summaries, never Playwright's network/DOM trace.
export function checkEvidence(directory, secrets) {
  const root = resolve(directory), findings = [];
  let textFiles = 0, images = 0;
  const report = (file, rule, line = 1) => findings.push({ file: redact(relative(root, file), secrets), line, rule });
  function visit(file) {
    const stat = lstatSync(file);
    if (stat.isSymbolicLink()) { report(file, 'symlink-not-inspected'); return; }
    if (stat.isDirectory()) { for (const name of readdirSync(file).sort()) visit(resolve(file, name)); return; }
    const bytes = readFileSync(file), extension = extname(file).toLowerCase();
    if (['.zip', '.har', '.trace', '.network', '.webm', '.mp4', '.gz'].includes(extension) || bytes.subarray(0, 2).toString() === 'PK') {
      report(file, 'unsafe-raw-capture'); return;
    }
    if (extension === '.png' && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) { images++; return; }
    if (extension === '.jpg' && bytes.subarray(0, 3).equals(Buffer.from([255,216,255]))) { images++; return; }
    if (bytes.includes(0)) { report(file, 'uninspectable-binary'); return; }
    const content = bytes.toString('utf8'); textFiles++;
    for (const finding of sensitiveFindings(content, secrets)) report(file, finding.rule, finding.line);
    if (/"type"\s*:\s*"(?:context-options|resource-snapshot|frame-snapshot|before|after)"/.test(content) ||
        (/"cookies"\s*:\s*\[/.test(content) && /"origins"\s*:\s*\[/.test(content)) ||
        /"log"\s*:\s*\{[\s\S]*"entries"\s*:/.test(content)) report(file, 'unsafe-raw-capture');
  }
  visit(root);
  if (!textFiles) findings.push({ file: '.', line: 1, rule: 'no-text-evidence' });
  return { textFiles, images, findings };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const result = checkEvidence(process.argv[2] ?? 'artifacts/qa/ui-consistency');
    for (const finding of result.findings) console.error(`${finding.file}:${finding.line}: ${finding.rule}`);
    console.log(`QA evidence: ${result.textFiles} textual artifacts inspected; ${result.images} images require capture-point/manual review; ${result.findings.length} violations.`);
    process.exitCode = result.findings.length ? 1 : 0;
  } catch {
    console.error('QA evidence could not be fully read. Verify the evidence directory and permissions.');
    process.exitCode = 1;
  }
}
