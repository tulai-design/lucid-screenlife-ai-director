import type { ProjectAsset, ProjectMessage } from './projectStore';

// A reply may describe the tracks in order. Library insertion order is unrelated to that sequence.
export function chatMediaFiles(message: ProjectMessage, assets: ProjectAsset[]) {
  const refs = new Set(message.attachments?.map(item => typeof item === 'string' ? item : item.ref));
  if (!refs.size) return [];
  const files = new Map(assets.filter(asset => refs.has(`asset:${asset.id}`) && /^(audio|video)\//.test(asset.type))
    .map(asset => [`asset:${asset.id}`, asset]));
  return [...refs].flatMap(ref => files.get(ref) ?? []);
}

/** A saved reference to a result already shown in this reply is not another take. */
export function mediaPreviewMessage(message: ProjectMessage, assets: ProjectAsset[]): ProjectMessage {
  const { attachments, tools } = message;
  if (message.role !== 'assistant' || !attachments || attachments.length < 2 || !tools?.some(tool => tool.name === 'save_asset')) return message;
  const attached = new Set(attachments.map(item => typeof item === 'string' ? item : item.ref));
  const generated = new Set(tools.flatMap(tool => tool.image?.assetRef ?? tool.media?.assetRefs ?? []));
  if (!generated.size) return message;
  const aliases = new Set<string>();
  for (const tool of tools) {
    if (tool.name !== 'save_asset' || tool.state !== 'done' || !tool.trace?.input || !tool.trace.output) continue;
    // Use an explicit source → receipt pair for display only. Files and deliveries stay intact.
    try {
      const source = JSON.parse(tool.trace.input)?.source;
      const ref = JSON.parse(tool.trace.output)?.ref;
      if (ref !== source && !generated.has(ref) && attached.has(ref) && generated.has(source) && attached.has(source) &&
          assets.some(asset => `asset:${asset.id}` === source)) aliases.add(ref);
    } catch { /* An incomplete trace cannot prove identity. Keep both previews. */ }
  }
  if (!aliases.size) return message;
  return { ...message, attachments: attachments.filter(item => !aliases.has(typeof item === 'string' ? item : item.ref)) };
}
