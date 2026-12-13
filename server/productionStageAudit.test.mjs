import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, access } from 'node:fs/promises';
import { productionStageFor } from '../src/stages/production.ts';
const { parseDirectorScript } = productionStageFor('win7');
import { PRODUCTION_PROTOCOL } from '../src/director/productionContract.ts';

const audit = JSON.parse(await readFile(new URL('./fixtures/production-stage-audit.json', import.meta.url), 'utf8'));
test('stage gap audit distinguishes source support from unimplemented capabilities', async () => {
  assert.equal(audit.protocolVersion, PRODUCTION_PROTOCOL);
  assert.equal(audit.auditBasis, 'source-and-parser');
  assert.equal(new Set(audit.requirements.map(item => item.id)).size, audit.requirements.length);
  for (const item of audit.requirements) {
    assert.ok(['available', 'equivalent', 'missing', 'unsupported'].includes(item.status));
    await Promise.all(item.sources.map(path => access(new URL(`../${path}`, import.meta.url))));
    if (['missing', 'unsupported'].includes(item.status)) assert.equal(item.examples.length, 0, item.id);
    else {
      assert.ok(item.examples.length);
      const result = parseDirectorScript(item.examples.map(step => JSON.stringify(step)).join('\n'));
      assert.deepEqual(result.errors, [], item.id);
      assert.equal(result.steps.length, item.examples.length);
    }
  }
});

test('report pseudo operations remain rejected instead of silently becoming legal JSONL', () => {
  for (const op of ['window', 'qq_msg', 'qq_recall', 'camera', 'audio', 'backspace', 'qq_status', 'toast']) {
    assert.ok(parseDirectorScript(JSON.stringify({ op })).errors.length, op);
  }
});
