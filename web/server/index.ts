import { openDemo } from './db';

try {
  const db = await openDemo();
  const dist = new URL('../dist/', import.meta.url);
  const index = Bun.file(new URL('index.html', dist));
  if (!(await index.exists())) throw new Error('Build the demo before starting the server');

  Bun.serve({
    hostname: process.env.DEMO_HOST ?? '127.0.0.1',
    port: Number(process.env.PORT ?? 8080),
    async fetch(request) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
      }
      const url = new URL(request.url);
      let response: Response;
      switch (url.pathname) {
        case '/': response = new Response(index); break;
        case '/api/health': response = Response.json(await db.health()); break;
        case '/api/network': response = Response.json(await db.network()); break;
        case '/api/activity': response = Response.json(await db.activity(url.searchParams)); break;
        case '/api/usage': response = Response.json(await db.usage(url.searchParams.get('device') ?? '')); break;
        default: {
          const path = url.pathname.slice(1);
          if (/^(assets\/[\w.-]+|third-party-notices\.txt)$/.test(path)) {
            const file = Bun.file(new URL(path, dist));
            if (await file.exists()) {
              response = new Response(file);
              break;
            }
          }
          return new Response('Not found', { status: 404 });
        }
      }
      return request.method === 'HEAD' ? new Response(null, { headers: response.headers }) : response;
    },
    error() {
      return Response.json({ error: 'The demo could not read its data.' }, { status: 500 });
    },
  });
  console.log('OpenPrism demo is ready');
} catch {
  console.error('Could not start the OpenPrism demo. Check the build and demo database.');
  process.exit(1);
}
