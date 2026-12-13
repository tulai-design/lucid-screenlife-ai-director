import React, { useState } from 'react';

interface NotepadProps {
  initialContent?: string;
}

export const Notepad: React.FC<NotepadProps> = ({
  initialContent = '',
}) => {
  const [text, setText] = useState(initialContent);
  const [wordWrap, setWordWrap] = useState(true);
  const [savedNotice, setSavedNotice] = useState('');

  const handleSave = () => {
    setSavedNotice('已保存');
    setTimeout(() => setSavedNotice(''), 1800);
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="xp-menubar">
        <div className="xp-menu-item" onClick={() => setText('')}>
          新建(N)
        </div>
        <div className="xp-menu-item" onClick={handleSave}>
          保存(S)
        </div>
        <div className="xp-menu-item" onClick={() => setWordWrap((w) => !w)}>
          自动换行({wordWrap ? '开' : '关'})
        </div>
        <div className="xp-menu-item" onClick={() => setText((t) => `${t}\n${new Date().toLocaleString()}`)}>
          插入时间/日期(D)
        </div>
        {savedNotice && <span style={{ marginLeft: 'auto', paddingRight: 8, color: '#008000' }}>{savedNotice}</span>}
      </div>

      <textarea
        data-director-id="notepad.textarea"
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        style={{
          flex: 1,
          border: 'none',
          outline: 'none',
          resize: 'none',
          padding: 6,
          fontFamily: "'SimSun', '宋体', 'Courier New', monospace",
          fontSize: 13,
          lineHeight: 1.5,
          whiteSpace: wordWrap ? 'pre-wrap' : 'pre',
          background: '#FFFFFF',
          color: '#000000',
          userSelect: 'text',
        }}
      />

      <div className="xp-statusbar">
        <span>字数: {text.length}</span>
        <span>行: {text.split('\n').length}</span>
      </div>
    </div>
  );
};
