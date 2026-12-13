export const SOUND_URLS = {
  'win7-startup': '/sounds/win7/startup-chord.mp3',
  'win7-logon': '/sounds/win7/logon.wav',
  'win7-logoff': '/sounds/win7/logoff.wav',
  'win7-shutdown': '/sounds/win7/shutdown.wav',
  'win7-ding': '/sounds/win7/ding.wav',
  'win7-error': '/sounds/win7/error.wav',
  'win7-critical': '/sounds/win7/critical-stop.wav',
  'win7-exclamation': '/sounds/win7/exclamation.wav',
  'win7-balloon': '/sounds/win7/balloon.wav',
  'win7-notify': '/sounds/win7/notify.wav',
  'win7-recycle': '/sounds/win7/recycle.wav',
  'win7-nav': '/sounds/win7/nav-start.wav',
  'win7-hw-insert': '/sounds/win7/hw-insert.wav',
  'win7-hw-remove': '/sounds/win7/hw-remove.wav',
  'qq-msg': '/sounds/qq2010/msg.wav',
  'qq-online': '/sounds/qq2010/global.wav',
  'qq-system': '/sounds/qq2010/system.wav',
  'qq-call': '/sounds/qq2010/call_incoming.wav',
  'key-1': '/sounds/foley/key1.mp3',
  'key-2': '/sounds/foley/key2.mp3',
  'key-3': '/sounds/foley/key3.mp3',
  'key-4': '/sounds/foley/key4.mp3',
  'key-5': '/sounds/foley/key5.mp3',
  'key-space': '/sounds/foley/space.mp3',
  'key-enter': '/sounds/foley/enter.mp3',
  'key-backspace': '/sounds/foley/backspace.mp3',
  'mouse-down': '/sounds/foley/mouse_down.wav',
  'mouse-up': '/sounds/foley/mouse_up.wav',
} as const;

export const SOUND_ALIASES = {
  startup: 'win7-startup', shutdown: 'win7-shutdown', ding: 'win7-ding', error: 'win7-error',
  balloon: 'win7-balloon', recycle: 'win7-recycle', 'qq-login': 'qq-online', 'qq-nudge': 'synthesized', 'qq-sys': 'qq-system',
} as const;
export type SoundKey = keyof typeof SOUND_URLS;
export type BuiltinSoundId = SoundKey | keyof typeof SOUND_ALIASES;
export const BUILTIN_SOUND_IDS = [...new Set([...Object.keys(SOUND_URLS), ...Object.keys(SOUND_ALIASES)])] as BuiltinSoundId[];
export const BUILTIN_SOUND_CATALOG = BUILTIN_SOUND_IDS.map(id => ({
  id, source: id in SOUND_URLS ? SOUND_URLS[id as SoundKey] : SOUND_ALIASES[id as keyof typeof SOUND_ALIASES],
  category: id.startsWith('qq-') ? 'QQ' : id.startsWith('key-') || id.startsWith('mouse-') ? '键鼠拟音' : '系统声音',
}));
