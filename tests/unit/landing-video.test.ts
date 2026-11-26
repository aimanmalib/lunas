// The landing plays the same film the submission links to (P4e, ADR-0034): config [web] video_file is the MP4 the video engine
// recorded in video/JANA.json, and both files exist in the repo, so the page never ships a dead player or a stale cut.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { parse } from "smol-toml";
import { describe, expect, it } from "vitest";

const path = (p: string): URL => new URL(`../../${p}`, import.meta.url);
const web = (parse(readFileSync(path("config/lunas.toml"), "utf8")) as { web: { video_file: string; video_poster: string } }).web;
const jana = JSON.parse(readFileSync(path("video/JANA.json"), "utf8")) as { mp4: string; sha256_mp4: string };

describe("landing video", () => {
  it("points at the engine's MP4, unchanged since it was built", () => {
    expect(web.video_file).toBe(jana.mp4);
    const sha = createHash("sha256").update(readFileSync(path(web.video_file))).digest("hex");
    expect(sha).toBe(jana.sha256_mp4);
  });

  it("has a poster image in the repo", () => {
    expect(web.video_poster).toMatch(/\.(jpg|png|webp)$/);
    expect(existsSync(path(web.video_poster))).toBe(true);
  });
});
