import { NOTE_NAMES, FLAT_MAP, noteToMidi } from "./rendering.js";

// Chord interval templates (semitones from root)
const CHORD_TYPES = {
  "":      [0, 4, 7],         // major
  "m":     [0, 3, 7],         // minor
  "dim":   [0, 3, 6],         // diminished
  "aug":   [0, 4, 8],         // augmented
  "7":     [0, 4, 7, 10],     // dominant 7th
  "maj7":  [0, 4, 7, 11],     // major 7th
  "m7":    [0, 3, 7, 10],     // minor 7th
  "dim7":  [0, 3, 6, 9],      // diminished 7th
  "sus4":  [0, 5, 7],         // suspended 4th
  "sus2":  [0, 2, 7],         // suspended 2nd
};

// Map from pitch class (0-11) back to the display name used on the instrument
function buildPitchClassMap(noteNames) {
  const map = {};
  for (const name of noteNames) {
    const pitch = name.replace(/\d+$/, "");
    const normalized = FLAT_MAP[pitch] || pitch;
    const pc = NOTE_NAMES.indexOf(normalized);
    if (pc >= 0 && !(pc in map)) {
      map[pc] = pitch; // keep the first spelling encountered (preserves Bb vs A#)
    }
  }
  return map;
}

/**
 * Generate all available chords from a set of note names.
 * @param {string[]} noteNames - All notes on the handpan (e.g., ["D3", "A3", "Bb3", ...])
 * @returns {Object} Map of chord name to array of matching note names, sorted low to high
 */
export function generateChords(noteNames) {
  const pcMap = buildPitchClassMap(noteNames);
  const availablePCs = new Set(Object.keys(pcMap).map(Number));
  const result = {};

  for (const [rootPC] of availablePCs.entries()) {
    for (const [suffix, intervals] of Object.entries(CHORD_TYPES)) {
      const requiredPCs = intervals.map(i => (rootPC + i) % 12);
      const allPresent = requiredPCs.every(pc => availablePCs.has(pc));
      if (!allPresent) continue;

      // Collect all actual notes (with octave) that match these pitch classes
      const requiredSet = new Set(requiredPCs);
      const matching = noteNames.filter(name => {
        const pitch = name.replace(/\d+$/, "");
        const normalized = FLAT_MAP[pitch] || pitch;
        const pc = NOTE_NAMES.indexOf(normalized);
        return requiredSet.has(pc);
      });

      if (matching.length < 3) continue;

      // Sort by MIDI pitch (low to high)
      matching.sort((a, b) => noteToMidi(a) - noteToMidi(b));

      // Build chord name using the spelling from the instrument
      const rootName = pcMap[rootPC];
      const chordName = rootName + suffix;
      result[chordName] = matching;
    }
  }

  return result;
}
