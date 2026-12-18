import fs from 'node:fs';
import path from 'node:path';
import * as ToneMidiNamespace from '@tonejs/midi';
import { nanoid } from 'nanoid';
import {
  MIDI_TO_DRUM_PIECE,
  type AIProviderConfig,
  type DrumHit,
  type DrumPiece,
  type DrumScoreJSON,
  type SectionMarker,
} from '@kodo/shared';
import { TEMP_DIR } from '../config.js';
import {
  callAICompletion,
  extractJsonObject,
  isLLMConfigured,
  type VisionImageInput,
} from './aiDirector.js';

interface MidiCtor {
  new (data?: ArrayLike<number> | ArrayBuffer): {
    name: string;
    header: {
      ppq: number;
      tempos: Array<{ bpm: number; ticks: number }>;
      timeSignatures: Array<{ timeSignature: [number, number]; ticks: number }>;
    };
    tracks: Array<{
      name: string;
      channel: number;
      instrument?: { family?: string; name?: string; percussion?: boolean };
      notes: Array<{
        midi: number;
        ticks: number;
        durationTicks: number;
        velocity: number;
      }>;
    }>;
  };
}

function getMidiCtor(): MidiCtor {
  const ns = ToneMidiNamespace as unknown as {
    Midi?: MidiCtor;
    default?: { Midi?: MidiCtor };
  };
  const ctor = ns.Midi ?? ns.default?.Midi;
  if (!ctor) {
    throw new Error('Failed to load Midi constructor from @tonejs/midi');
  }
  return ctor;
}

export interface ScoreMetaOverrides {
  title?: string;
  artist?: string;
  animeOrGame?: string;
  bpm?: number;
}

const VALID_PIECES = new Set<DrumPiece>([
  'kick',
  'snare',
  'hihat_closed',
  'hihat_open',
  'hihat_pedal',
  'tom_high',
  'tom_mid',
  'tom_floor',
  'crash_1',
  'crash_2',
  'ride',
  'ride_bell',
]);

function quantize16th(beatZeroBased: number): number {
  return Math.round(beatZeroBased * 4) / 4;
}

function buildAutoSections(totalMeasures: number, hits: DrumHit[]): SectionMarker[] {
  const safeTotal = Math.max(4, totalMeasures);
  if (safeTotal <= 8) {
    return [
      {
        id: 'sec-1',
        label: '主段 GROOVE',
        startMeasure: 1,
        endMeasure: safeTotal,
        energy: 0.8,
        moodTag: 'groove',
      },
    ];
  }

  // Compute hit density per measure to detect high-energy chorus
  const measureEnergy = new Map<number, number>();
  for (const hit of hits) {
    const weight =
      hit.piece === 'crash_1' || hit.piece === 'crash_2'
        ? 2.2
        : hit.piece === 'kick' || hit.piece === 'snare'
          ? 1.2
          : 0.7;
    measureEnergy.set(hit.measure, (measureEnergy.get(hit.measure) ?? 0) + weight * hit.velocity);
  }

  const chunk = Math.max(4, Math.min(8, Math.round(safeTotal / 4)));
  const sections: SectionMarker[] = [];
  let cursor = 1;
  let idx = 0;

  while (cursor <= safeTotal) {
    const end = Math.min(safeTotal, cursor + chunk - 1);
    let sum = 0;
    for (let m = cursor; m <= end; m++) {
      sum += measureEnergy.get(m) ?? 0;
    }
    const avg = sum / Math.max(1, end - cursor + 1);
    sections.push({
      id: `sec-${idx + 1}`,
      label: idx === 0 ? '前奏 INTRO' : `段落 ${idx + 1}`,
      startMeasure: cursor,
      endMeasure: end,
      energy: avg, // normalized below
      moodTag: idx === 0 ? 'calm_build' : 'groove',
    });
    cursor = end + 1;
    idx += 1;
  }

  const maxRaw = Math.max(1, ...sections.map((s) => s.energy));
  let peakIdx = 0;
  let peakVal = -1;
  for (let i = 0; i < sections.length; i++) {
    const norm = Math.max(0.45, Math.min(1.0, 0.45 + (sections[i].energy / maxRaw) * 0.55));
    sections[i].energy = Number(norm.toFixed(2));
    if (sections[i].energy > peakVal) {
      peakVal = sections[i].energy;
      peakIdx = i;
    }
  }

  for (let i = 0; i < sections.length; i++) {
    if (i === peakIdx && sections.length > 1) {
      sections[i].label = '副歌 CHORUS';
      sections[i].energy = Math.max(0.95, sections[i].energy);
      sections[i].moodTag = 'explosive_chorus';
    } else if (i === 0) {
      sections[i].label = '前奏 INTRO';
      sections[i].moodTag = 'calm_build';
    } else if (i === sections.length - 1 && sections.length >= 4) {
      sections[i].label = '尾声 OUTRO';
      sections[i].moodTag = 'outro';
    } else {
      sections[i].label = `主歌 VERSE ${i}`;
      sections[i].moodTag = 'groove';
    }
  }

  return sections;
}

function dedupeAndSortHits(hits: DrumHit[]): DrumHit[] {
  const best = new Map<string, DrumHit>();
  for (const hit of hits) {
    const key = `${hit.measure}:${hit.beat.toFixed(2)}:${hit.piece}`;
    const prev = best.get(key);
    if (!prev || hit.velocity > prev.velocity) {
      best.set(key, hit);
    }
  }
  return Array.from(best.values()).sort(
    (a, b) => a.measure - b.measure || a.beat - b.beat || a.piece.localeCompare(b.piece)
  );
}

export function createStarterTemplateScore(
  meta: ScoreMetaOverrides & { totalMeasures?: number } = {}
): DrumScoreJSON {
  const totalMeasures = Math.max(8, meta.totalMeasures ?? 16);
  const hits: DrumHit[] = [];
  let counter = 0;

  const pushHit = (
    measure: number,
    beat: number,
    piece: DrumPiece,
    velocity = 0.85,
    articulation: DrumHit['articulation'] = 'normal'
  ) => {
    counter += 1;
    hits.push({
      id: `tpl-${counter}`,
      measure,
      beat,
      piece,
      velocity,
      articulation,
      durationBeats: 0.5,
    });
  };

  for (let m = 1; m <= totalMeasures; m++) {
    const isChorus = m > Math.floor(totalMeasures / 2);
    const isPhraseStart = m === 1 || m === 5 || m === 9 || m === 13;

    for (let step = 0; step < 8; step++) {
      const b = 1 + step * 0.5;
      if (isPhraseStart && step === 0) {
        pushHit(m, b, 'crash_1', 0.96, 'accent');
      } else if (m === totalMeasures && step >= 6) {
        continue;
      } else {
        pushHit(
          m,
          b,
          isChorus ? 'hihat_open' : 'hihat_closed',
          step % 2 === 0 ? 0.8 : 0.66,
          isChorus ? 'open' : 'closed'
        );
      }
    }

    pushHit(m, 1, 'kick', 0.92, 'accent');
    pushHit(m, 2, 'snare', 0.92, 'accent');
    pushHit(m, 2.5, 'kick', 0.84, 'normal');
    pushHit(m, 3, 'kick', 0.88, 'normal');

    if (m === totalMeasures || m === Math.floor(totalMeasures / 2)) {
      pushHit(m, 4, 'snare', 0.92, 'accent');
      pushHit(m, 4.25, 'tom_high', 0.88, 'normal');
      pushHit(m, 4.5, 'tom_mid', 0.9, 'normal');
      pushHit(m, 4.75, 'tom_floor', 0.95, 'accent');
    } else {
      pushHit(m, 4, 'snare', 0.94, 'accent');
    }
  }

  return {
    version: '1.0',
    meta: {
      title: meta.title?.trim() || '新建鼓谱工程',
      artist: meta.artist?.trim() || 'Unknown Artist',
      animeOrGame: meta.animeOrGame?.trim() || 'Anime Rock',
      bpm: Math.max(40, Math.min(260, Math.round(meta.bpm || 132))),
      timeSignature: [4, 4],
      totalMeasures,
    },
    audio: {
      startOffsetSec: 0,
      warpMarkers: [],
      mix: {
        originalGain: 0.9,
        synthDrumGain: 0.95,
        clickGain: 0,
      },
    },
    sections: [
      {
        id: 'sec-verse',
        label: '主歌 VERSE',
        startMeasure: 1,
        endMeasure: Math.floor(totalMeasures / 2),
        energy: 0.72,
        moodTag: 'groove',
      },
      {
        id: 'sec-chorus',
        label: '副歌 CHORUS',
        startMeasure: Math.floor(totalMeasures / 2) + 1,
        endMeasure: totalMeasures,
        energy: 0.98,
        moodTag: 'explosive_chorus',
      },
    ],
    hits,
  };
}

/**
 * Parse a standard MIDI (.mid / .midi) buffer into DrumScoreJSON
 */
export function parseMidiBuffer(
  buffer: Buffer,
  overrides: ScoreMetaOverrides = {}
): DrumScoreJSON {
  const Midi = getMidiCtor();
  const midi = new Midi(buffer);

  const ppq = midi.header.ppq || 480;
  const rawBpm = midi.header.tempos[0]?.bpm || 120;
  const bpm = Math.max(40, Math.min(260, Math.round(overrides.bpm || rawBpm)));

  const ts = midi.header.timeSignatures[0]?.timeSignature;
  const timeSignature: [number, number] =
    ts && ts.length === 2 && ts[0] > 0 && ts[1] > 0 ? [ts[0], ts[1]] : [4, 4];
  const beatsPerMeasure = timeSignature[0] * (4 / timeSignature[1]);

  // Select channel 10 (index 9) or explicitly named percussion tracks
  let drumTracks = midi.tracks.filter(
    (t) =>
      t.channel === 9 ||
      t.instrument?.percussion === true ||
      /drum|perc|kit|rhythm/i.test(`${t.name} ${t.instrument?.family ?? ''} ${t.instrument?.name ?? ''}`)
  );

  // Fallback: pick tracks that contain notes in the GM percussion range
  if (drumTracks.length === 0) {
    drumTracks = midi.tracks.filter((t) => {
      if (t.notes.length === 0) return false;
      const mappedCount = t.notes.filter((n) => MIDI_TO_DRUM_PIECE[n.midi] !== undefined).length;
      return mappedCount / t.notes.length >= 0.4;
    });
  }

  if (drumTracks.length === 0) {
    drumTracks = midi.tracks;
  }

  const hits: DrumHit[] = [];
  let maxMeasure = 4;
  let counter = 0;

  for (const track of drumTracks) {
    for (const note of track.notes) {
      const piece = MIDI_TO_DRUM_PIECE[note.midi];
      if (!piece) continue;

      const exactQuarterBeat = note.ticks / ppq;
      const quantizedGlobalBeat = Math.max(0, quantize16th(exactQuarterBeat));
      const measure = Math.floor(quantizedGlobalBeat / beatsPerMeasure) + 1;
      const beatInMeasure = Number((quantizedGlobalBeat - (measure - 1) * beatsPerMeasure + 1).toFixed(2));

      if (measure > maxMeasure) maxMeasure = measure;

      const vel = Math.max(0.15, Math.min(1.0, Number((note.velocity || 0.8).toFixed(2))));
      let articulation: DrumHit['articulation'] = 'normal';
      if (piece === 'hihat_open') articulation = 'open';
      else if (piece === 'hihat_closed') articulation = 'closed';
      else if (vel >= 0.88) articulation = 'accent';
      else if (vel <= 0.35) articulation = 'ghost';

      const durBeats = Math.max(0.25, Math.min(2, quantize16th(note.durationTicks / ppq) || 0.25));

      counter += 1;
      hits.push({
        id: `mid-${counter}`,
        measure,
        beat: beatInMeasure,
        piece,
        velocity: vel,
        articulation,
        durationBeats: durBeats,
      });
    }
  }

  const dedupedHits = dedupeAndSortHits(hits);
  const totalMeasures = Math.max(4, maxMeasure);

  return {
    version: '1.0',
    meta: {
      title: overrides.title?.trim() || midi.name?.trim() || 'MIDI Drum Import',
      artist: overrides.artist?.trim() || 'Unknown Artist',
      animeOrGame: overrides.animeOrGame?.trim() || 'Anime / Game',
      bpm,
      timeSignature,
      totalMeasures,
    },
    audio: {
      startOffsetSec: 0,
      warpMarkers: [],
      mix: {
        originalGain: 0.9,
        synthDrumGain: 0.95,
        clickGain: 0,
      },
    },
    sections: buildAutoSections(totalMeasures, dedupedHits),
    hits: dedupedHits,
  };
}

function mapXmlDrumPiece(
  displayStep: string,
  displayOctave: number,
  instrumentName: string,
  notehead: string
): DrumPiece {
  const inst = instrumentName.toLowerCase();
  if (/kick|bass\s*drum|\bbd\b/.test(inst)) return 'kick';
  if (/snare|rim|\bsd\b/.test(inst)) return 'snare';
  if (/open.*hi-?hat|hi-?hat.*open/.test(inst)) return 'hihat_open';
  if (/pedal.*hi-?hat|hi-?hat.*pedal/.test(inst)) return 'hihat_pedal';
  if (/hi-?hat|hh/.test(inst)) return notehead === 'circle-x' ? 'hihat_open' : 'hihat_closed';
  if (/crash.*2|china|splash/.test(inst)) return 'crash_2';
  if (/crash/.test(inst)) return 'crash_1';
  if (/ride.*bell|bell/.test(inst)) return 'ride_bell';
  if (/ride/.test(inst)) return 'ride';
  if (/floor.*tom|low.*tom|\bft\b/.test(inst)) return 'tom_floor';
  if (/high.*tom|hi.*tom|\bht\b/.test(inst)) return 'tom_high';
  if (/mid.*tom|tom/.test(inst)) return 'tom_mid';

  // Fallback by standard percussion clef display-step + display-octave
  const key = `${displayStep.toUpperCase()}${displayOctave}`;
  switch (key) {
    case 'F4':
    case 'E4':
      return 'kick';
    case 'D4':
      return 'hihat_pedal';
    case 'A4':
    case 'G4':
      return 'tom_floor';
    case 'C5':
    case 'B4':
      return 'snare';
    case 'D5':
      return 'tom_mid';
    case 'E5':
      return 'tom_high';
    case 'F5':
      return notehead === 'diamond' ? 'ride_bell' : notehead === 'x' ? 'ride' : 'tom_high';
    case 'G5':
      return notehead === 'circle-x' ? 'hihat_open' : 'hihat_closed';
    case 'A5':
      return 'crash_1';
    case 'B5':
    case 'C6':
      return 'crash_2';
    default:
      return notehead === 'x' ? 'hihat_closed' : 'snare';
  }
}

/**
 * Lightweight regex/tag-based MusicXML percussion parser -> DrumScoreJSON
 */
export function parseMusicXmlText(
  xmlText: string,
  overrides: ScoreMetaOverrides = {}
): DrumScoreJSON {
  const titleMatch =
    xmlText.match(/<movement-title[^>]*>([^<]+)<\/movement-title>/i) ||
    xmlText.match(/<work-title[^>]*>([^<]+)<\/work-title>/i);
  const artistMatch = xmlText.match(
    /<creator[^>]*type=["']composer["'][^>]*>([^<]+)<\/creator>/i
  );

  // Extract score-instrument id -> name map
  const instMap = new Map<string, string>();
  const instRegex = /<score-instrument\s+id=["']([^"']+)["'][^>]*>([\s\S]*?)<\/score-instrument>/gi;
  let instMatch: RegExpExecArray | null;
  while ((instMatch = instRegex.exec(xmlText)) !== null) {
    const id = instMatch[1];
    const nameMatch = instMatch[2].match(/<instrument-name[^>]*>([^<]+)<\/instrument-name>/i);
    if (nameMatch) {
      instMap.set(id, nameMatch[1].trim());
    }
  }

  // Tempo
  const soundTempo = xmlText.match(/<sound[^>]*tempo=["']([0-9.]+)["']/i);
  const perMinute = xmlText.match(/<per-minute[^>]*>([0-9.]+)<\/per-minute>/i);
  const detectedBpm = Number(soundTempo?.[1] || perMinute?.[1] || 120);
  const bpm = Math.max(40, Math.min(260, Math.round(overrides.bpm || detectedBpm || 120)));

  // Time signature
  const beatsMatch = xmlText.match(/<time[^>]*>[\s\S]*?<beats>(\d+)<\/beats>[\s\S]*?<beat-type>(\d+)<\/beat-type>/i);
  const timeSignature: [number, number] = beatsMatch
    ? [Number(beatsMatch[1]) || 4, Number(beatsMatch[2]) || 4]
    : [4, 4];

  let divisions = 4;
  const hits: DrumHit[] = [];
  let measureCount = 0;
  let counter = 0;

  const measureRegex = /<measure\b([^>]*)>([\s\S]*?)<\/measure>/gi;
  let mMatch: RegExpExecArray | null;
  while ((mMatch = measureRegex.exec(xmlText)) !== null) {
    measureCount += 1;
    const attrStr = mMatch[1];
    const body = mMatch[2];
    const numAttr = attrStr.match(/number=["'](\d+)["']/i);
    const measureNum = numAttr ? Number(numAttr[1]) : measureCount;

    const divMatch = body.match(/<divisions>(\d+)<\/divisions>/i);
    if (divMatch) {
      divisions = Math.max(1, Number(divMatch[1]));
    }

    let cursorDivs = 0;
    let lastNoteStartDivs = 0;

    const eventRegex = /<(note|backup|forward)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let evMatch: RegExpExecArray | null;
    while ((evMatch = eventRegex.exec(body)) !== null) {
      const tag = evMatch[1].toLowerCase();
      const evBody = evMatch[2];
      const durMatch = evBody.match(/<duration>(\d+)<\/duration>/i);
      const dur = durMatch ? Number(durMatch[1]) : 0;

      if (tag === 'backup') {
        cursorDivs = Math.max(0, cursorDivs - dur);
        continue;
      }
      if (tag === 'forward') {
        cursorDivs += dur;
        continue;
      }

      const isChord = /<chord\s*\/>/i.test(evBody);
      const isRest = /<rest\b/i.test(evBody);
      const noteStartDivs = isChord ? lastNoteStartDivs : cursorDivs;

      if (!isChord) {
        lastNoteStartDivs = cursorDivs;
        cursorDivs += dur;
      }

      if (isRest) continue;

      const stepMatch =
        evBody.match(/<display-step>([A-G])<\/display-step>/i) ||
        evBody.match(/<step>([A-G])<\/step>/i);
      const octMatch =
        evBody.match(/<display-octave>(\d)<\/display-octave>/i) ||
        evBody.match(/<octave>(\d)<\/octave>/i);
      const instRef = evBody.match(/<instrument\s+id=["']([^"']+)["']/i);
      const headMatch = evBody.match(/<notehead[^>]*>([^<]+)<\/notehead>/i);

      const displayStep = stepMatch?.[1] ?? 'C';
      const displayOctave = octMatch ? Number(octMatch[1]) : 5;
      const instName = instRef ? instMap.get(instRef[1]) ?? instRef[1] : '';
      const notehead = headMatch?.[1]?.trim().toLowerCase() ?? 'normal';

      const piece = mapXmlDrumPiece(displayStep, displayOctave, instName, notehead);
      const beatZeroBased = quantize16th(noteStartDivs / divisions);
      const beat = Number((beatZeroBased + 1).toFixed(2));
      const isAccent = /<accent\b/i.test(evBody);
      const velocity = isAccent ? 0.95 : 0.82;

      counter += 1;
      hits.push({
        id: `xml-${counter}`,
        measure: measureNum,
        beat,
        piece,
        velocity,
        articulation: isAccent ? 'accent' : piece === 'hihat_open' ? 'open' : 'normal',
        durationBeats: Math.max(0.25, quantize16th(dur / divisions) || 0.25),
      });
    }
  }

  const dedupedHits = dedupeAndSortHits(hits);
  const totalMeasures = Math.max(4, measureCount);

  return {
    version: '1.0',
    meta: {
      title: overrides.title?.trim() || titleMatch?.[1]?.trim() || 'MusicXML Drum Import',
      artist: overrides.artist?.trim() || artistMatch?.[1]?.trim() || 'Unknown Artist',
      animeOrGame: overrides.animeOrGame?.trim() || 'Anime / Game',
      bpm,
      timeSignature,
      totalMeasures,
    },
    audio: {
      startOffsetSec: 0,
      warpMarkers: [],
      mix: {
        originalGain: 0.9,
        synthDrumGain: 0.95,
        clickGain: 0,
      },
    },
    sections: buildAutoSections(totalMeasures, dedupedHits),
    hits: dedupedHits,
  };
}

export interface SheetPreprocessResult {
  usedWorker: boolean;
  pages: string[];
  systemSlices: string[];
  removedWatermark?: boolean;
  croppedSidebar?: boolean;
}

export interface SheetParseResult {
  score: DrumScoreJSON;
  usedVision: boolean;
  preprocessing: SheetPreprocessResult;
  notice?: string;
}

async function tryPythonSheetPreprocess(
  filePath: string,
  audioWorkerUrl: string
): Promise<SheetPreprocessResult> {
  const outDir = path.join(TEMP_DIR, `sheet-${nanoid(6)}`);
  fs.mkdirSync(outDir, { recursive: true });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);

  try {
    const res = await fetch(`${audioWorkerUrl.replace(/\/+$/, '')}/preprocess-sheet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filePath, outputDir: outDir }),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { usedWorker: false, pages: [], systemSlices: [] };
    }
    const data = (await res.json()) as {
      pages?: string[];
      systemSlices?: string[];
      removedWatermark?: boolean;
      croppedSidebar?: boolean;
    };
    return {
      usedWorker: true,
      pages: Array.isArray(data.pages) ? data.pages.filter((p) => fs.existsSync(p)) : [],
      systemSlices: Array.isArray(data.systemSlices)
        ? data.systemSlices.filter((p) => fs.existsSync(p))
        : [],
      removedWatermark: Boolean(data.removedWatermark),
      croppedSidebar: Boolean(data.croppedSidebar),
    };
  } catch {
    return { usedWorker: false, pages: [], systemSlices: [] };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Full PDF / Image Drum Sheet Pipeline:
 * 1. Calls Python worker `/preprocess-sheet` if reachable (removes watermarks & sidebars, slices staff rows)
 * 2. Sends cleaned PNG(s) to Vision LLM if API key/Ollama is configured
 * 3. Falls back gracefully to an editable template score preserving the uploaded sheet asset
 */
export async function parseSheetImageOrPdf(opts: {
  filePath: string;
  originalFilename: string;
  mimeType: string;
  assetUrl: string;
  overrides: ScoreMetaOverrides;
  aiConfig: AIProviderConfig;
}): Promise<SheetParseResult> {
  const preprocessing = await tryPythonSheetPreprocess(
    opts.filePath,
    opts.aiConfig.audioWorkerUrl || 'http://127.0.0.1:3081'
  );

  // Pick candidate PNG/image files to send to Vision LLM
  const candidateImages: Array<{ path: string; mimeType: string }> = [];
  if (preprocessing.systemSlices.length > 0) {
    for (const p of preprocessing.systemSlices.slice(0, 6)) {
      candidateImages.push({ path: p, mimeType: 'image/png' });
    }
  } else if (preprocessing.pages.length > 0) {
    for (const p of preprocessing.pages.slice(0, 3)) {
      candidateImages.push({ path: p, mimeType: 'image/png' });
    }
  } else if (
    /^image\/(png|jpeg|jpg|webp)$/i.test(opts.mimeType) ||
    /\.(png|jpe?g|webp)$/i.test(opts.originalFilename)
  ) {
    const inferredMime = opts.mimeType.startsWith('image/') ? opts.mimeType : 'image/png';
    candidateImages.push({ path: opts.filePath, mimeType: inferredMime });
  }

  const fallbackBase = createStarterTemplateScore({
    title:
      opts.overrides.title ||
      path.basename(opts.originalFilename, path.extname(opts.originalFilename)),
    artist: opts.overrides.artist,
    animeOrGame: opts.overrides.animeOrGame,
    bpm: opts.overrides.bpm,
    totalMeasures: 16,
  });

  if (!isLLMConfigured(opts.aiConfig)) {
    return {
      score: fallbackBase,
      usedVision: false,
      preprocessing,
      notice:
        `已保留原始鼓谱文件 (${opts.assetUrl}) 并创建可直接编辑的鼓谱模板。` +
        `在右上角「AI 设置」中配置 Vision LLM API Key（OpenAI / Gemini / Claude / Ollama）后，即可自动视觉识别 PDF/图片谱面音符。`,
    };
  }

  if (candidateImages.length === 0) {
    return {
      score: fallbackBase,
      usedVision: false,
      preprocessing,
      notice:
        `检测到 PDF 鼓谱，但本地 Python 预处理服务 (${opts.aiConfig.audioWorkerUrl}) 当前未启动，无法将 PDF 转为高清切片图；已创建可编辑模板。启动 Python Worker 后可自动去水印并视觉识谱。`,
    };
  }

  const visionImages: VisionImageInput[] = candidateImages.map((img) => ({
    mimeType: img.mimeType,
    base64: fs.readFileSync(img.path).toString('base64'),
  }));

  const systemPrompt = `You are a precision drum sheet optical music recognition (OMR) expert.
Inspect the provided drum notation images and extract every measure and drum hit into strict JSON.
Allowed drum pieces ONLY: "kick", "snare", "hihat_closed", "hihat_open", "hihat_pedal", "tom_high", "tom_mid", "tom_floor", "crash_1", "crash_2", "ride", "ride_bell".
Beats are 1-based in 4/4 (1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75, 4, 4.25, 4.5, 4.75).
Return ONLY valid JSON:
{
  "title": "...",
  "bpm": 140,
  "timeSignature": [4, 4],
  "totalMeasures": 16,
  "hits": [
    { "measure": 1, "beat": 1, "piece": "crash_1", "velocity": 0.95, "articulation": "accent" },
    { "measure": 1, "beat": 1, "piece": "kick", "velocity": 0.95, "articulation": "accent" }
  ]
}`;

  const userPrompt = `Extract the drum score from these sheet images.
Metadata hints: Title="${opts.overrides.title || opts.originalFilename}", Artist="${opts.overrides.artist || ''}", Anime/Game="${opts.overrides.animeOrGame || ''}", BPM hint=${opts.overrides.bpm || 'auto-detect'}.
Be faithful to visible kicks, snares, hi-hats, toms, crashes, and rides.`;

  try {
    const raw = await callAICompletion(opts.aiConfig, {
      systemPrompt,
      userPrompt,
      model: opts.aiConfig.visionModel || opts.aiConfig.directorModel,
      jsonMode: true,
      images: visionImages,
      timeoutMs: 90_000,
    });

    const parsed = extractJsonObject(raw);
    const rawHits = Array.isArray(parsed.hits) ? parsed.hits : [];
    const hits: DrumHit[] = [];
    let maxM = 4;

    rawHits.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const obj = item as Record<string, unknown>;
      const piece = String(obj.piece || '').trim() as DrumPiece;
      if (!VALID_PIECES.has(piece)) return;
      const measure = Math.max(1, Math.round(Number(obj.measure) || 1));
      const beat = Math.max(1, Number((Math.round(((Number(obj.beat) || 1) - 1) * 4) / 4 + 1).toFixed(2)));
      const velocity = Math.max(0.2, Math.min(1.0, Number(obj.velocity) || 0.85));
      if (measure > maxM) maxM = measure;
      hits.push({
        id: `vis-${idx + 1}`,
        measure,
        beat,
        piece,
        velocity,
        articulation:
          obj.articulation === 'accent' ||
          obj.articulation === 'ghost' ||
          obj.articulation === 'open' ||
          obj.articulation === 'closed'
            ? obj.articulation
            : piece === 'hihat_open'
              ? 'open'
              : 'normal',
        durationBeats: 0.5,
      });
    });

    if (hits.length === 0) {
      return {
        score: fallbackBase,
        usedVision: true,
        preprocessing,
        notice: 'Vision LLM 返回的鼓点为空，已自动回退到可编辑模板鼓谱。',
      };
    }

    const deduped = dedupeAndSortHits(hits);
    const totalMeasures = Math.max(maxM, Number(parsed.totalMeasures) || maxM);
    const bpm = Math.max(
      40,
      Math.min(260, Math.round(opts.overrides.bpm || Number(parsed.bpm) || 132))
    );

    const score: DrumScoreJSON = {
      version: '1.0',
      meta: {
        title:
          opts.overrides.title?.trim() ||
          (typeof parsed.title === 'string' && parsed.title.trim()) ||
          fallbackBase.meta.title,
        artist: opts.overrides.artist?.trim() || 'Unknown Artist',
        animeOrGame: opts.overrides.animeOrGame?.trim() || 'Anime / Game',
        bpm,
        timeSignature:
          Array.isArray(parsed.timeSignature) && parsed.timeSignature.length === 2
            ? [Number(parsed.timeSignature[0]) || 4, Number(parsed.timeSignature[1]) || 4]
            : [4, 4],
        totalMeasures,
      },
      audio: {
        startOffsetSec: 0,
        warpMarkers: [],
        mix: {
          originalGain: 0.9,
          synthDrumGain: 0.95,
          clickGain: 0,
        },
      },
      sections: buildAutoSections(totalMeasures, deduped),
      hits: deduped,
    };

    return {
      score,
      usedVision: true,
      preprocessing,
      notice: `Vision OMR 成功提取 ${deduped.length} 个鼓点，共 ${totalMeasures} 小节。`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      score: fallbackBase,
      usedVision: false,
      preprocessing,
      notice: `Vision 识谱调用失败（${msg}），已保留鼓谱资产并创建可编辑模板。`,
    };
  }
}
