import React, { useState } from 'react';

export const Calculator: React.FC = () => {
  const [display, setDisplay] = useState('0');
  const [expr, setExpr] = useState('');
  const [prevVal, setPrevVal] = useState<number | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [waitingNext, setWaitingNext] = useState(false);
  const [memory, setMemory] = useState<number | null>(null);

  const fmt = (n: number) => {
    if (!Number.isFinite(n)) return '除数不能为零';
    return String(Number(n.toPrecision(12)));
  };

  const inputDigit = (d: string) => {
    if (waitingNext || display === '除数不能为零') {
      setDisplay(d);
      setWaitingNext(false);
    } else {
      setDisplay(display === '0' ? d : display.length < 16 ? display + d : display);
    }
  };

  const inputDot = () => {
    if (waitingNext) {
      setDisplay('0.');
      setWaitingNext(false);
      return;
    }
    if (!display.includes('.')) setDisplay(display + '.');
  };

  const compute = (a: number, b: number, operator: string) => {
    switch (operator) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': return b === 0 ? Infinity : a / b;
      default: return b;
    }
  };

  const pressOp = (nextOp: string) => {
    const cur = parseFloat(display) || 0;
    if (prevVal === null) {
      setPrevVal(cur);
      setExpr(`${cur} ${nextOp}`);
    } else if (op && !waitingNext) {
      const res = compute(prevVal, cur, op);
      setDisplay(fmt(res));
      setPrevVal(res);
      setExpr(`${fmt(res)} ${nextOp}`);
    } else {
      setExpr(`${prevVal} ${nextOp}`);
    }
    setOp(nextOp);
    setWaitingNext(true);
  };

  const pressEqual = () => {
    if (op && prevVal !== null) {
      const cur = parseFloat(display) || 0;
      const res = compute(prevVal, cur, op);
      setDisplay(fmt(res));
      setExpr('');
      setPrevVal(null);
      setOp(null);
      setWaitingNext(true);
    }
  };

  const clearAll = () => {
    setDisplay('0');
    setExpr('');
    setPrevVal(null);
    setOp(null);
    setWaitingNext(false);
  };

  const clearEntry = () => {
    setDisplay('0');
    setWaitingNext(false);
  };

  const backspace = () => {
    if (waitingNext) return;
    setDisplay(display.length > 1 ? display.slice(0, -1) : '0');
  };

  const toggleSign = () => {
    const v = parseFloat(display);
    if (!isNaN(v) && v !== 0) setDisplay(fmt(-v));
  };

  const pressSqrt = () => {
    const v = parseFloat(display) || 0;
    setDisplay(v < 0 ? '无效输入' : fmt(Math.sqrt(v)));
    setWaitingNext(true);
  };

  const pressPercent = () => {
    const v = parseFloat(display) || 0;
    const res = prevVal !== null ? (prevVal * v) / 100 : v / 100;
    setDisplay(fmt(res));
    setWaitingNext(true);
  };

  const pressReciprocal = () => {
    const v = parseFloat(display) || 0;
    setDisplay(v === 0 ? '除数不能为零' : fmt(1 / v));
    setWaitingNext(true);
  };

  const curNum = () => parseFloat(display) || 0;

  return (
    <div className="w7-calc-wrap">
      {/* Official Windows 7 Calculator Menu Bar */}
      <div className="xp-menubar" style={{ background: 'linear-gradient(180deg, #F6F9FE 0%, #DFE8F5 100%)', borderBottom: '1px solid #B7C6DA' }}>
        <div className="xp-menu-item">查看(V)</div>
        <div className="xp-menu-item">编辑(E)</div>
        <div className="xp-menu-item">帮助(H)</div>
      </div>

      {/* Main Calculator Body (1:1 matching Windows 7 Standard Calculator screenshot!) */}
      <div style={{ padding: '10px 11px 11px 11px', display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
        {/* LCD Display */}
        <div className="w7-calc-display">
          {memory !== null && (
            <span style={{ position: 'absolute', left: 7, bottom: 7, fontSize: 11, fontWeight: 700, color: '#1E395B' }}>
              M
            </span>
          )}
          <div style={{ fontSize: 11, color: '#58697C', minHeight: 14, fontFamily: 'Consolas, Tahoma, monospace' }}>
            {expr}
          </div>
          <div
            style={{
              fontSize: display.length > 11 ? 16 : 22,
              fontFamily: 'Consolas, "Segoe UI", monospace',
              color: '#000000',
              lineHeight: 1.1,
              letterSpacing: 0.3,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: '100%',
            }}
          >
            {display}
          </div>
        </div>

        {/* Exact 5-column × 6-row Windows 7 Button Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, 1fr)',
            gridTemplateRows: 'repeat(6, 28px)',
            gap: 5,
            marginTop: 2,
          }}
        >
          {/* Row 1: MC MR MS M+ M- */}
          <button className="w7-calc-btn mem" onClick={() => setMemory(null)}>MC</button>
          <button className="w7-calc-btn mem" onClick={() => memory !== null && setDisplay(fmt(memory))}>MR</button>
          <button className="w7-calc-btn mem" onClick={() => setMemory(curNum())}>MS</button>
          <button className="w7-calc-btn mem" onClick={() => setMemory((m) => (m ?? 0) + curNum())}>M+</button>
          <button className="w7-calc-btn mem" onClick={() => setMemory((m) => (m ?? 0) - curNum())}>M-</button>

          {/* Row 2: ← CE C ± √ */}
          <button className="w7-calc-btn op" style={{ fontSize: 15, fontWeight: 700 }} onClick={backspace}>←</button>
          <button className="w7-calc-btn op" onClick={clearEntry}>CE</button>
          <button className="w7-calc-btn op" onClick={clearAll}>C</button>
          <button className="w7-calc-btn op" onClick={toggleSign}>±</button>
          <button className="w7-calc-btn op" onClick={pressSqrt}>√</button>

          {/* Row 3: 7 8 9 / % */}
          <button className="w7-calc-btn num" onClick={() => inputDigit('7')}>7</button>
          <button className="w7-calc-btn num" onClick={() => inputDigit('8')}>8</button>
          <button className="w7-calc-btn num" onClick={() => inputDigit('9')}>9</button>
          <button className="w7-calc-btn op" onClick={() => pressOp('/')}>/</button>
          <button className="w7-calc-btn op" onClick={pressPercent}>%</button>

          {/* Row 4: 4 5 6 * 1/x */}
          <button className="w7-calc-btn num" onClick={() => inputDigit('4')}>4</button>
          <button className="w7-calc-btn num" onClick={() => inputDigit('5')}>5</button>
          <button className="w7-calc-btn num" onClick={() => inputDigit('6')}>6</button>
          <button className="w7-calc-btn op" onClick={() => pressOp('*')}>*</button>
          <button className="w7-calc-btn op" onClick={pressReciprocal}>
            1/<i style={{ fontFamily: 'Georgia, serif' }}>x</i>
          </button>

          {/* Row 5: 1 2 3 - =(span 2 rows) */}
          <button className="w7-calc-btn num" onClick={() => inputDigit('1')}>1</button>
          <button className="w7-calc-btn num" onClick={() => inputDigit('2')}>2</button>
          <button className="w7-calc-btn num" onClick={() => inputDigit('3')}>3</button>
          <button className="w7-calc-btn op" onClick={() => pressOp('-')}>-</button>
          <button
            className="w7-calc-btn op"
            style={{ gridRow: 'span 2', height: '100%', fontSize: 18, fontWeight: 700 }}
            onClick={pressEqual}
          >
            =
          </button>

          {/* Row 6: 0(span 2 cols) . + */}
          <button
            className="w7-calc-btn num"
            style={{ gridColumn: 'span 2' }}
            onClick={() => inputDigit('0')}
          >
            0
          </button>
          <button className="w7-calc-btn num" onClick={inputDot}>.</button>
          <button className="w7-calc-btn op" onClick={() => pressOp('+')}>+</button>
        </div>
      </div>
    </div>
  );
};
