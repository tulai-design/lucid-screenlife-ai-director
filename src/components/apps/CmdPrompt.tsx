import React, { useEffect, useRef, useState } from 'react';
import { AppId } from '../../types/os';

interface CmdPromptProps {
  onOpenApp: (appId: AppId) => void;
  onClose: () => void;
}

export const CmdPrompt: React.FC<CmdPromptProps> = ({ onOpenApp, onClose }) => {
  const [lines, setLines] = useState<string[]>([
    'Microsoft Windows [版本 6.1.7601]',
    '版权所有 (c) 2009 Microsoft Corporation。保留所有权利。',
    '',
    '输入 help 查看可用命令，例如: ver, dir, ipconfig, ping qq.com, start qq',
    '',
  ]);
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [lines]);

  const runCmd = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = input.trim();
    const cmd = raw.toLowerCase();
    const next = [...lines, `C:\\Documents and Settings\\Administrator>${raw}`];

    if (cmd === 'cls') {
      setLines([]);
      setInput('');
      return;
    } else if (cmd === 'exit') {
      onClose();
      return;
    } else if (cmd === 'help') {
      next.push(
        'HELP       显示 Windows XP 命令的帮助信息',
        'VER        显示 Windows 版本',
        'DIR        显示目录中的文件和子目录列表',
        'IPCONFIG   显示本地网络连接信息',
        'PING       测试到指定主机的网络连接',
        'WHOAMI     显示当前登录用户',
        'START QQ   启动腾讯 QQ 2008 正式版',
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
      next.push('正在启动 腾讯QQ 2008 正式版...');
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
        inp?.focus();
      }}
    >
      {lines.map((line, i) => (
        <div key={i} style={{ whiteSpace: 'pre-wrap', minHeight: 16 }}>
          {line}
        </div>
      ))}
      <form onSubmit={runCmd} style={{ display: 'flex', alignItems: 'center' }}>
        <span>C:\Users\Administrator&gt;</span>
        <input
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
