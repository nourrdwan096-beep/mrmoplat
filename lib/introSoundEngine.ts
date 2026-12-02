'use client';

/**
 * Minimal Platform Notification Chime Engine
 * Synthesizes a subtle, crisp two-tone sine chime (strictly a gentle chime, not music)
 * using Web Audio API with an in-memory 16-bit PCM WAV fallback for PWA/browser support.
 */

const SOUND_MUTE_KEY = 'mr_radwan_intro_sound_muted';

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

let sharedAudioContext: AudioContext | null = null;
let cachedWavUrl: string | null = null;

export function isIntroSoundMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(SOUND_MUTE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setIntroSoundMuted(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SOUND_MUTE_KEY, muted ? 'true' : 'false');
  } catch {}
}

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioContext && sharedAudioContext.state !== 'closed') {
    return sharedAudioContext;
  }
  const win = window as WindowWithWebkitAudio;
  const AudioCtx = window.AudioContext || win.webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    sharedAudioContext = new AudioCtx();
    return sharedAudioContext;
  } catch {
    return null;
  }
}

function writeAsciiString(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

/**
 * Builds an in-memory 44.1kHz 16-bit PCM WAV Blob URL of the gentle 2-note chime.
 * Works offline and in installed PWAs without network fetches.
 */
function getIntroChimeWavUrl(): string | null {
  if (typeof window === 'undefined' || typeof Blob === 'undefined') return null;
  if (cachedWavUrl) return cachedWavUrl;

  try {
    const sampleRate = 44100;
    const durationSec = 0.52;
    const totalSamples = Math.floor(sampleRate * durationSec);
    const buffer = new ArrayBuffer(44 + totalSamples * 2);
    const view = new DataView(buffer);

    writeAsciiString(view, 0, 'RIFF');
    view.setUint32(4, 36 + totalSamples * 2, true);
    writeAsciiString(view, 8, 'WAVE');
    writeAsciiString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeAsciiString(view, 36, 'data');
    view.setUint32(40, totalSamples * 2, true);

    // Subtle 2-note notification chime: G5 -> B5
    const notes = [
      { freq: 783.99, start: 0.0, amp: 0.14, decay: 9.5 },
      { freq: 987.77, start: 0.11, amp: 0.16, decay: 7.2 },
    ];

    for (let i = 0; i < totalSamples; i++) {
      const t = i / sampleRate;
      let sample = 0;

      for (const note of notes) {
        const dt = t - note.start;
        if (dt < 0) continue;
        const attack = Math.min(1, dt / 0.012);
        const env = attack * Math.exp(-note.decay * dt);
        const fundamental = Math.sin(2 * Math.PI * note.freq * dt);
        const softTouch = 0.08 * Math.sin(2 * Math.PI * note.freq * 2 * dt);
        sample += note.amp * env * (fundamental + softTouch);
      }

      if (t > durationSec - 0.08) {
        sample *= Math.max(0, (durationSec - t) / 0.08);
      }

      const pcm = Math.max(-1, Math.min(1, Math.tanh(sample * 0.9)));
      view.setInt16(44 + i * 2, Math.round(pcm * 32767), true);
    }

    const blob = new Blob([buffer], { type: 'audio/wav' });
    cachedWavUrl = URL.createObjectURL(blob);
    return cachedWavUrl;
  } catch {
    return null;
  }
}

function scheduleWebAudioChime(ctx: AudioContext): void {
  const now = ctx.currentTime + 0.015;

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.32, now);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(3400, now);
  filter.Q.setValueAtTime(0.6, now);

  masterGain.connect(filter);
  filter.connect(ctx.destination);

  // Subtle 2-note gentle notification chime (G5 -> B5)
  const notes = [
    { freq: 783.99, delay: 0.0, peak: 0.18, duration: 0.24 },
    { freq: 987.77, delay: 0.11, peak: 0.2, duration: 0.34 },
  ];

  for (const n of notes) {
    const start = now + n.delay;
    const osc = ctx.createOscillator();
    const noteGain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(n.freq, start);

    noteGain.gain.setValueAtTime(0.0001, start);
    noteGain.gain.linearRampToValueAtTime(n.peak, start + 0.014);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, start + n.duration);

    osc.connect(noteGain);
    noteGain.connect(masterGain);

    osc.start(start);
    osc.stop(start + n.duration + 0.03);
  }
}

/**
 * Attempts to prime AudioContext on mount so the welcome chime can play smoothly.
 * Returns true when audio is immediately unlocked by browser policy.
 */
export async function primeIntroAudio(): Promise<boolean> {
  if (isIntroSoundMuted()) return false;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'running') return true;
  try {
    await Promise.race([
      ctx.resume(),
      new Promise<void>((resolve) => setTimeout(resolve, 120)),
    ]);
    return (ctx.state as AudioContextState) === 'running';
  } catch {
    return false;
  }
}

/**
 * Kept as a silent compatibility export so no extra ticks interrupt the clean chime.
 */
export function playSubtleMilestoneTick(_pitchHz = 660): void {
  // Intentionally silent to preserve a minimal single notification chime
}

/**
 * Plays the subtle single notification chime.
 * Returns true if playback started audibly; false if muted or blocked by autoplay policy.
 */
export async function playIntroChime(fromUserGesture = false): Promise<boolean> {
  if (isIntroSoundMuted()) return false;

  const ctx = getOrCreateAudioContext();
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        await Promise.race([
          ctx.resume(),
          new Promise<void>((resolve) => setTimeout(resolve, fromUserGesture ? 250 : 120)),
        ]);
      }
      if ((ctx.state as AudioContextState) === 'running') {
        scheduleWebAudioChime(ctx);
        return true;
      }
    } catch {}
  }

  const wavUrl = getIntroChimeWavUrl();
  if (wavUrl) {
    try {
      const audio = new Audio(wavUrl);
      audio.volume = 0.28;
      await audio.play();
      return true;
    } catch {}
  }

  return false;
}
