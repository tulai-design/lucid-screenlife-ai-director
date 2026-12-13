export function measure(url: string, signal: AbortSignal): Promise<number> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const media = new Audio();
    const finish = () => {
      const ms = Math.ceil(media.duration * 1000);
      media.onloadedmetadata = media.onerror = null;
      signal.removeEventListener('abort', finish);
      media.removeAttribute('src');
      media.load();
      if (signal.aborted) reject(signal.reason);
      else if (Number.isSafeInteger(ms) && ms > 0) resolve(ms);
      else reject(new Error('无法读取配音时长，请检查音频文件'));
    };
    signal.addEventListener('abort', finish, { once: true });
    media.onloadedmetadata = media.onerror = finish;
    media.preload = 'metadata';
    media.src = url;
  });
}
