/**
 * FFmpeg utility for remuxing WebM recordings to make them seekable.
 *
 * Problem: MediaRecorder with timeslice (start(1000)) produces WebM chunks
 * that when concatenated lose seek metadata (cue points, duration, cluster layout).
 *
 * Solution: Download the broken WebM from Supabase → remux with FFmpeg → re-upload.
 *
 * Requirements: FFmpeg must be installed in the deployment container.
 *   - Railway: Set RAILPACK_DEPLOY_APT_PACKAGES=ffmpeg
 *   - Or add to railpack.json: { "deploy": { "aptPackages": ["ffmpeg"] } }
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

const execFileAsync = promisify(execFile);

const TMP_DIR = "/tmp";

/**
 * Check if FFmpeg is available in the system.
 * Returns the FFmpeg version string or null if not found.
 */
export async function checkFFmpegAvailable(): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("ffmpeg", ["-version"]);
    return stdout.split("\n")[0]; // First line has version info
  } catch {
    return null;
  }
}

/**
 * Remux a WebM buffer to produce a seekable WebM file.
 *
 * Uses `ffmpeg -c copy` which does NOT re-encode — it only rewrites the
 * container metadata (EBML header, cues, duration) so the file is seekable.
 *
 * @param inputBuffer - The raw WebM buffer (from MediaRecorder chunks)
 * @returns A new Buffer containing the seekable WebM file
 */
export async function remuxWebM(inputBuffer: Buffer): Promise<Buffer> {
  const id = randomBytes(8).toString("hex");
  const inputPath = join(TMP_DIR, `telefun_input_${id}.webm`);
  const outputPath = join(TMP_DIR, `telefun_output_${id}.webm`);

  try {
    // Write input buffer to temp file
    await writeFile(inputPath, inputBuffer);

    // Remux with FFmpeg — copy codec, fix container metadata
    // -c copy: no re-encoding (fast, lossless)
    // -movflags +faststart: move metadata to beginning (not for WebM, but harmless)
    // -fflags +genpts: generate PTS if missing
    await execFileAsync("ffmpeg", [
      "-y",                    // Overwrite output
      "-i", inputPath,         // Input file
      "-c", "copy",            // No re-encoding
      "-fflags", "+genpts",    // Generate timestamps if missing
      "-f", "webm",            // Force WebM format
      outputPath,              // Output file
    ], { timeout: 30_000 }); // 30s timeout

    // Read the remuxed file
    const outputBuffer = await readFile(outputPath);
    return outputBuffer;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new Error(`FFmpeg remux failed: ${msg}`, { cause: error });
  } finally {
    // Cleanup temp files (ignore errors)
    await unlink(inputPath).catch(() => {});
    await unlink(outputPath).catch(() => {});
  }
}

const SPEECH_RATE_HZ = 24_000;
const FRAME_SAMPLES = SPEECH_RATE_HZ * 0.03;
/** Shorter gaps are natural pauses inside speech and stay in the recording. */
const MIN_SILENT_FRAMES = 20; // 0.6 s
/** Kept on both sides of a removed gap, so soft word edges are not cut. */
const PADDING_FRAMES = 5; // 0.15 s
const MP3_OUTPUT = ["-ac", "1", "-ar", "24000", "-b:a", "64k", "-f", "mp3"];
const PCM_FORMAT = ["-f", "s16le", "-ac", "1", "-ar", String(SPEECH_RATE_HZ)];

/** Converts audio through temp files, which are always removed. */
async function convertAudio(
  input: Buffer,
  inputOptions: string[],
  outputOptions: string[],
): Promise<Buffer> {
  const id = randomBytes(8).toString("hex");
  const inputPath = join(TMP_DIR, `telefun_audio_${id}.in`);
  const outputPath = join(TMP_DIR, `telefun_audio_${id}.out`);
  try {
    await writeFile(inputPath, input);
    await execFileAsync(
      "ffmpeg",
      [
        ...["-y", "-loglevel", "error", ...inputOptions, "-i", inputPath],
        ...["-vn", ...outputOptions, outputPath],
      ],
      { timeout: 60_000 },
    );
    return await readFile(outputPath);
  } finally {
    await unlink(inputPath).catch(() => {});
    await unlink(outputPath).catch(() => {});
  }
}

/** The whole recording as MP3, with its original timing. */
export function convertToMp3(recording: Buffer): Promise<Buffer> {
  return convertAudio(recording, [], MP3_OUTPUT);
}

/** Loudness of each 30 ms frame in dBFS. */
function frameLevels(samples: Int16Array): Float64Array {
  const levels = new Float64Array(Math.floor(samples.length / FRAME_SAMPLES));
  for (let frame = 0; frame < levels.length; frame += 1) {
    let energy = 0;
    const end = (frame + 1) * FRAME_SAMPLES;
    for (let i = frame * FRAME_SAMPLES; i < end; i += 1)
      energy += samples[i]! ** 2;
    const rms = Math.sqrt(energy / FRAME_SAMPLES) / 32_768;
    levels[frame] = Math.max(-90, 20 * Math.log10(rms || 1e-9));
  }
  return levels;
}

/**
 * The level that separates speech from silence in this recording, or null
 * when nobody speaks. It follows the recording's own background noise and
 * voice level, so a quiet microphone or a noisy room is measured fairly.
 */
function speechThreshold(levels: Float64Array): number | null {
  const sorted = levels.slice().sort();
  const at = (share: number) => sorted[Math.floor(share * (sorted.length - 1))]!;
  if (sorted.length === 0) return null;
  const background = at(0.1);
  const voice = at(0.995);
  if (voice < -60 || voice - background < 6) return null;
  return Math.max(voice - 35, background + 0.4 * (voice - background));
}

/**
 * The spoken parts of a recording as MP3, plus how long the speaker really
 * spoke. Audio models bill per minute, and an agent recording is mostly the
 * agent listening.
 */
export async function extractSpeech(
  recording: Buffer,
): Promise<{ speech: Buffer; speakingSeconds: number }> {
  const pcm = await convertAudio(recording, [], PCM_FORMAT);
  const samples = new Int16Array(
    pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + (pcm.length & ~1)),
  );
  const levels = frameLevels(samples);
  const threshold = speechThreshold(levels);
  if (threshold === null)
    return { speech: Buffer.alloc(0), speakingSeconds: 0 };

  const frameBytes = FRAME_SAMPLES * 2;
  const kept: Buffer[] = [];
  let keptFrom = 0;
  let spokenFrames = levels.length;
  for (let frame = 0; frame < levels.length; ) {
    let end = frame;
    while (end < levels.length && levels[end]! < threshold) end += 1;
    if (end - frame >= MIN_SILENT_FRAMES) {
      spokenFrames -= end - frame;
      kept.push(
        pcm.subarray(
          keptFrom * frameBytes,
          (frame + PADDING_FRAMES) * frameBytes,
        ),
      );
      keptFrom = end - PADDING_FRAMES;
    }
    frame = end + 1;
  }
  kept.push(pcm.subarray(keptFrom * frameBytes));
  return {
    speech: await convertAudio(Buffer.concat(kept), PCM_FORMAT, MP3_OUTPUT),
    speakingSeconds: (spokenFrames * FRAME_SAMPLES) / SPEECH_RATE_HZ,
  };
}
