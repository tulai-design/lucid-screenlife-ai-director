import React, { useEffect, useState } from 'react';
import { BsodConfig } from '../../types/os';

interface Win7BsodProps {
  config: BsodConfig;
  onReboot: () => void;
  onRecoverDesktop: () => void;
}

export const Win7Bsod: React.FC<Win7BsodProps> = ({ config, onReboot, onRecoverDesktop }) => {
  const [dumpStage, setDumpStage] = useState(0); // 0: collecting, 1: init disk, 2: dumping, 3: complete
  const [percent, setPercent] = useState(0);

  const stopName = config.stopName || 'CRITICAL_PROCESS_DIED';
  const stopCode =
    config.stopCode || '0x000000EF (0x85A2B4C0, 0x00000000, 0x00000000, 0x00000000)';
  const driver = config.driver;

  useEffect(() => {
    const t1 = window.setTimeout(() => setDumpStage(1), 650);
    const t2 = window.setTimeout(() => setDumpStage(2), 1350);
    let intervalId: number | null = null;
    let rebootTimer: number | null = null;

    const t3 = window.setTimeout(() => {
      intervalId = window.setInterval(() => {
        setPercent((p) => {
          const next = Math.min(100, p + Math.floor(3 + Math.random() * 8));
          if (next >= 100) {
            if (intervalId) window.clearInterval(intervalId);
            setDumpStage(3);
            if (config.autoRebootMs) {
              rebootTimer = window.setTimeout(onReboot, config.autoRebootMs);
            }
          }
          return next;
        });
      }, 110);
    }, 1450);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      if (intervalId) window.clearInterval(intervalId);
      if (rebootTimer) window.clearTimeout(rebootTimer);
    };
  }, [config.autoRebootMs, onReboot]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onRecoverDesktop();
      } else if (e.key === 'Enter' || e.key.toLowerCase() === 'r') {
        e.preventDefault();
        onReboot();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onReboot, onRecoverDesktop]);

  return (
    <div
      data-director-id="os.bsod"
      onClick={() => {
        if (dumpStage >= 3) onReboot();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99960,
        background: '#0000AA',
        color: '#FFFFFF',
        fontFamily: "'Lucida Console', Consolas, 'Courier New', monospace",
        fontSize: 16,
        lineHeight: 1.48,
        padding: '32px 42px',
        cursor: 'none',
        userSelect: 'none',
        overflow: 'hidden',
        whiteSpace: 'pre-wrap',
      }}
    >
      <div>A problem has been detected and Windows has been shut down to prevent damage</div>
      <div>to your computer.</div>
      <div style={{ height: 22 }} />

      <div>The problem seems to be caused by the following file: {driver || 'ntoskrnl.exe'}</div>
      <div style={{ height: 18 }} />

      <div>{stopName}</div>
      <div style={{ height: 22 }} />

      <div>If this is the first time you&apos;ve seen this Stop error screen,</div>
      <div>restart your computer. If this screen appears again, follow</div>
      <div>these steps:</div>
      <div style={{ height: 20 }} />

      <div>Check to make sure any new hardware or software is properly installed.</div>
      <div>If this is a new installation, ask your hardware or software manufacturer</div>
      <div>for any Windows updates you might need.</div>
      <div style={{ height: 20 }} />

      <div>If problems continue, disable or remove any newly installed hardware</div>
      <div>or software. Disable BIOS memory options such as caching or shadowing.</div>
      <div>If you need to use Safe Mode to remove or disable components, restart</div>
      <div>your computer, press F8 to select Advanced Startup Options, and then</div>
      <div>select Safe Mode.</div>
      <div style={{ height: 22 }} />

      <div>Technical information:</div>
      <div style={{ height: 18 }} />

      <div>*** STOP: {stopCode}</div>
      {driver && (
        <>
          <div style={{ height: 18 }} />
          <div>***  {driver} - Address 8F4A21B0 base at 8F200000, DateStamp 4c1b29a4</div>
        </>
      )}
      <div style={{ height: 26 }} />

      <div>Collecting data for crash dump ...</div>
      {dumpStage >= 1 && <div>Initializing disk for crash dump ...</div>}
      {dumpStage >= 2 && <div>Beginning dump of physical memory.</div>}
      {dumpStage >= 2 && (
        <div>
          Dumping physical memory to disk: {String(percent).padStart(3, ' ')}
        </div>
      )}
      {dumpStage >= 3 && (
        <>
          <div>Physical memory dump complete.</div>
          <div>Contact your system admin or technical support group for further assistance.</div>
        </>
      )}
    </div>
  );
};
