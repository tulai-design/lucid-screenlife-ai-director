import React, { useEffect, useRef, useState } from 'react';
import { AppId, BsodConfig, SystemDialogRequest } from '../../types/os';

export interface CmdRunCommand {
  nonce: number;
  command?: string;
  output?: string[];
  clear?: boolean;
  prompt?: string;
}

interface CmdPromptProps {
  command?: CmdRunCommand | null;
  onOpenApp: (appId: AppId) => void;
  onShowDialog?: (dialog: Omit<SystemDialogRequest, 'id'>) => void;
  onTriggerBsod?: (cfg?: BsodConfig) => void;
  onClose: () => void;
}

export const CmdPrompt: React.FC<CmdPromptProps> = ({ command, onOpenApp, onShowDialog, onTriggerBsod, onClose }) => {
  const [lines, setLines] = useState<string[]>([
    'Microsoft Windows [版本 6.1.7601]',
    '版权所有 (c) 2009 Microsoft Corporation。保留所有权利。',
    '',
    '输入 help 查看可用命令，例如: ver, dir, ipconfig, ping qq.com, start qq, bsod',
    '',
  ]);
  const [input, setInput] = useState('');
  const [prompt, setPrompt] = useState('C:\\Users\\Administrator>');
  const containerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastCmdNonceRef = useRef(0);

  useEffect(() => {
    const el = containerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  useEffect(() => {
    if (!command || command.nonce === lastCmdNonceRef.current) return;
    lastCmdNonceRef.current = command.nonce;
    const activePrompt = command.prompt ?? prompt;
    if (command.prompt) setPrompt(command.prompt);
    setLines((prev) => {
      const base = command.clear ? [] : [...prev];
      if (command.command !== undefined) base.push(`${activePrompt}${command.command}`);
      if (command.output?.length) base.push(...command.output);
      if (command.command !== undefined || command.output?.length) base.push('');
      return base;
    });
  }, [command, prompt]);

  const runCmd = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = input.trim();
    const cmd = raw.toLowerCase();
    const next = [...lines, `C:\\Users\\Administrator>${raw}`];

    if (cmd === 'cls') {
      setLines([]);
      setInput('');
      return;
    } else if (cmd === 'exit') {
      onClose();
      return;
    } else if (cmd === 'bsod') {
      onTriggerBsod?.({
        stopName: 'CRITICAL_PROCESS_DIED',
        stopCode: '0x000000EF (0x85A2B4C0, 0x00000000, 0x00000000, 0x00000000)',
        driver: 'ntoskrnl.exe',
      });
      setInput('');
      return;
    } else if (cmd.startsWith('msgbox')) {
      const rest = raw.slice(6).trim() || 'Windows 系统提示信息。';
      onShowDialog?.({
        title: 'Windows',
        icon: 'info',
        message: rest,
        buttons: [{ label: '确定', primary: true }],
      });
    } else if (cmd === 'help') {
      next.push(
        'HELP       显示 Windows 7 命令帮助信息',
        'VER        显示 Windows 版本',
        'DIR        显示目录中的文件和子目录列表',
        'IPCONFIG   显示本地网络连接信息',
        'PING       测试到指定主机的网络连接',
        'WHOAMI     显示当前登录用户',
        'START QQ   启动 QQ2010',
        'MSGBOX     弹出 Windows 系统提示框',
        'BSOD       触发系统蓝屏错误画面',
        'CLS        清除屏幕',
        'EXIT       退出命令提示符'
      );
    } else if (cmd === 'ver') {
      next.push('', 'Microsoft Windows [版本 6.1.7601] (Windows 7 Ultimate)');
    } else if (cmd === 'whoami') {
      next.push('WIN7-2010\\Administrator');
    } else if (cmd === 'dir') {
      next.push(
        ' 驱动器 C 中的卷是 SYSTEM',
        ' C:\\Users\\Administrator 的目录',
        '',
        '2010-08-08  13:20    <DIR>          Desktop',
        '2010-08-08  13:20    <DIR>          Documents',
        '2010-08-08  13:25        36,512,992 QQ2010_SP2.exe',
        '               1 个文件     36,512,992 字节'
      );
    } else if (cmd === 'ipconfig') {
      next.push(
        '',
        'Windows IP Configuration',
        '',
        'Ethernet adapter 本地连接:',
        '        Connection-specific DNS Suffix  . : home.lan',
        '        IP Address. . . . . . . . . . . . : 192.168.1.108',
        '        Subnet Mask . . . . . . . . . . . : 255.255.255.0',
        '        Default Gateway . . . . . . . . . : 192.168.1.1'
      );
    } else if (cmd.startsWith('ping')) {
      const host = raw.split(' ')[1] || 'www.qq.com';
      next.push(
        `Pinging ${host} [219.133.60.173] with 32 bytes of data:`,
        'Reply from 219.133.60.173: bytes=32 time=24ms TTL=54',
        'Reply from 219.133.60.173: bytes=32 time=22ms TTL=54',
        'Reply from 219.133.60.173: bytes=32 time=25ms TTL=54',
        'Packets: Sent = 3, Received = 3, Lost = 0 (0% loss)'
      );
    } else if (cmd === 'start qq' || cmd === 'qq') {
      next.push('正在启动 QQ2010...');
      onOpenApp('qq-login');
    } else if (raw) {
      next.push(`'${raw}' 不是内部或外部命令，也不是可运行的程序或批处理文件。`);
    }

    next.push('');
    setLines(next);
    setInput('');
  };

  return (
    <div
      ref={containerRef}
      data-director-id="cmd.output"
      style={{
        flex: 1,
        background: '#000000',
        color: '#DCDCDC',
        fontFamily: "'SimSun', 'Courier New', monospace",
        fontSize: 13,
        padding: 8,
        overflowY: 'auto',
        userSelect: 'text',
      }}
      onClick={(e) => {
        const inp = (e.currentTarget.querySelector('input') as HTMLInputElement | null);
        inp?.focus({ preventScroll: true });
      }}
    >
      {lines.map((line, i) => (
        <div key={i} style={{ whiteSpace: 'pre-wrap', minHeight: 16 }}>
          {line}
        </div>
      ))}
      <form onSubmit={runCmd} style={{ display: 'flex', alignItems: 'center' }}>
        <span>{prompt}</span>
        <input
          data-director-id="cmd.input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          autoFocus
          style={{
            flex: 1,
            background: 'transparent',
            border: 'none',
            outline: 'none',
            color: '#DCDCDC',
            fontFamily: 'inherit',
            fontSize: 'inherit',
          }}
        />
      </form>
      <div ref={bottomRef} />
    </div>
  );
};
