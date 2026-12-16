// QA notification sinks: a local HTTP endpoint that stands in for every outbound destination on the disposable stacks.
// Nothing leaves the host: the stack's network is internal and this server only records what it receives.
//
//   POST /deliver/<destination>   record one message (JSON body) for that destination, answer 204
//   POST /hold/<destination>      accept the request and never answer (a send in flight when its process dies)
//   GET  /log                     everything recorded, in arrival order, plus the held requests
//   GET  /health                  204
import http from 'node:http';

const port = Number(process.env.SINK_PORT ?? 4700);
const received = [];
const held = [];

const server = http.createServer((req, res) => {
	const url = new URL(req.url ?? '/', 'http://sink');
	if (req.method === 'GET' && url.pathname === '/health') return void res.writeHead(204).end();
	if (req.method === 'GET' && url.pathname === '/log') return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ received, held }));
	const match = /^\/(deliver|hold)\/([\w.:@-]{1,120})$/.exec(url.pathname);
	if (req.method !== 'POST' || !match) return void res.writeHead(404).end();
	const chunks = [];
	let size = 0;
	req.on('data', (chunk) => {
		size += chunk.length;
		if (size > 1_000_000) req.destroy();
		else chunks.push(chunk);
	});
	req.on('end', () => {
		const entry = { destination: match[2], headers: { event: req.headers['x-sdkdue-event'] ?? null, signature: req.headers['x-sdkdue-signature'] ?? null }, body: JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'), at: new Date().toISOString() };
		if (match[1] === 'hold') {
			held.push({ destination: entry.destination, at: entry.at });
			req.socket.on('close', () => { held.at(-1).closed = true; });
			return; // never answered
		}
		received.push(entry);
		res.writeHead(204).end();
	});
});

server.listen(port, '0.0.0.0', () => console.log(`[sinks] listening on ${port}`));
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => server.close(() => process.exit(0)));
