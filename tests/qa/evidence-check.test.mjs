import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkEvidence } from './evidence-check.mjs';
import { redact, sensitiveFindings } from './redaction.mjs';

function fixture(run) {
  const root=mkdtempSync(join(tmpdir(),'sdkdue-evidence-'));
  try { run(root); } finally { rmSync(root,{recursive:true,force:true}); }
}
test('inspects nested logs and sanitized summaries while allowing public IDs and build hashes',()=>fixture(root=>{
  mkdirSync(join(root,'logs'));
  writeFileSync(join(root,'logs','build.log'),'sha256:'+ 'a'.repeat(64)+'\npostgres://$POSTGRES_USER:$POSTGRES_PASSWORD@postgres/db\npostgres://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres/db');
  writeFileSync(join(root,'trace.json'),JSON.stringify({path:'/status/public-owner/default',visits:[{status:'passed',durationMs:42}],apiKey:'[redacted]'}));
  writeFileSync(join(root,'screen.png'),Buffer.from([137,80,78,71,13,10,26,10]));
  writeFileSync(join(root,'screen.jpg'),Buffer.from([255,216,255,224,0,16]));
  const result=checkEvidence(root,[]);
  assert.deepEqual(result.findings,[]); assert.equal(result.textFiles,2); assert.equal(result.images,2);
}));
test('rejects credentials in real artifact files without exposing their values in diagnostics',()=>fixture(root=>{
  const privateValue='never-print-this-password';
  writeFileSync(join(root,'failure.log'),`Failure\n${JSON.stringify({smtpPassword:privateValue})}\nBearer short-secret\npostgres://user:db-private@db/name`);
  const result=checkEvidence(root,[]);
  assert.ok(result.findings.some(item=>item.rule==='credential-field'&&item.line===2));
  assert.ok(result.findings.some(item=>item.rule==='authorization'));
  assert.ok(result.findings.some(item=>item.rule==='database-credentials'));
  const cli=spawnSync(process.execPath,[new URL('./evidence-check.mjs',import.meta.url).pathname,root],{encoding:'utf8'});
  assert.equal(cli.status,1); assert.ok(!cli.stdout.includes(privateValue)); assert.ok(!cli.stderr.includes(privateValue));
}));
test('requires evidence and rejects renamed archives, raw events, HAR, storage state and symlinks',()=>fixture(root=>{
  assert.equal(checkEvidence(root,[]).findings[0].rule,'no-text-evidence');
  for(const [name,body] of [
    ['trace.zip','archive'],['disguised.json',Buffer.from('PK\x03\x04payload')],
    ['renamed.jpg',Buffer.from('PK\x03\x04payload')],['raw.json','{"type":"context-options","browserName":"chromium"}'],
    ['storage.json','{"cookies":[],"origins":[]}'],['har.json','{"log":{"entries":[]}}'],
  ]) writeFileSync(join(root,name),body);
  symlinkSync(join(root,'raw.json'),join(root,'linked.json'));
  const result=checkEvidence(root,[]);
  assert.equal(result.findings.filter(item=>item.rule==='unsafe-raw-capture').length,6);
  assert.ok(result.findings.some(item=>item.rule==='symlink-not-inspected'));
}));
test('detects configured secrets, provider keys, named headers and private key material',()=>{
  const samples=[
    ['configured-secret','fixture-password',['fixture-password']],
    ['api-key','sdk_0123456789abcdef',[]],
    ['provider-key','re_'+'r'.repeat(24),[]],
    ['provider-key','SG.'+'s'.repeat(22)+'.'+'t'.repeat(43),[]],
    ['telegram-token','123456789:'+'t'.repeat(35),[]],
    ['credential-header','{"name":"Cookie","value":"private-cookie"}',[]],
    ['credential-header','{"value":"private-cookie","name":"Cookie"}',[]],
    ['webhook-secret','https://hooks.slack.com/services/T123/B123/private-path',[]],
    ['credential-assignment','SMTP_PASSWORD=private-pass',[]],
    ['private-key','-----BEGIN PRIVATE KEY-----\nprivate\n-----END PRIVATE KEY-----',[]],
  ];
  for(const [rule,input,secrets] of samples) {
    assert.ok(sensitiveFindings(input,secrets).some(item=>item.rule===rule),rule);
    assert.deepEqual(sensitiveFindings(redact(input,secrets),secrets),[],rule+' sanitized');
  }
});
