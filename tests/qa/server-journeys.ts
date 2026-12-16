// Server entry of the disposable journeys stack (`make qa-journeys`), mounted as apps/server/qa-server.ts: the provider
// doubles and the test clock (tests/qa/doubles.ts) load first, then the real server starts in the same process.
await import('./qa-doubles');
await import('./src/index');
