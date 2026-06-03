import { NOTE_NAMES, FLAT_MAP } from "./rendering.js";

/**
 * Convert a note name like "A3" or "Bb4" to frequency in Hz.
 * Uses equal temperament with A4 = 440 Hz.
 */
function noteToFrequency(name) {
  const match = name.match(/^([A-G][#b]?)(\d+)$/);
  if (!match) return 440;
  const pitch = FLAT_MAP[match[1]] || match[1];
  const semitone = NOTE_NAMES.indexOf(pitch);
  const octave = parseInt(match[2]);
  const midi = (octave + 1) * 12 + semitone;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class HandpanAudio {
  constructor() {
    this.ctx = null;
    this.sampleCache = new Map();
    this.manifest = null;
    this.activeNodes = [];
  }

  /** Lazily create/resume AudioContext (must be called from user gesture) */
  ensureContext() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume();
    }
    return this.ctx;
  }

  /** Load the sample manifest to know which files are available */
  async loadManifest() {
    if (this.manifest !== null) return;
    try {
      const resp = await fetch("samples/manifest.json");
      this.manifest = await resp.json();
    } catch {
      this.manifest = { notes: [] };
    }
  }

  /** Check if a sample exists for a given note */
  hasSample(noteName) {
    if (!this.manifest) return false;
    return this.manifest.notes.includes(noteName);
  }

  /** Load and cache a sample for a given note */
  async loadSample(noteName) {
    if (this.sampleCache.has(noteName)) return this.sampleCache.get(noteName);
    if (!this.hasSample(noteName)) return null;

    const ctx = this.ensureContext();
    const filename = noteName.replace("#", "s");
    try {
      const resp = await fetch(`samples/${filename}.mp3`);
      const arrayBuffer = await resp.arrayBuffer();
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
      this.sampleCache.set(noteName, audioBuffer);
      return audioBuffer;
    } catch {
      return null;
    }
  }

  /** Preload samples for all notes on a handpan */
  async preloadForScale(noteNames) {
    await this.loadManifest();
    const loads = noteNames
      .filter(n => this.hasSample(n))
      .map(n => this.loadSample(n));
    await Promise.all(loads);
  }

  /**
   * Play a single note using sample or synthesis fallback.
   * @param {string} noteName - e.g. "A3", "Bb4"
   * @param {number} velocity - 0 to 1
   */
  async playNote(noteName, velocity = 0.7) {
    const ctx = this.ensureContext();
    const sample = this.sampleCache.get(noteName);

    if (sample) {
      this._playSample(sample, velocity);
    } else {
      this._synthesize(noteName, velocity);
    }
  }

  /** Play a sample buffer */
  _playSample(buffer, velocity) {
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = velocity;
    source.connect(gain);
    gain.connect(ctx.destination);
    source.start();
    this.activeNodes.push({ source, gain });
    source.onended = () => {
      this.activeNodes = this.activeNodes.filter(n => n.source !== source);
    };
  }

  /**
   * Synthesize a handpan-like tone.
   * Fundamental + 2 harmonics with fast attack and slow decay.
   */
  _synthesize(noteName, velocity) {
    const ctx = this.ctx;
    const freq = noteToFrequency(noteName);
    const now = ctx.currentTime;
    const duration = 2.5;

    const masterGain = ctx.createGain();
    masterGain.connect(ctx.destination);

    // ADSR envelope
    masterGain.gain.setValueAtTime(0, now);
    masterGain.gain.linearRampToValueAtTime(velocity * 0.6, now + 0.005); // attack 5ms
    masterGain.gain.exponentialRampToValueAtTime(velocity * 0.25, now + 0.2); // decay 200ms
    masterGain.gain.exponentialRampToValueAtTime(0.001, now + duration); // release

    // Harmonics: fundamental, octave, fifth above octave
    const harmonics = [
      { ratio: 1, amp: 1.0 },
      { ratio: 2, amp: 0.3 },
      { ratio: 3, amp: 0.08 },
    ];

    const sources = [];
    for (const h of harmonics) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq * h.ratio;
      const hGain = ctx.createGain();
      hGain.gain.value = h.amp;
      osc.connect(hGain);
      hGain.connect(masterGain);
      osc.start(now);
      osc.stop(now + duration);
      sources.push(osc);
    }

    this.activeNodes.push({ sources, gain: masterGain });
    sources[0].onended = () => {
      this.activeNodes = this.activeNodes.filter(n => n.sources !== sources);
    };
  }

  /**
   * Play multiple notes as a chord.
   * @param {string[]} noteNames
   * @param {"simultaneous"|"arpeggio"} mode
   * @param {number} delayMs - delay between notes in arpeggio mode
   */
  async playChord(noteNames, mode = "simultaneous", delayMs = 80) {
    if (mode === "simultaneous") {
      for (const note of noteNames) {
        this.playNote(note, 0.5);
      }
    } else {
      for (let i = 0; i < noteNames.length; i++) {
        setTimeout(() => this.playNote(noteNames[i], 0.55), i * delayMs);
      }
    }
  }

  /** Stop all currently playing sounds */
  stopAll() {
    for (const node of this.activeNodes) {
      try {
        if (node.source) node.source.stop();
        if (node.sources) node.sources.forEach(s => s.stop());
      } catch { /* already stopped */ }
    }
    this.activeNodes = [];
  }
}
