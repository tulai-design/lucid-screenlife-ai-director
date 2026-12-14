/** One view of an episode. Times are derived; the saved source remains the script. */
export interface TrimField {
  key: string;
  label: string;
  value: number;
  min: number;
  max?: number;
  resettable?: boolean;
}
export interface EditClip {
  line: number;
  track: string;
  color: 'blue' | 'teal' | 'amber' | 'slate' | 'violet';
  label: string;
  start: number;
  length: number;
  trim?: TrimField;
  tail?: TrimField;
}
export interface EditTimeline {
  duration: number;
  clips: EditClip[];
  /** Sequential stages rebuild the scene by running the script through a selected line. */
  positioning: 'time' | 'replay';
}
export type TimelineBuilder = (script: string) => Promise<EditTimeline>;
export type OpenTimeline = (resolved: string, signal: AbortSignal) => Promise<TimelineBuilder>;

export function trimValue(field: TrimField, value: number) {
  if (!Number.isFinite(value)) throw Error('请输入有效的时长');
  return Math.min(field.max ?? 86_400_000, Math.max(field.min, Math.round(value)));
}

/** A trim never inserts, deletes or moves instructions. Line numbers are scoped to this draft. */
export function trimScript(source: string, line: number, field: TrimField, value: number | undefined) {
  if (value === undefined && !field.resettable) throw Error('该片段需要明确时长');
  const array = source.trimStart().startsWith('[');
  const lines = source.split('\n');
  const rows = array ? JSON.parse(source) : undefined;
  const raw = lines[line - 1];
  const step = array ? rows[line - 1] : JSON.parse(raw);
  if (value === undefined) delete step[field.key];
  else step[field.key] = trimValue(field, value);
  if (array) return JSON.stringify(rows, null, 2);
  lines[line - 1] = raw.replace(raw.trim(), () => JSON.stringify(step));
  return lines.join('\n');
}
