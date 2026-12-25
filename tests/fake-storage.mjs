import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { onTestFinished } from 'vitest';

/** A stand-in for the photo storage, kept in memory. */
export async function fakeStorage() {
  const files = new Map();
  const seen = [];
  const store = { files, seen, breakAfter: Infinity, damage: false, weak: false, onGet: null };
  const server = createServer((request, response) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      const key = request.url.replace(/^\/photos-test\//, '');
      const signed = /^AWS4-HMAC-SHA256 Credential=KEY\//.test(request.headers.authorization ?? '');
      const answer = (status, headers = {}, body) => {
        response.writeHead(status, headers);
        response.end(request.method === 'HEAD' ? undefined : body);
      };
      if (!signed) return answer(403);
      seen.push(`${request.method} ${key}`);
      if (request.method === 'PUT') {
        const puts = seen.filter((s) => s.startsWith('PUT')).length;
        if (puts > store.breakAfter) return answer(400);
        const body = Buffer.concat(chunks);
        const print = createHash('sha256').update(body).digest('hex');
        if (request.headers['x-amz-content-sha256'] !== print) return answer(400);
        files.set(key, store.damage ? body.subarray(1) : body);
        return answer(200);
      }
      const body = files.get(key);
      if (!body) return answer(404);
      if (request.method === 'GET') store.onGet?.(key);
      const etag = `${store.weak ? 'W/' : ''}"${createHash('md5').update(body).digest('hex')}"`;
      return answer(200, { etag, 'content-length': body.length }, body);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(() => new Promise((resolve) => server.close(resolve)));
  store.settings = {
    endpoint: `http://127.0.0.1:${server.address().port}`,
    account: 'test',
    bucket: 'photos-test',
    keyId: 'KEY',
    secret: 'SECRET',
  };
  return store;
}
