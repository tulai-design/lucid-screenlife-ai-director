import React, { useState } from 'react';
import { AppId, BsodConfig, SystemDialogRequest } from '../../types/os';
import { CmdIcon } from '../icons/XpIcons';

interface RunDialogProps {
  onOpenApp: (appId: AppId, payload?: Record<string, any>) => void;
  onShowDialog?: (dialog: Omit<SystemDialogRequest, 'id'>) => void;
  onTriggerBsod?: (cfg?: BsodConfig) => void;
  onClose: () => void;
}

export const RunDialog: React.FC<RunDialogProps> = ({ onOpenApp, onShowDialog, onTriggerBsod, onClose }) => {
  const [cmd, setCmd] = useState('qq');

  const handleRun = (e: React.FormEvent) => {
    e.preventDefault();
    const val = cmd.trim().toLowerCase();
    if (!val) return;
    if (val === 'qq' || val === 'qq.exe' || val === 'qq2010') {
      onOpenApp('qq-login');
      onClose();
    } else if (val === 'bsod') {
      onClose();
      onTriggerBsod?.({
        stopName: 'MANUALLY_INITIATED_CRASH',
        stopCode: '0x000000E2 (0x00000000, 0x00000000, 0x00000000, 0x00000000)',
        driver: 'ntoskrnl.exe',
      });
    } else if (val === 'taskmgr' || val === 'taskmgr.exe') {
      onOpenApp('task-manager');
      onClose();
    } else if (val === 'control desk.cpl' || val === 'desk.cpl') {
      onOpenApp('display-props');
      onClose();
    } else if (val === 'mmsys.cpl' || val === 'control mmsys.cpl') {
      onOpenApp('sound-props');
      onClose();
    } else if (val === 'main.cpl' || val === 'control main.cpl') {
      onOpenApp('mouse-props');
      onClose();
    } else if (val === 'explorer' || val === 'explorer.exe') {
      onOpenApp('my-computer');
      onClose();
    } else if (val === 'cmd' || val === 'cmd.exe') {
      onOpenApp('cmd');
      onClose();
    } else if (val === 'notepad' || val === 'notepad.exe') {
      onOpenApp('notepad');
      onClose();
    } else if (val === 'calc' || val === 'calc.exe') {
      onOpenApp('calculator');
      onClose();
    } else if (val === 'winmine' || val === 'minesweeper') {
      onOpenApp('minesweeper');
      onClose();
    } else if (val === 'iexplore' || val === 'ie' || val.startsWith('http')) {
      onOpenApp('ie6', val.startsWith('http') ? { url: val } : undefined);
      onClose();
    } else if (val === 'explorer' || val === 'explorer.exe') {
      onOpenApp('my-computer');
      onClose();
    } else {
      onShowDialog?.({
        title: cmd.trim(),
        icon: 'error',
        message: `Windows 找不到文件 "${cmd.trim()}"。请确定文件名是否正确后，再试一次。`,
        buttons: [{ label: '确定', primary: true }],
      });
    }
  };

  return (
    <form onSubmit={handleRun} style={{ padding: '14px 14px 12px 14px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <CmdIcon size={32} />
        <div style={{ fontSize: 12, lineHeight: 1.5 }}>
          请键入程序、文件夹、文档或 Internet 资源的名称，Windows 将为您打开它。
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <label style={{ whiteSpace: 'nowrap' }}>打开(O):</label>
        <input
          className="xp-input"
          style={{ flex: 1 }}
          value={cmd}
          onChange={(e) => setCmd(e.target.value)}
          autoFocus
        />
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
        <button type="submit" className="xp-btn primary">
          确定
        </button>
        <button type="button" className="xp-btn" onClick={onClose}>
          取消
        </button>
      </div>
    </form>
  );
};
