import type { TimerSound } from '../../../shared/types';

let currentAudio: HTMLAudioElement | null = null;
let stopTimerId: ReturnType<typeof setTimeout> | null = null;
let fallbackIntervalId: ReturnType<typeof setInterval> | null = null;

export function stopSound(): void {
  if (stopTimerId !== null) {
    clearTimeout(stopTimerId);
    stopTimerId = null;
  }
  if (fallbackIntervalId !== null) {
    clearInterval(fallbackIntervalId);
    fallbackIntervalId = null;
  }
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
}

function playFallbackBeep(sound: TimerSound, volume: number): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = sound === 'alert' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(sound === 'alert' ? 880 : 587.33, ctx.currentTime);
    if (sound === 'success') {
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
    }
    gain.gain.setValueAtTime(Math.max(0.05, volume * 0.3), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
  } catch {
    // ignore audio fallback failures
  }
}

/**
 * Plays a timer notification sound.
 * When `durationSec > 0`, loops playback and automatically stops after `durationSec` seconds.
 * When `durationSec <= 0`, plays once without looping.
 */
export function playTimerSound(sound: TimerSound, volume = 0.8, durationSec = 0): void {
  if (sound === 'none') return;
  stopSound();
  const clampedDuration = Math.max(0, durationSec);
  const shouldLoop = clampedDuration > 0;
  const src = sound === 'alert' ? './sounds/alert.mp3' : './sounds/success.mp3';

  const startFallback = () => {
    playFallbackBeep(sound, volume);
    if (shouldLoop) {
      fallbackIntervalId = setInterval(() => {
        playFallbackBeep(sound, volume);
      }, 2000);
    }
  };

  try {
    const audio = new Audio(src);
    audio.volume = Math.min(1, Math.max(0, volume));
    audio.loop = shouldLoop;
    currentAudio = audio;
    void audio.play().catch(startFallback);
  } catch {
    startFallback();
  }

  if (shouldLoop) {
    stopTimerId = setTimeout(() => {
      stopSound();
    }, clampedDuration * 1000);
  }
}
