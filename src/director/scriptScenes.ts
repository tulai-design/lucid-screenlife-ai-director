export function sceneMarkers(script: string, steps: ReadonlyArray<{ line: number }>) {
  const lines = script.split('\n');
  const markers = lines.flatMap((text, index) => {
    const match = /^\s*\/\/\s*(?:={3,}\s*(.+?)\s*={3,}|\d+\.\s*(.+?))\s*$/.exec(text);
    return match ? [{ label: match[1] || match[2], line: index + 1 }] : [];
  });
  if (!markers.length || steps[0]?.line < markers[0].line) markers.unshift({ label: '场景初始化', line: 1 });
  let cursor = 0;
  return markers.flatMap((marker, index) => {
    const until = markers[index + 1]?.line ?? lines.length + 1;
    while (cursor < steps.length && steps[cursor].line < marker.line) cursor++;
    const start = cursor;
    while (cursor < steps.length && steps[cursor].line < until) cursor++;
    return cursor > start ? [{ ...marker, count: cursor - start, throughLine: steps[cursor - 1].line }] : [];
  });
}
