import { readFile, writeFile } from 'node:fs/promises';

const source = 'https://models.dev/api.json';
const [snapshotPath] = process.argv.slice(2);
const snapshot = snapshotPath
  ? JSON.parse(await readFile(snapshotPath, 'utf8'))
  : await fetch(source, { signal: AbortSignal.timeout(30_000) }).then(response => {
    if (!response.ok) throw new Error(`models.dev returned HTTP ${response.status}`);
    return response.json();
  });

const isRate = value => Number.isFinite(value) && value >= 0;
function rates(cost) {
  if (!isRate(cost?.input) || !isRate(cost?.output)) return;
  return {
    input: cost.input,
    output: cost.output,
    cacheRead: isRate(cost.cache_read) ? cost.cache_read : undefined,
    cacheWrite: isRate(cost.cache_write) ? cost.cache_write : undefined,
  };
}

const models = [];
for (const [provider, data] of Object.entries(snapshot)) {
  for (const [model, entry] of Object.entries(data.models ?? {})) {
    const base = rates(entry.cost);
    if (!base) continue;
    const tiers = new Map();
    const over200k = rates(entry.cost.context_over_200k);
    if (over200k) tiers.set(200_000, { above: 200_000, ...over200k });
    for (const bracket of entry.cost.tiers ?? []) {
      const price = rates(bracket);
      const above = bracket.tier?.size;
      if (bracket.tier?.type === 'context' && isRate(above) && price) tiers.set(above, { above, ...price });
    }
    models.push({ provider, model, ...base, ...(tiers.size && { tiers: [...tiers.values()].sort((a, b) => b.above - a.above) }) });
  }
}
if (!models.length) throw new Error('models.dev returned no usable prices');
models.sort((a, b) => a.provider.localeCompare(b.provider, 'en') || a.model.localeCompare(b.model, 'en'));

const fetchedAt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format();
const metadata = JSON.stringify({ source, fetchedAt, unit: 'USD per million tokens' }, null, 2);
const contents = `${metadata.slice(0, -2)},\n  "models": [\n${models.map(row => `    ${JSON.stringify(row)}`).join(',\n')}\n  ]\n}\n`;
await writeFile(new URL('../../server/modelPricingCatalog.json', import.meta.url), contents);
console.log(`Wrote ${models.length} price entries (${fetchedAt})`);
