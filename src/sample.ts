import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

export interface SampledFrame {
  index: number;
  t_ms: number;
  file: string;
}

/** Extract frames at a fixed rate, downscaled for cheap vision calls. */
export function sampleFrames(video: string, outDir: string, fps = 0.5, width = 1024): SampledFrame[] {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  execFileSync(
    "ffmpeg",
    ["-v", "error", "-y", "-i", video, "-vf", `fps=${fps},scale=${width}:-2`, "-q:v", "4", join(outDir, "f_%04d.jpg")],
    { stdio: "inherit" },
  );
  return readdirSync(outDir)
    .filter((f) => f.endsWith(".jpg"))
    .sort()
    .map((file, i) => ({ index: i, t_ms: Math.round((i / fps) * 1000), file: join(outDir, file) }));
}
