import type { GameSoundEffect } from '@partybox/game-sdk';

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) {
      audioCtx = new Ctor();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.12,
  delay = 0,
) {
  const ctx = getCtx();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export function playGameSound(effect: GameSoundEffect, muted: boolean): void {
  if (muted) return;
  switch (effect) {
    case 'tap':
      playTone(540, 0.06, 'triangle', 0.08);
      break;
    case 'join':
      playTone(523, 0.1, 'sine', 0.1, 0);
      playTone(659, 0.14, 'sine', 0.1, 0.08);
      break;
    case 'start':
      playTone(440, 0.1, 'triangle', 0.12, 0);
      playTone(554, 0.1, 'triangle', 0.12, 0.1);
      playTone(659, 0.18, 'triangle', 0.14, 0.2);
      break;
    case 'tick':
      playTone(880, 0.05, 'square', 0.05);
      break;
    case 'correct':
      playTone(587, 0.09, 'sine', 0.13, 0);
      playTone(880, 0.18, 'sine', 0.14, 0.09);
      break;
    case 'wrong':
      playTone(220, 0.16, 'sawtooth', 0.08, 0);
      playTone(170, 0.22, 'sawtooth', 0.08, 0.12);
      break;
    case 'reveal':
      playTone(392, 0.1, 'triangle', 0.1, 0);
      playTone(587, 0.16, 'triangle', 0.11, 0.08);
      break;
    case 'win':
      playTone(523, 0.11, 'triangle', 0.13, 0);
      playTone(659, 0.11, 'triangle', 0.13, 0.1);
      playTone(784, 0.11, 'triangle', 0.13, 0.2);
      playTone(1046, 0.3, 'triangle', 0.15, 0.3);
      break;
    case 'react':
      playTone(720, 0.05, 'sine', 0.06);
      break;
  }
}

export function triggerVibrate(pattern: number | number[] = 15, muted = false): void {
  if (muted) return;
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore on unsupported devices
    }
  }
}
