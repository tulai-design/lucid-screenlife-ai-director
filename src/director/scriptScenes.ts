export function sceneMarkers(script: string, steps: ReadonlyArray<{ line: number }>) {
  const lines = script.split('\n');
  const markers: { label: string; line: number; sceneId: string }[] = [];
  lines.forEach((text, index) => {
    const comment = /^\s*\/\/\s*(.*?)\s*$/.exec(text)?.[1];
    if (!comment) return;
    const title = /^={3,}\s*(.+?)\s*={3,}$/.exec(comment)?.[1] ?? /^\d+\.\s*(.+)$/.exec(comment)?.[1];
    const label = title ?? comment;
    const explicit = /^Scene\s+(\d+)\b/i.exec(label);
    if (!explicit && (!title || /^Beat\s+\d+/i.test(title))) return;
    const sceneId = explicit ? `Scene ${explicit[1]}` : `Scene ${String(markers.length + 1).padStart(2, '0')}`;
    if (explicit && markers.at(-1)?.sceneId === sceneId && /\bBeat\s+\d+/i.test(label)) return;
    markers.push({ sceneId, label: label.replace(/\s*[/：:-]?\s*\bBeat\s+\d+.*$/i, '').trim(), line: index + 1 });
  });
  if (!markers.length || steps[0]?.line < markers[0].line) {
    markers.unshift({ label: '场景初始化', line: 1, sceneId: markers.length ? '初始化' : 'Scene 01' });
  }
  let cursor = 0;
  return markers.flatMap((marker, index) => {
    const until = markers[index + 1]?.line ?? lines.length + 1;
    while (cursor < steps.length && steps[cursor].line < marker.line) cursor++;
    const start = cursor;
    while (cursor < steps.length && steps[cursor].line < until) cursor++;
    return cursor > start ? [{ ...marker, count: cursor - start, throughLine: steps[cursor - 1].line }] : [];
  });
}

export function resolveSceneTitle(title: string, markers: ReturnType<typeof sceneMarkers>) {
  const key = (value: string) => value.normalize('NFKC').trim().toLowerCase();
  const query = key(title);
  const exact = markers.filter(marker => key(marker.label) === query);
  const matches = exact.length ? exact : markers.filter(marker => {
    const label = key(marker.label);
    return label.startsWith(query) && /^[\s\p{P}\p{S}]/u.test(label.slice(query.length));
  });
  return { match: matches.length === 1 ? matches[0] : undefined, choices: matches.length > 1 ? matches : markers };
}
