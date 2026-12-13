/** Concrete, testable actions. Creative direction remains free text in screenAction. */
export const SCREEN_ACTIONS = ['image', 'audio', 'sound_effect', 'video', 'search', 'rename'] as const;
export type ScreenAction = typeof SCREEN_ACTIONS[number];
export const ACTION_LABELS: Record<ScreenAction, string> = {
  image: '展示图片', audio: '播放录音或音乐', sound_effect: '播放音效', video: '播放视频', search: '在浏览器输入搜索词', rename: '更改桌面文件名',
};

// Only explicit production annotations are directions. A character can still talk
// about a photo, describe a sound or type a bracketed diary entry.
const annotation = /[\[【]\s*(图片|照片|相片|音频|语音|录音|音乐|音效|(?:手机传输至电脑的)?视频(?:片段|画面)?|搜索栏输入|记事本另存为|文件重命名)(?=[\s:：\]】]|画面中|中)[^\]】]*[\]】]/gu;
export function directionsIn(text: string): ScreenAction[] {
  return [...text.matchAll(annotation)].map(([, tag]) => {
    if (tag.includes('视频')) return 'video';
    if (tag === '搜索栏输入') return 'search';
    if (tag === '记事本另存为' || tag === '文件重命名') return 'rename';
    if (tag === '音效') return 'sound_effect';
    if (/图片|照片|相片/.test(tag)) return 'image';
    return 'audio';
  });
}

export function spokenText(text: string) {
  return text.replace(annotation, '').replace(/^\s*[\[【]记事本[\]】]\s*/, '').trim();
}
