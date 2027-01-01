import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  computeTimedHits,
  getBeatsPerMeasure,
  getScoreDurationSec,
  globalBeatToTimeSec,
  type DrumPiece,
  type DrumScoreJSON,
} from '@kodo/shared';

const execFileAsync = promisify(execFile);

const SAMPLE_RATE = 44100;
const CHANNELS = 2;

// Deterministic PRNG so rendered drum audio is 100% reproducible
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 0xffffffff) * 2 - 1;
  };
}

interface StereoBuffer {
  left: Float32Array;
  right: Float32Array;
}

function mixVoice(
  dstL: Float32Array,
  dstR: Float32Array,
  voice: Float32Array,
  startSample: number,
  gain: number,
  pan: number // -1 (left) to +1 (right)
): void {
  const angle = ((pan + 1) * Math.PI) / 4;
  const gainL = gain * Math.cos(angle);
  const gainR = gain * Math.sin(angle);
  const len = voice.length;
  const maxLen = dstL.length;

  for (let i = 0; i < len; i++) {
    const idx = startSample + i;
    if (idx < 0) continue;
    if (idx >= maxLen) break;
    const s = voice[i];
    dstL[idx] += s * gainL;
    dstR[idx] += s * gainR;
  }
}

function synthKick(vel: number): Float32Array {
  const dur = 0.42;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  const rand = createRng(101);
  let phase = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    // Punchy pitch sweep: 158 Hz -> 46 Hz
    const freq = 46 + 112 * Math.exp(-t * 36);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const bodyEnv = Math.exp(-t * 8.5) * (1 - Math.exp(-t * 900));
    const sub = Math.sin(phase) * bodyEnv;
    // Beater click transient in first 8ms
    const click =
      t < 0.012
        ? (Math.sin(2 * Math.PI * 2400 * t) * 0.45 + rand() * 0.25) *
          Math.exp(-t * 280)
        : 0;
    // Warm saturation punch
    const raw = (sub * 1.35 + click * 0.7) * vel;
    out[i] = Math.tanh(raw * 1.45) * 0.92;
  }
  return out;
}

function synthSnare(vel: number, accent: boolean): Float32Array {
  const dur = 0.34;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  const rand = createRng(202);
  let phase = 0;
  let hpPrev = 0;
  let lpPrev = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    // Resonant drum shell body
    const bodyFreq = 185 + 75 * Math.exp(-t * 48);
    phase += (2 * Math.PI * bodyFreq) / SAMPLE_RATE;
    const body = Math.sin(phase) * Math.exp(-t * 17) * 0.65;

    // Bandpass snare wires noise burst (crack + sizzle)
    const n = rand();
    hpPrev = 0.78 * hpPrev + 0.22 * n;
    const hp = n - hpPrev;
    lpPrev = 0.35 * lpPrev + 0.65 * hp;
    const noiseEnv = Math.exp(-t * (accent ? 13 : 16)) * (1 - Math.exp(-t * 1200));
    const wires = lpPrev * noiseEnv * (accent ? 1.15 : 0.95);

    const snap = t < 0.006 ? Math.sin(2 * Math.PI * 1650 * t) * Math.exp(-t * 400) * 0.45 : 0;
    out[i] = Math.tanh((body + wires + snap) * vel * 1.25) * 0.85;
  }
  return out;
}

function synthMetallicCymbal(
  vel: number,
  durSec: number,
  decayRate: number,
  baseFreqs: number[],
  noiseMix: number,
  seed: number,
  brightBell = false
): Float32Array {
  const len = Math.floor(SAMPLE_RATE * durSec);
  const out = new Float32Array(len);
  const rand = createRng(seed);
  let prev1 = 0;
  let prev2 = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    // Inharmonic square-like partials (classic TR/acoustic cymbal shimmer)
    let metal = 0;
    for (let k = 0; k < baseFreqs.length; k++) {
      const s = Math.sin(2 * Math.PI * baseFreqs[k] * t);
      metal += s > 0 ? 1 : -1;
    }
    metal /= baseFreqs.length;

    // 2nd-order high-pass filter on noise + metal
    const rawNoise = rand() * noiseMix + metal * (1 - noiseMix);
    const hp1 = rawNoise - prev1 * 0.86;
    prev1 = rawNoise;
    const hp2 = hp1 - prev2 * 0.78;
    prev2 = hp1;

    const attack = 1 - Math.exp(-t * 1600);
    const env = Math.exp(-t * decayRate) * attack;

    let bell = 0;
    if (brightBell) {
      bell =
        (Math.sin(2 * Math.PI * 2840 * t) * 0.45 +
          Math.sin(2 * Math.PI * 4320 * t) * 0.3) *
        Math.exp(-t * 7.5);
    }

    out[i] = Math.tanh((hp2 * 0.55 + bell) * env * vel * 1.1) * 0.65;
  }
  return out;
}

function synthTom(vel: number, startHz: number, endHz: number, decay: number): Float32Array {
  const dur = 0.55;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  const rand = createRng(Math.floor(startHz * 10));
  let phase = 0;

  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const freq = endHz + (startHz - endHz) * Math.exp(-t * 22);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.exp(-t * decay) * (1 - Math.exp(-t * 800));
    const overtone = Math.sin(phase * 1.52) * Math.exp(-t * (decay * 2.2)) * 0.25;
    const stick = t < 0.01 ? rand() * Math.exp(-t * 320) * 0.35 : 0;
    out[i] = Math.tanh((Math.sin(phase) * 0.9 + overtone + stick) * env * vel * 1.2) * 0.85;
  }
  return out;
}

function synthClick(accent: boolean): Float32Array {
  const dur = 0.045;
  const len = Math.floor(SAMPLE_RATE * dur);
  const out = new Float32Array(len);
  const freq = accent ? 1680 : 1120;
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    out[i] = Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 95) * (accent ? 0.65 : 0.42);
  }
  return out;
}

function piecePan(piece: DrumPiece): number {
  switch (piece) {
    case 'kick':
    case 'snare':
      return 0;
    case 'hihat_closed':
    case 'hihat_open':
    case 'hihat_pedal':
      return -0.35;
    case 'crash_1':
      return -0.52;
    case 'crash_2':
      return 0.52;
    case 'ride':
    case 'ride_bell':
      return 0.38;
    case 'tom_high':
      return -0.25;
    case 'tom_mid':
      return 0.05;
    case 'tom_floor':
      return 0.36;
  }
}

function synthesizePiece(
  piece: DrumPiece,
  vel: number,
  articulation?: string,
  maxDurOverrideSec?: number
): Float32Array {
  const accent = articulation === 'accent' || vel >= 0.9;
  const v = Math.max(0.12, Math.min(1.1, vel * (accent ? 1.08 : 1.0)));

  switch (piece) {
    case 'kick':
      return synthKick(v);
    case 'snare':
      return synthSnare(v, accent);
    case 'hihat_closed':
      return synthMetallicCymbal(v * 0.72, 0.08, 46, [310, 442, 540, 812, 1080, 1490], 0.62, 301);
    case 'hihat_pedal':
      return synthMetallicCymbal(v * 0.62, 0.09, 38, [295, 420, 520, 770, 1020], 0.68, 302);
    case 'hihat_open': {
      const dur = Math.max(0.08, Math.min(0.48, maxDurOverrideSec ?? 0.42));
      return synthMetallicCymbal(v * 0.82, dur, 7.5, [310, 442, 540, 812, 1080, 1490], 0.58, 303);
    }
    case 'crash_1':
      return synthMetallicCymbal(v * 0.95, 1.45, 2.7, [268, 396, 547, 782, 1130, 1620], 0.65, 401);
    case 'crash_2':
      return synthMetallicCymbal(v * 0.95, 1.35, 3.0, [294, 434, 598, 845, 1210, 1740], 0.65, 402);
    case 'ride':
      return synthMetallicCymbal(v * 0.78, 0.72, 4.8, [340, 515, 735, 1160, 1890], 0.45, 501);
    case 'ride_bell':
      return synthMetallicCymbal(v * 0.86, 0.78, 4.4, [410, 620, 910, 1420, 2150], 0.35, 502, true);
    case 'tom_high':
      return synthTom(v * 0.9, 190, 122, 9.5);
    case 'tom_mid':
      return synthTom(v * 0.92, 145, 92, 8.2);
    case 'tom_floor':
      return synthTom(v * 0.96, 102, 60, 6.8);
  }
}

function encodeWavStereo16(buf: StereoBuffer, sampleRate: number): Buffer {
  const numSamples = buf.left.length;
  const dataBytes = numSamples * CHANNELS * 2;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(CHANNELS, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * CHANNELS * 2, 28);
  header.writeUInt16LE(CHANNELS * 2, 32);
  header.writeUInt16LE(16, 34); // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(dataBytes, 40);

  const pcm = Buffer.allocUnsafe(dataBytes);
  let offset = 0;
  for (let i = 0; i < numSamples; i++) {
    // Soft master limiter for punchy loudness without digital harsh clipping
    const l = Math.tanh(buf.left[i] * 0.88);
    const r = Math.tanh(buf.right[i] * 0.88);
    pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(l * 32767))), offset);
    pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(r * 32767))), offset + 2);
    offset += 4;
  }

  return Buffer.concat([header, pcm]);
}

export interface SynthWavOptions {
  startSec?: number;
  durationSec?: number;
  synthGain?: number;
  clickGain?: number;
}

export function renderDrumScoreToWav(
  score: DrumScoreJSON,
  outputPath: string,
  options: SynthWavOptions = {}
): { durationSec: number; renderedHits: number } {
  const startSec = Math.max(0, options.startSec ?? 0);
  const fullDuration = getScoreDurationSec(score);
  const durationSec = Math.max(1, options.durationSec ?? fullDuration - startSec);
  const synthGain = options.synthGain ?? score.audio.mix.synthDrumGain ?? 0.95;
  const clickGain = options.clickGain ?? score.audio.mix.clickGain ?? 0;

  const totalSamples = Math.ceil(durationSec * SAMPLE_RATE);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  const timedHits = computeTimedHits(score);

  // Pre-collect closed hi-hat timestamps to choke open hi-hats naturally
  const chokeTimes = timedHits
    .filter((h) => h.piece === 'hihat_closed' || h.piece === 'hihat_pedal')
    .map((h) => h.timeSec);

  let renderedHits = 0;

  if (synthGain > 0.001) {
    for (const hit of timedHits) {
      const relSec = hit.timeSec - startSec;
      // Allow hits slightly before startSec (tail rings in) and up to durationSec
      if (relSec < -1.2 || relSec > durationSec) continue;

      let chokeDur: number | undefined;
      if (hit.piece === 'hihat_open') {
        const nextChoke = chokeTimes.find((t) => t > hit.timeSec + 0.02);
        if (nextChoke !== undefined) {
          chokeDur = Math.max(0.06, nextChoke - hit.timeSec);
        }
      }

      const voice = synthesizePiece(hit.piece, hit.velocity, hit.articulation, chokeDur);
      const startSample = Math.round(relSec * SAMPLE_RATE);
      mixVoice(left, right, voice, startSample, synthGain, piecePan(hit.piece));
      renderedHits += 1;
    }
  }

  if (clickGain > 0.001) {
    const beatsPerMeasure = getBeatsPerMeasure(score);
    const totalBeats = score.meta.totalMeasures * beatsPerMeasure;
    const accentClick = synthClick(true);
    const normalClick = synthClick(false);

    for (let b = 0; b < totalBeats; b++) {
      const tSec = globalBeatToTimeSec(b, score);
      const relSec = tSec - startSec;
      if (relSec < -0.05 || relSec > durationSec) continue;
      const isDownbeat = b % Math.max(1, Math.round(beatsPerMeasure)) === 0;
      const startSample = Math.round(relSec * SAMPLE_RATE);
      mixVoice(left, right, isDownbeat ? accentClick : normalClick, startSample, clickGain, 0);
    }
  }

  const wavBuffer = encodeWavStereo16({ left, right }, SAMPLE_RATE);
  fs.writeFileSync(outputPath, wavBuffer);

  return { durationSec, renderedHits };
}

export async function checkFfmpegAvailable(): Promise<{ available: boolean; version?: string }> {
  try {
    const { stdout } = await execFileAsync('ffmpeg', ['-version'], { timeout: 4000 });
    const firstLine = stdout.split(/\r?\n/)[0]?.trim();
    return { available: true, version: firstLine };
  } catch {
    return { available: false };
  }
}

export interface MuxAudioOptions {
  videoPath: string;
  outputPath: string;
  originalAudioPath?: string;
  synthWavPath?: string;
  startSec: number;
  durationSec: number;
  originalGain: number;
  synthGain: number;
}

// A full-length, unity-gain AAC recording already has exactly the mix
// requested by the editor. Preserve its encoded packets and priming metadata.
// Some local setups only provide ffmpeg, so probing is an optional fast path.
async function canCopyAAC(opts: MuxAudioOptions): Promise<boolean> {
  const input = opts.originalAudioPath;
  if (!input || !/\.m4a$/i.test(input) || opts.startSec !== 0 || opts.originalGain !== 1) return false;
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name,start_time,duration',
      '-of', 'json', input,
    ], { timeout: 6000, windowsHide: true });
    const stream = JSON.parse(stdout).streams?.[0];
    return stream?.codec_name === 'aac' && Math.abs(Number(stream.start_time)) < .001
      && Math.abs(Number(stream.duration) - opts.durationSec) < .001;
  } catch {
    return false;
  }
}

export async function muxAudioIntoVideo(opts: MuxAudioOptions): Promise<void> {
  const hasOriginal =
    Boolean(opts.originalAudioPath) &&
    fs.existsSync(opts.originalAudioPath!) &&
    opts.originalGain > 0.01;
  const hasSynth =
    Boolean(opts.synthWavPath) &&
    fs.existsSync(opts.synthWavPath!) &&
    opts.synthGain > 0.01;

  if (!hasOriginal && !hasSynth) {
    fs.copyFileSync(opts.videoPath, opts.outputPath);
    return;
  }

  const args: string[] = ['-y', '-i', opts.videoPath];

  if (hasOriginal && !hasSynth && await canCopyAAC(opts)) {
    // The video track is already frame-limited. -shortest can discard its
    // last reordered H.264 pictures when the final audio packet ends mid-frame.
    args.push('-i', opts.originalAudioPath!, '-map', '0:v:0', '-map', '1:a:0',
      '-map_metadata', '-1', '-c', 'copy', '-movflags', '+faststart', opts.outputPath);
  } else if (hasOriginal && hasSynth) {
    args.push(
      '-ss',
      opts.startSec.toFixed(6),
      '-t',
      opts.durationSec.toFixed(6),
      '-i',
      opts.originalAudioPath!,
      '-i',
      opts.synthWavPath!,
      '-filter_complex',
      `[1:a]volume=${opts.originalGain.toFixed(5)}[aorig];[2:a]volume=1.0[asynth];[aorig][asynth]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0[aout]`,
      '-map',
      '0:v:0',
      '-map',
      '[aout]',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '256k',
      '-shortest',
      '-movflags',
      '+faststart',
      opts.outputPath
    );
  } else if (hasSynth) {
    args.push(
      '-i',
      opts.synthWavPath!,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '256k',
      '-shortest',
      '-movflags',
      '+faststart',
      opts.outputPath
    );
  } else {
    args.push(
      '-ss',
      opts.startSec.toFixed(6),
      '-t',
      opts.durationSec.toFixed(6),
      '-i',
      opts.originalAudioPath!,
      '-af',
      `volume=${opts.originalGain.toFixed(5)}`,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '256k',
      '-movflags',
      '+faststart',
      opts.outputPath
    );
  }

  await execFileAsync('ffmpeg', args, { timeout: 180_000 });
}
