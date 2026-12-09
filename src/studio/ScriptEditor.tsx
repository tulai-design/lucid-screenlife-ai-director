import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { Textarea } from '@/components/ui/textarea';

interface Props {
  script: string;
  selectedLine: number;
  activeLine: number;
  errors: ReadonlySet<number>;
  editorRef: RefObject<HTMLTextAreaElement | null>;
  disabled: boolean;
  onChange(script: string): void;
  onSelectLine(line: number): void;
}

const tokenPattern = /("(?:[^"\\]|\\.)*"\s*:)|("(?:[^"\\]|\\.)*")|\b(true|false|null)\b|(-?\b\d+(?:\.\d+)?\b)/g;

function highlight(line: string) {
  if (/^\s*(?:\/\/|#)/.test(line)) return <span className="syntax-comment">{line}</span>;
  const tokens = [];
  let cursor = 0;
  for (const match of line.matchAll(tokenPattern)) {
    const index = match.index ?? 0;
    tokens.push(line.slice(cursor, index));
    const kind = match[1] ? 'key' : match[2] ? 'string' : match[3] ? 'literal' : 'number';
    tokens.push(<span className={`syntax-${kind}`} key={index}>{match[0]}</span>);
    cursor = index + match[0].length;
  }
  tokens.push(line.slice(cursor));
  return tokens;
}

export default function ScriptEditor({ script, selectedLine, activeLine, errors, editorRef, disabled, onChange, onSelectLine }: Props) {
  const gutterRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLPreElement>(null);
  const lines = useMemo(() => script.split('\n'), [script]);
  const highlighted = useMemo(() => lines.map(highlight), [lines]);

  const syncScroll = () => {
    const editor = editorRef.current;
    if (!editor) return;
    if (gutterRef.current) gutterRef.current.scrollTop = editor.scrollTop;
    if (codeRef.current) {
      codeRef.current.scrollTop = editor.scrollTop;
      codeRef.current.scrollLeft = editor.scrollLeft;
    }
  };

  useLayoutEffect(syncScroll, [script]);

  return (
    <div className="studio-code">
      <div className="studio-gutter" aria-hidden="true" ref={gutterRef}>
        {lines.map((_, index) => (
          <div key={index} className={errors.has(index + 1) ? 'is-error' : index + 1 === selectedLine ? 'is-selected' : ''}>
            {index + 1}
          </div>
        ))}
      </div>
      <div className="studio-code-area">
        <pre className="studio-code-highlight" aria-hidden="true" ref={codeRef}>
          {highlighted.map((line, index) => (
            <span className={`studio-code-line${activeLine === index + 1 ? ' is-playing' : selectedLine === index + 1 ? ' is-selected' : ''}`} key={index}>
              {line}
            </span>
          ))}
        </pre>
        <Textarea
          ref={editorRef}
          aria-label="JSONL 剧本编辑器"
          aria-invalid={errors.size > 0 || undefined}
          disabled={disabled}
          value={script}
          wrap="off"
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          onChange={(event) => onChange(event.currentTarget.value)}
          onScroll={syncScroll}
          onSelect={(event) => onSelectLine(event.currentTarget.value.slice(0, event.currentTarget.selectionStart).split('\n').length)}
        />
      </div>
    </div>
  );
}
