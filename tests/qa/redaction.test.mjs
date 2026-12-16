import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redact, sensitiveFindings } from './redaction.mjs';
test('diagnostics preserve useful failures without tokens, cookies or input values',()=>{
  const token='x'.repeat(43), password='local-disposable-password';
  const output=redact(`Assertion failed\n<input value="${password}">\n${token}\nBearer abc123\nsdk_secret\ncookie=session=abc\npostgres://qa:password@postgres/db\nExpected 375, received 390`,[password]);
  for(const secret of [token,password,'abc123','sdk_secret','session=abc','qa:password'])assert.ok(!output.includes(secret));
  assert.ok(output.includes('Assertion failed'));assert.ok(output.includes('Expected 375, received 390'));
});
test('structured provider credentials and header values are redacted without breaking JSON',()=>{
  const input = JSON.stringify({ password:'short-private-password', smtpPassword:'smtp-private', apiKey:'provider-private', headers:[{name:'Authorization',value:'Basic dXNlcjpwYXNz'},{name:'Cookie',value:'session-private'}] });
  const output = redact(input, []);
  for (const secret of ['short-private-password','smtp-private','provider-private','dXNlcjpwYXNz','session-private']) assert.ok(!output.includes(secret));
  assert.doesNotThrow(()=>JSON.parse(output));
});
test('escaped JSON credential values remain valid after redaction',()=>{
  const output=redact(JSON.stringify({password:'quote"slash\\private',apiKey:'apostrophe\'private'}),[]);
  assert.deepEqual(JSON.parse(output),{password:'[redacted]',apiKey:'[redacted]'});
  assert.deepEqual(JSON.parse(redact('{"password":"password"}',[])),{password:'[redacted]'});
});

test('prose such as "bearer token" is not a credential but real bearer values still are',()=>{
  assert.deepEqual(sensitiveFindings('posts to the Resend API with the bearer token'),[]);
  assert.equal(sensitiveFindings('Authorization: Bearer abc123def456ghi789').length>0,true);
});
