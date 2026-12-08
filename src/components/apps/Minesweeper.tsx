import React, { useEffect, useState } from 'react';
import { soundEngine } from '../../utils/sound';

const ROWS = 9;
const COLS = 9;
const MINES = 10;

interface Cell {
  mine: boolean;
  revealed: boolean;
  flagged: boolean;
  adj: number;
  exploded?: boolean;
}

function createBoard(safeR?: number, safeC?: number): Cell[][] {
  const board: Cell[][] = Array.from({ length: ROWS }, () =>
    Array.from({ length: COLS }, () => ({ mine: false, revealed: false, flagged: false, adj: 0 }))
  );

  let placed = 0;
  while (placed < MINES) {
    const r = Math.floor(Math.random() * ROWS);
    const c = Math.floor(Math.random() * COLS);
    if (board[r][c].mine) continue;
    if (safeR !== undefined && safeC !== undefined && Math.abs(r - safeR) <= 1 && Math.abs(c - safeC) <= 1) continue;
    board[r][c].mine = true;
    placed++;
  }

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c].mine) continue;
      let count = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && board[nr][nc].mine) {
            count++;
          }
        }
      }
      board[r][c].adj = count;
    }
  }
  return board;
}

const NUM_COLORS: Record<number, string> = {
  1: '#0000FF',
  2: '#008000',
  3: '#FF0000',
  4: '#000080',
  5: '#800000',
  6: '#008080',
  7: '#000000',
  8: '#808080',
};

export const Minesweeper: React.FC = () => {
  const [board, setBoard] = useState<Cell[][]>(() => createBoard());
  const [started, setStarted] = useState(false);
  const [status, setStatus] = useState<'playing' | 'won' | 'lost'>('playing');
  const [seconds, setSeconds] = useState(0);
  const [pressing, setPressing] = useState(false);

  useEffect(() => {
    if (!started || status !== 'playing') return;
    const t = setInterval(() => setSeconds((s) => Math.min(999, s + 1)), 1000);
    return () => clearInterval(t);
  }, [started, status]);

  const reset = () => {
    setBoard(createBoard());
    setStarted(false);
    setStatus('playing');
    setSeconds(0);
  };

  const flagsUsed = board.flat().filter((c) => c.flagged).length;

  const reveal = (r: number, c: number) => {
    if (status !== 'playing') return;
    let cur = board.map((row) => row.map((cell) => ({ ...cell })));
    if (cur[r][c].revealed || cur[r][c].flagged) return;

    if (!started) {
      cur = createBoard(r, c);
      setStarted(true);
    }

    if (cur[r][c].mine) {
      cur[r][c].exploded = true;
      cur.forEach((row) =>
        row.forEach((cell) => {
          if (cell.mine) cell.revealed = true;
        })
      );
      setBoard(cur);
      setStatus('lost');
      soundEngine.playXpError();
      return;
    }

    const flood = (rr: number, cc: number) => {
      if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) return;
      const cell = cur[rr][cc];
      if (cell.revealed || cell.flagged || cell.mine) return;
      cell.revealed = true;
      if (cell.adj === 0) {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            flood(rr + dr, cc + dc);
          }
        }
      }
    };
    flood(r, c);

    const safeRevealed = cur.flat().filter((cell) => cell.revealed && !cell.mine).length;
    if (safeRevealed === ROWS * COLS - MINES) {
      setStatus('won');
      soundEngine.playXpBalloon();
    }
    setBoard(cur);
  };

  const toggleFlag = (e: React.MouseEvent, r: number, c: number) => {
    e.preventDefault();
    if (status !== 'playing') return;
    setBoard((prev) => {
      const next = prev.map((row) => row.map((cell) => ({ ...cell })));
      if (!next[r][c].revealed) {
        next[r][c].flagged = !next[r][c].flagged;
      }
      return next;
    });
  };

  const fmtLed = (n: number) => String(Math.max(0, Math.min(999, n))).padStart(3, '0');

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#C0C0C0' }}>
      <div className="xp-menubar">
        <div className="xp-menu-item" onClick={reset}>
          开局(N)
        </div>
        <div className="xp-menu-item">初级 (9×9)</div>
      </div>

      <div style={{ padding: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
        {/* Classic 3D Recessed HUD */}
        <div
          style={{
            width: '100%',
            padding: '5px 7px',
            borderTop: '2px solid #808080',
            borderLeft: '2px solid #808080',
            borderRight: '2px solid #FFFFFF',
            borderBottom: '2px solid #FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ background: '#000', color: '#FF1A1A', fontFamily: 'monospace', fontSize: 19, fontWeight: 900, padding: '1px 5px', letterSpacing: 1 }}>
            {fmtLed(MINES - flagsUsed)}
          </div>
          <button
            onClick={reset}
            style={{
              width: 28,
              height: 28,
              background: '#C0C0C0',
              borderTop: '2px solid #FFF',
              borderLeft: '2px solid #FFF',
              borderRight: '2px solid #808080',
              borderBottom: '2px solid #808080',
              fontSize: 16,
              cursor: 'var(--w7-cur-pointer)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {status === 'won' ? '😎' : status === 'lost' ? '😵' : pressing ? '😮' : '🙂'}
          </button>
          <div style={{ background: '#000', color: '#FF1A1A', fontFamily: 'monospace', fontSize: 19, fontWeight: 900, padding: '1px 5px', letterSpacing: 1 }}>
            {fmtLed(seconds)}
          </div>
        </div>

        {/* Grid */}
        <div
          style={{
            borderTop: '3px solid #808080',
            borderLeft: '3px solid #808080',
            borderRight: '3px solid #FFFFFF',
            borderBottom: '3px solid #FFFFFF',
            display: 'grid',
            gridTemplateColumns: `repeat(${COLS}, 22px)`,
          }}
          onMouseDown={() => setPressing(true)}
          onMouseUp={() => setPressing(false)}
          onMouseLeave={() => setPressing(false)}
        >
          {board.map((row, r) =>
            row.map((cell, c) => (
              <div
                key={`${r}-${c}`}
                onClick={() => reveal(r, c)}
                onContextMenu={(e) => toggleFlag(e, r, c)}
                style={{
                  width: 22,
                  height: 22,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 900,
                  fontSize: 13,
                  background: cell.exploded ? '#FF0000' : '#C0C0C0',
                  border: cell.revealed ? '1px solid #808080' : undefined,
                  borderTop: cell.revealed ? '1px solid #808080' : '2px solid #FFF',
                  borderLeft: cell.revealed ? '1px solid #808080' : '2px solid #FFF',
                  borderRight: cell.revealed ? '1px solid #808080' : '2px solid #808080',
                  borderBottom: cell.revealed ? '1px solid #808080' : '2px solid #808080',
                  color: cell.adj > 0 ? NUM_COLORS[cell.adj] : '#000',
                  cursor: 'var(--w7-cur-pointer)',
                }}
              >
                {cell.revealed ? (cell.mine ? '💣' : cell.adj > 0 ? cell.adj : '') : cell.flagged ? '🚩' : ''}
              </div>
            ))
          )}
        </div>
        <div style={{ fontSize: 11, color: '#444' }}>
          {status === 'won' ? '🎉 恭喜通关扫雷！' : status === 'lost' ? '💥 踩到地雷了，点笑脸重新开始' : '左键揭开，右键插旗标雷'}
        </div>
      </div>
    </div>
  );
};
