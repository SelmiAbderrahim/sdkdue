import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const safe = value => /^(?:\[redacted(?:-token)?\]|\*+|•+|…|\.\.\.|<[^>]+>|\$\{[^}]+\}|YOUR_(?:API_KEY|TOKEN|PASSWORD)|null|undefined|token|credentials?)$/i.test(value.trim()) || /^\$\{?POSTGRES_USER\}?:\$\{?POSTGRES_PASSWORD\}?$/.test(value);
const rules = [
  ['credential-field', /(?:["']?\b(?:password|smtpPassword|apiKey|api_key|botToken|access_token|refresh_token|client_secret|secret|token|authorization|cookie|set-cookie)["']?\s*[:=]\s*)(["'])((?:\\.|(?!\1)[^\\\r\n])+)\1/gi, 2],
  ['credential-header', /["']name["']\s*:\s*["'](?:authorization|cookie|set-cookie)["']\s*,\s*["']value["']\s*:\s*["']([^"'\r\n]+)["']/gi, 1],
  ['credential-header', /["']value["']\s*:\s*["']([^"'\r\n]+)["']\s*,\s*["']name["']\s*:\s*["'](?:authorization|cookie|set-cookie)["']/gi, 1],
  ['authorization', /\b(?:Bearer|Basic)\s+([A-Za-z0-9_+/.=-]+)/gi, 1],
  ['credential-assignment', /(?:^|\s)(?:QA_PASSWORD|SMTP_PASSWORD|API_KEY|BOT_TOKEN|ENCRYPTION_KEY)\s*=\s*([^\s"']+)/gim, 1],
  ['cookie', /\b(?:cookie|set-cookie)\s*[:=]\s*([^\s"'\r\n][^\r\n]*)/gi, 1],
  ['api-key', /\bsdk_[A-Za-z0-9_-]{6,}\b/g, 0],
  ['provider-key', /\b(?:re_[A-Za-z0-9_]{20,}|sk_(?:live|test)_[A-Za-z0-9]{16,}|SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}|AKIA[A-Z0-9]{16})\b/g, 0],
  ['session-token', /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, 0],
  ['telegram-token', /\b\d{6,}:([A-Za-z0-9_-]{30,})\b/g, 1],
  ['webhook-secret', /https:\/\/(?:hooks\.slack\.com\/services|(?:discord(?:app)?\.com)\/api\/webhooks)\/([^\s"'<>]+)/gi, 1],
  ['database-credentials', /postgres(?:ql)?:\/\/([^@\s]+)@/gi, 1],
  ['private-key', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g, 0],
];
function matches(text, secrets = [process.env.QA_PASSWORD]) {
  const found = [];
  for (const [rule, expression, group] of rules) for (const match of text.matchAll(new RegExp(expression.source, expression.flags+'d'))) {
    const value = match[group];
    if (safe(value)) continue;
    const start = match.indices[group][0];
    found.push({ rule, start, end:start+value.length });
  }
  for (const secret of secrets.filter(Boolean)) {
    let start = text.indexOf(secret);
    while (start !== -1) { found.push({ rule:'configured-secret', start, end:start+secret.length }); start=text.indexOf(secret,start+secret.length); }
  }
  return found;
}
export function sensitiveFindings(value, secrets) {
  const text=String(value);
  return matches(text,secrets).map(({rule,start})=>({rule,line:text.slice(0,start).split('\n').length}));
}
export function redact(value, secrets = [process.env.QA_PASSWORD]) {
  let text=String(value);
  // Replace values only, so structured diagnostic JSON remains parseable.
  const spans=[];
  for(const match of matches(text,secrets).sort((a,b)=>a.start-b.start)) {
    const previous=spans.at(-1);
    if(previous && match.start<=previous.end) previous.end=Math.max(previous.end,match.end);
    else spans.push({...match});
  }
  for (const {start,end} of spans.reverse()) text=text.slice(0,start)+'[redacted]'+text.slice(end);
  for(const secret of secrets.filter(Boolean)) text=text.replaceAll(secret,'[redacted]');
  return text
    .replace(/(?:sdk_|Bearer\s+)[A-Za-z0-9_-]+/g,'[redacted]')
    .replace(/\b[A-Za-z0-9_-]{43,}\b/g,'[redacted-token]')
    .replace(/((?:cookie|authorization)[=:])[^\n]+/gi,'$1[redacted]')
    .replace(/(postgres(?:ql)?:\/\/)[^@\s]+@/gi,'$1[redacted]@')
    .replace(/(\bvalue=)["'][^"']*["']/g,'$1"[redacted]"');
}
if(process.argv[1] && fileURLToPath(import.meta.url)===resolve(process.argv[1])) {
  let input='';for await (const chunk of process.stdin) input+=chunk;
  process.stdout.write(redact(input));
}
