/** Runs `work` on every item, a few at a time, keeping their order. */
export async function eachOf(items, limit, work) {
  const out = new Array(items.length);
  let next = 0;
  let failed = false;
  const run = async () => {
    while (next < items.length && !failed) {
      const i = next++;
      try {
        out[i] = await work(items[i]);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  const runs = await Promise.allSettled(Array.from({ length: Math.min(limit, items.length) }, run));
  const broke = runs.find((r) => r.status === 'rejected');
  if (broke) throw broke.reason;
  return out;
}
