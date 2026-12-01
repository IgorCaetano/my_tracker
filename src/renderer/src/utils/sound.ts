import type { TimerSound } from '../../../shared/types';

let currentAudio: HTMLAudioElement | null = null;

export function stopSound(): void {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
}

function playFallbackBeep(sound: TimerSound, volume: number): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

export function playTimerSound(sound: TimerSound, volume = 0.8, loop = false): void {
  if (sound === 'none') return;
  stopSound();
  const src = sound === 'alert' ? './sounds/alert.mp3' : './sounds/success.mp3';
  try {
    const audio = new Audio(src);
    audio.volume = Math.min(1, Math.max(0, volume));
    audio.loop = loop;
    currentAudio = audio;
    void audio.play().catch(() => {
      playFallbackBeep(sound, volume);
    });
  } catch {
    playFallbackBeep(sound, volume);
  }
}
