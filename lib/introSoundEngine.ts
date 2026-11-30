'use client';

/**
 * Futuristic Intro Sound Engine
 * Synthesizes a soft, uplifting harmonic startup chime using Web Audio API
 * with an in-memory 16-bit PCM WAV fallback for maximum cross-browser / PWA compatibility.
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
 * Builds an in-memory 44.1kHz 16-bit PCM WAV Blob URL of the signature chime.
 * Zero external MP3 network requests, works offline & in installed PWAs.
 */
function getIntroChimeWavUrl(): string | null {
  if (typeof window === 'undefined' || typeof Blob === 'undefined') return null;
  if (cachedWavUrl) return cachedWavUrl;

  try {
    const sampleRate = 44100;
    const durationSec = 1.15;
    const totalSamples = Math.floor(sampleRate * durationSec);
    const buffer = new ArrayBuffer(44 + totalSamples * 2);
    const view = new DataView(buffer);

    // RIFF header
    writeAsciiString(view, 0, 'RIFF');
    view.setUint32(4, 36 + totalSamples * 2, true);
    writeAsciiString(view, 8, 'WAVE');
    writeAsciiString(view, 12, 'fmt ');
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true); // Audio format = PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); // Byte rate
    view.setUint16(32, 2, true); // Block align
    view.setUint16(34, 16, true); // Bits per sample
    writeAsciiString(view, 36, 'data');
    view.setUint32(40, totalSamples * 2, true);

    const notes = [
      { freq: 293.66, start: 0.0, amp: 0.12, decay: 2.8 }, // D4 warm foundation
      { freq: 587.33, start: 0.0, amp: 0.24, decay: 4.5 }, // D5
      { freq: 739.99, start: 0.085, amp: 0.22, decay: 4.5 }, // F#5
      { freq: 880.0, start: 0.17, amp: 0.22, decay: 4.3 }, // A5
      { freq: 1318.51, start: 0.255, amp: 0.2, decay: 3.6 }, // E6 airy sparkle
    ];

    for (let i = 0; i < totalSamples; i++) {
      const t = i / sampleRate;
      let sample = 0;

      for (const note of notes) {
        const dt = t - note.start;
        if (dt < 0) continue;
        const attack = Math.min(1, dt / 0.01);
        const env = attack * Math.exp(-note.decay * dt);
        const fundamental = Math.sin(2 * Math.PI * note.freq * dt);
        const octave = 0.26 * Math.sin(2 * Math.PI * note.freq * 2 * dt);
        const shimmer = 0.07 * Math.sin(2 * Math.PI * note.freq * 3 * dt);
        sample += note.amp * env * (fundamental + octave + shimmer);
      }

      // Smooth master tail fade-out near end of buffer
      if (t > durationSec - 0.15) {
        sample *= Math.max(0, (durationSec - t) / 0.15);
      }

      // Gentle soft saturation to prevent speaker clipping
      const limited = Math.tanh(sample * 0.88);
      const pcm = Math.max(-1, Math.min(1, limited));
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
  masterGain.gain.setValueAtTime(0.45, now);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(4800, now);
  filter.Q.setValueAtTime(0.7, now);

  masterGain.connect(filter);
  filter.connect(ctx.destination);

  const notes = [
    { freq: 293.66, delay: 0.0, peak: 0.14, duration: 0.95 }, // D4 warm foundation
    { freq: 587.33, delay: 0.0, peak: 0.22, duration: 0.55 }, // D5
    { freq: 739.99, delay: 0.085, peak: 0.2, duration: 0.55 }, // F#5
    { freq: 880.0, delay: 0.17, peak: 0.2, duration: 0.62 }, // A5
    { freq: 1318.51, delay: 0.255, peak: 0.18, duration: 0.85 }, // E6
  ];

  for (const n of notes) {
    const start = now + n.delay;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const noteGain = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(n.freq, start);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(n.freq * 2, start);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.16, start);

    noteGain.gain.setValueAtTime(0.0001, start);
    noteGain.gain.linearRampToValueAtTime(n.peak, start + 0.012);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, start + n.duration);

    osc1.connect(noteGain);
    osc2.connect(osc2Gain);
    osc2Gain.connect(noteGain);
    noteGain.connect(masterGain);

    osc1.start(start);
    osc2.start(start);
    osc1.stop(start + n.duration + 0.03);
    osc2.stop(start + n.duration + 0.03);
  }
}

/**
 * Attempts to prime AudioContext right at splash mount so completion chime is ready.
 * Returns true if browser allows audio without waiting for a click.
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
 * Plays a whisper-soft glass milestone tick when audio is already unlocked.
 */
export function playSubtleMilestoneTick(pitchHz = 660): void {
  if (isIntroSoundMuted()) return;
  const ctx = sharedAudioContext;
  if (!ctx || ctx.state !== 'running') return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitchHz, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.035, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  } catch {}
}

/**
 * Plays the signature platform launch chime.
 * Returns true if audio playback actually started audibly; false if muted or blocked by browser autoplay policy.
 */
export async function playIntroChime(fromUserGesture = false): Promise<boolean> {
  if (isIntroSoundMuted()) return false;

  // 1. Primary path: Web Audio API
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

  // 2. Fallback path: Synthesized 16-bit WAV HTMLAudioElement
  const wavUrl = getIntroChimeWavUrl();
  if (wavUrl) {
    try {
      const audio = new Audio(wavUrl);
      audio.volume = 0.44;
      await audio.play();
      return true;
    } catch {}
  }

  return false;
}
