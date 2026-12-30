import { execFile, spawn } from "node:child_process";
import { dirname } from "node:path";
import { pipeline } from "node:stream/promises";
import { z } from "zod";

const segment = z.array(z.object({ text: z.string().min(1) }));
let active: Promise<void> | undefined;

// Shadow comparisons are expendable. Never queue recordings behind a busy decoder.
export function compareAgentTranscript(
  recording: Buffer,
  live: string,
  signal?: AbortSignal,
) {
  if (active) {
    console.info("[telefun-tinyasr] busy");
    return;
  }
  active = compare(recording, live, signal)
    .catch(() => {
      console.warn("[telefun-tinyasr] unavailable");
    })
    .finally(() => {
      active = undefined;
    });
}

async function compare(recording: Buffer, live: string, parent?: AbortSignal) {
  const bin = process.env.TELEFUN_TINYASR_BIN || "/opt/tinyasr/run";
  const cancel = new AbortController();
  const signal = AbortSignal.any([
    cancel.signal,
    AbortSignal.timeout(90000),
    ...(parent ? [parent] : []),
  ]);
  const ff = spawn(
    "ffmpeg",
    [
      "-threads",
      "1",
      "-v",
      "error",
      "-protocol_whitelist",
      "pipe",
      "-i",
      "pipe:0",
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-f",
      "f32le",
      "pipe:1",
    ],
    { signal, stdio: ["pipe", "pipe", "ignore"] },
  );
  const decoded = new Promise<void>((resolve, reject) => {
    ff.once("error", reject);
    ff.once("close", (code) =>
      code === 0 ? resolve() : reject(new Error("decode")),
    );
  });
  const output = new Promise<string>((resolve, reject) => {
    const child = execFile(
      bin,
      [],
      { cwd: dirname(bin), signal, maxBuffer: 1024 * 1024, env: {} },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    );
    void pipeline(ff.stdout, child.stdin!).catch(reject);
  });
  try {
    const [raw] = await Promise.all([
      output,
      decoded,
      pipeline([recording], ff.stdin),
    ]);
    const words = raw
      .trim()
      .split("\n")
      .flatMap((line) => segment.parse(JSON.parse(line)))
      .map((w) => w.text);
    if (!words.length) throw new Error("empty");
    console.info("[telefun-tinyasr] comparison", {
      live: counts(live),
      tinyasr: counts(words.join(" ")),
    });
  } finally {
    cancel.abort();
  }
}
function counts(text: string) {
  const tokens = text.toLowerCase().match(/[\p{L}]+|\d+/gu) ?? [];
  return {
    words: tokens.length,
    ojk: tokens.filter((t) => t === "ojk").length,
    negations: tokens.filter((t) => ["jangan", "tidak", "bukan"].includes(t))
      .length,
    fillers: tokens.filter((t) => ["eh", "anu"].includes(t)).length,
  };
}
