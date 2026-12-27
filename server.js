// Starts Curatum. A thin wrapper round the built app.
//
// The app checks that form submissions come from its own address, as a security
// measure. Out of the box it assumes it's being reached over https, which isn't
// the case on the NAS (http://nas-name:3001), so every button would be refused.
// Here we say "http" unless a proxy in front (like Tailscale Serve) says "https".

import http from 'node:http';

process.env.PROTOCOL_HEADER ||= 'x-forwarded-proto';
process.env.HOST_HEADER ||= 'x-forwarded-host';
const { handler } = await import('./build/handler.js');

const header = process.env.PROTOCOL_HEADER.toLowerCase();
const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || '0.0.0.0';

http
	.createServer((req, res) => {
		if (!req.headers[header]) req.headers[header] = 'http';
		handler(req, res, () => {
			res.statusCode = 404;
			res.end('Not found');
		});
	})
	.listen(port, host, () => console.log(`Curatum is running on http://${host}:${port}`));
