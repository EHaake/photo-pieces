// The photographer's own photo storage. It can look, add and fetch. There
// is no way here to change or delete a stored photo.
import { createHash } from 'node:crypto';
import { AwsClient } from 'aws4fetch';
import { hasLocation } from './gps.mjs';
import { fingerprint, storageKey } from './record.mjs';

export function openStorage({ endpoint, account, bucket, keyId, secret }) {
  const base = `${endpoint ?? `https://${account}.r2.cloudflarestorage.com`}/${bucket}`;
  const client = new AwsClient({
    accessKeyId: keyId,
    secretAccessKey: secret,
    service: 's3',
    region: 'auto',
    retries: 3,
  });

  const send = async (key, init) => {
    let answer;
    try {
      answer = await client.fetch(`${base}/${key}`, init);
    } catch (error) {
      throw new Error("The photo storage can't be reached. Is this computer online?", {
        cause: error,
      });
    }
    if (answer.status === 401 || answer.status === 403) {
      throw new Error('The photo storage refused the key. Run "pp setup" to enter it again.');
    }
    if (!answer.ok && answer.status !== 404) {
      throw new Error(`The photo storage answered with an error (${answer.status}). Try again.`);
    }
    return answer;
  };
  const isThere = async (key, body) => {
    const answer = await send(key, { method: 'HEAD' });
    const md5 = createHash('md5').update(body).digest('hex');
    return answer.ok && answer.headers.get('etag')?.replace(/^W\//, '').replaceAll('"', '') === md5;
  };
  const put = async (key, body) => {
    const answer = await send(key, {
      method: 'PUT',
      body,
      headers: { 'X-Amz-Content-Sha256': fingerprint(body) },
    });
    if (!answer.ok) throw new Error('There is no such photo storage. Run "pp setup" to check it.');
    if (!(await isThere(key, body))) throw new Error('A photo arrived damaged. Try again.');
  };

  return {
    /** Adds a photo unless it is there already. Never one with a location. */
    async add(path, body, print) {
      if (fingerprint(body) !== print) {
        throw new Error(`${path} changed while it was being published. Run it again.`);
      }
      if (await hasLocation(body)) throw new Error(`${path} carries a location. Not uploaded.`);
      const key = storageKey(path, print);
      if (await isThere(key, body)) return false;
      await put(key, body);
      return true;
    },
    async get(path, print) {
      const answer = await send(storageKey(path, print), { method: 'GET' });
      if (!answer.ok) throw new Error(`${path} isn't in the photo storage.`);
      const body = Buffer.from(await answer.arrayBuffer());
      if (fingerprint(body) !== print) throw new Error(`${path} arrived damaged. Try again.`);
      return body;
    },
    /** Shows that the key can write and read. */
    test: () => put('setup-check.txt', Buffer.from('The photo storage works.\n')),
  };
}
