// ── NOTE UTILITIES ───────────────────────────────────────
export const NOTE_NAMES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
export const FLAT_MAP = { "Db":"C#","Eb":"D#","Fb":"E","Gb":"F#","Ab":"G#","Bb":"A#","Cb":"B" };

export function noteToMidi(name) {
  const match = name.match(/^([A-G][#b]?)(\d+)$/);
  if (!match) return 60;
  const noteName = FLAT_MAP[match[1]] || match[1];
  const semitone = NOTE_NAMES.indexOf(noteName);
  const octave = parseInt(match[2]);
  return (octave + 1) * 12 + semitone;
}

// ── LAYOUT ENGINE ────────────────────────────────────────
export const CX = 310, CY = 320;
export const R_MAX = 32, R_MIN = 22, DING_R = 44, BOTTOM_DING_R = 38;

export function clockToAngle(h) { return ((h * 30 - 90) * Math.PI) / 180; }
export function pos(r, a) { return { x: Math.round(CX + r * Math.cos(a)), y: Math.round(CY + r * Math.sin(a)) }; }

export function buildLayout(scale) {
  const radii = scale.ringRadii;
  const drop = scale.dingDrop || 18;
  const bottomDings = new Set(scale.bottomDings || []);
  const layout = {};

  layout[scale.ding + "_ding"] = { x: CX, y: CY + drop };

  for (const n of scale.notes) {
    const r = radii[n.ring];
    const p = pos(r, clockToAngle(n.clock));
    if (n.ring === "middle") p.y += drop;
    layout[n.note + "_" + n.num] = p;
  }

  const allNotes = [scale.ding, ...scale.notes.map(n => n.note)];
  const midis = allNotes.map(noteToMidi);
  const pitchMin = Math.min(...midis);
  const pitchMax = Math.max(...midis);

  return { layout, pitchMin, pitchMax, bottomDings, drop };
}

export function getNoteRadius(note, isDing, scaleCtx) {
  if (isDing) return DING_R;
  if (scaleCtx.bottomDings.has(note)) return BOTTOM_DING_R;
  const midi = noteToMidi(note);
  const t = (midi - scaleCtx.pitchMin) / (scaleCtx.pitchMax - scaleCtx.pitchMin || 1);
  return Math.round(R_MAX - t * (R_MAX - R_MIN));
}

// ── COLOR PALETTE ────────────────────────────────────────
export const P = {
  shell:"#d4d8df",shellS:"#b8bec8",top:"#c5cbd5",topS:"#a8b0bc",
  note:"#eaecf0",noteS:"#b0b6c0",txt:"#5a6270",num:"#8890a0",
  hi:"#3b7dd8",hiGlow:"#5a9cf0",hiTxt:"#fff",hiS:"#2a5faa",
  hiRoot:"#6ba3e8",hiRootS:"#4a80c0",hiRootGlow:"#8bbaf0",
  ding:"#dde0e6",dingS:"#a8adb8",bg:"#f5f6f8",title:"#2c3340",sub:"#6b7585",
};

// ── SVG RENDERING ───────────────────────────────────────
export function buildSVG(scale, ctx, chordName, options = {}) {
  const W = 620, H = 690;
  const interactive = options.interactive || false;
  const chords = { ...scale.chords, "None": [] };
  const hlSet = new Set(chords[chordName] || []);
  const rootMatch = chordName ? chordName.match(/^([A-G][#b]?)/) : null;
  const rootPitch = rootMatch ? rootMatch[1] : null;
  const title = chordName && chordName !== "None" ? chordName + " Chord" : scale.name;
  const subtitle = scale.name + " \u2014 " + scale.manufacturer;
  const shell = scale.shellDimensions;

  let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">`;
  svg += `<rect width="${W}" height="${H}" fill="${P.bg}" rx="12"/>`;
  svg += `<ellipse cx="${CX}" cy="${CY}" rx="${shell.outer.rx}" ry="${shell.outer.ry}" fill="${P.shell}" stroke="${P.shellS}" stroke-width="1.5"/>`;
  svg += `<ellipse cx="${CX}" cy="${CY}" rx="${shell.inner.rx}" ry="${shell.inner.ry}" fill="${P.top}" stroke="${P.topS}" stroke-width="1.2"/>`;

  const noteEntries = [
    ...scale.notes.map(n => ({ note: n.note, num: n.num, isDing: false })),
    { note: scale.ding, num: null, isDing: true },
  ];

  for (const n of noteEntries) {
    const key = n.isDing ? n.note + "_ding" : n.note + "_" + n.num;
    const p = ctx.layout[key];
    if (!p) continue;
    const r = getNoteRadius(n.note, n.isDing, ctx);
    const hit = hlSet.has(n.note);
    const notePitch = n.note.replace(/\d+$/, "");
    const isRoot = hit && rootPitch && notePitch === rootPitch;
    const fill = hit ? (isRoot ? P.hiRoot : P.hi) : n.isDing ? P.ding : P.note;
    const stroke = hit ? (isRoot ? P.hiRootS : P.hiS) : n.isDing ? P.dingS : P.noteS;
    const sw = hit ? 2 : 1.2;
    const txtC = hit ? P.hiTxt : P.txt;
    const numC = hit ? "rgba(255,255,255,0.7)" : P.num;
    const nfs = Math.max(11.3, r * 0.42);
    const nmfs = Math.max(12, r * 0.32);
    const gap = r * 0.30;
    const noteLabel = n.isDing ? scale.ding : n.note;
    const numLabel = n.isDing ? "D" : n.num;
    const dataAttr = interactive ? ` class="note-playable" data-note="${n.note}" style="cursor:pointer"` : "";

    if (hit) {
      svg += `<circle cx="${p.x}" cy="${p.y}" r="${r+4}" fill="none" stroke="${isRoot ? P.hiRootGlow : P.hiGlow}" stroke-width="2" opacity="0.45"/>`;
    }
    svg += `<circle cx="${p.x}" cy="${p.y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dataAttr}/>`;
    svg += `<text x="${p.x}" y="${p.y - gap*0.5}" text-anchor="middle" dominant-baseline="central" fill="${txtC}" font-size="${nfs}" font-family="Georgia,Palatino,serif" font-weight="${hit?700:500}"${interactive ? ` class="note-playable" data-note="${n.note}" style="cursor:pointer;pointer-events:none"` : ""}>${noteLabel}</text>`;
    svg += `<text x="${p.x}" y="${p.y + gap*1.2}" text-anchor="middle" dominant-baseline="central" fill="${numC}" font-size="${nmfs}" font-family="Georgia,Palatino,serif" font-weight="400"${interactive ? ` style="pointer-events:none"` : ""}>${numLabel}</text>`;
  }

  svg += `<text x="${CX}" y="${H-44}" text-anchor="middle" fill="${P.title}" font-size="20" font-family="Georgia,Palatino,serif" font-weight="700" letter-spacing="0.5">${title}</text>`;
  svg += `<text x="${CX}" y="${H-22}" text-anchor="middle" fill="${P.sub}" font-size="12" font-family="Georgia,Palatino,serif">${subtitle}</text>`;
  svg += `</svg>`;
  return svg;
}
