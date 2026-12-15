import assert from 'node:assert/strict';
import test from 'node:test';
import { chatMediaFiles, mediaPreviewMessage } from '../src/studio/chatMediaAttachments.ts';

const assets = ['original', 'copy', 'second'].map(id => ({ id, name: '同名素材' }));
const attachments = assets.map(asset => ({ ref: `asset:${asset.id}`, name: asset.name }));
const saved = { name: 'save_asset', state: 'done', trace: {
  input: JSON.stringify({ source: 'asset:original' }), output: JSON.stringify({ ref: 'asset:copy' }),
} };
const generated = { name: 'generate_image', state: 'done', image: { assetRef: 'asset:original' } };
const message = { role: 'assistant', attachments, tools: [generated, saved] };

test('a generated result and its explicit re-registration share one preview, preserving other takes and original data', () => {
  const expected = [attachments[0], attachments[2]];
  assert.deepEqual(mediaPreviewMessage(message, assets).attachments, expected);
  const music = { name: 'generate_media', state: 'done', media: { assetRefs: ['asset:original', 'asset:second'] } };
  assert.deepEqual(mediaPreviewMessage({ ...message, tools: [music, saved] }, assets).attachments, expected);
  assert.equal(message.attachments.length, 3);
});

test('same names, missing sources, failed writes and truncated diagnostics do not hide real files', () => {
  assert.equal(mediaPreviewMessage(message, assets.slice(1)), message);
  for (const tools of [[saved], [generated, { ...saved, state: 'error' }], [generated, { ...saved, trace: { ...saved.trace, output: '{' } }]]) {
    const reply = { ...message, tools };
    assert.equal(mediaPreviewMessage(reply, assets), reply);
  }
});

test('audio previews follow the reply order even when the asset library sorts newest first', () => {
  const files = ['bell', 'piano'].map(id => ({ id, type: 'audio/mpeg' }));
  const message = { attachments: [{ ref: 'asset:piano' }, 'asset:bell', 'asset:missing', 'asset:piano'] };
  assert.deepEqual(chatMediaFiles(message, files).map(file => file.id), ['piano', 'bell']);
});
