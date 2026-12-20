// 全局单声互斥总线：同一时刻只允许一个短示范声在播。
// 背景（2026-12-20 arm 双声实测）：各组件各写一份播放逻辑、互不停旧声，
// 且回落链 onerror 与 play().catch 双触发会把回落连推两级
// （静态 404 -> API Sonia 的同时又触发浏览器 speechSynthesis 女声）。
// 所有短示范播放（TTS/纯音素/原声示范/词族/绘本点词等）先 claimVoice，
// 新声自动停旧声；同 key 在播/加载中重复 claim 直接去重。
export interface VoiceToken { key: string }

let current: { token: VoiceToken; stop: () => void } | null = null;

export const claimVoice = (key: string, stop: () => void): VoiceToken | null => {
  if (current && current.token.key === key) return null;
  if (current) {
    const prev = current;
    current = null;
    try { prev.stop(); } catch (e) { void e; }
  }
  const token: VoiceToken = { key };
  current = { token, stop };
  return token;
};

export const releaseVoice = (token: VoiceToken | null | undefined): void => {
  if (token && current && current.token === token) current = null;
};

export const stopCurrentVoice = (): void => {
  if (!current) return;
  const prev = current;
  current = null;
  try { prev.stop(); } catch (e) { void e; }
};

// 播一个短音频文件并纳入单声互斥：新声停旧声、同 src 在播去重、结束释放。
export const playSingleAudio = (
  src: string,
  options?: {
    key?: string;
    playbackRate?: number;
    volume?: number;
    onEnded?: () => void;
    onError?: () => void;
    onStopped?: () => void;
  }
): HTMLAudioElement | null => {
  if (!src || typeof window === "undefined") return null;
  const audio = new Audio(src);
  if (options?.playbackRate) audio.playbackRate = options.playbackRate;
  if (typeof options?.volume === "number") audio.volume = options.volume;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    releaseVoice(token);
  };
  const token = claimVoice(options?.key || `audio|${src}`, () => {
    try { audio.pause(); } catch (e) { void e; }
    release();
    options?.onStopped?.();
  });
  if (!token) return null;
  let errorDone = false;
  const doError = () => {
    if (errorDone) return;
    errorDone = true;
    release();
    options?.onError?.();
  };
  audio.onended = () => { release(); options?.onEnded?.(); };
  audio.onerror = doError;
  audio.play().catch(doError);
  return audio;
};
