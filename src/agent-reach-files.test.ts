import { afterEach, expect, test } from "bun:test";
import { ensureDirectories, metadata } from "./agent-reach-files.ts";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { rejects } from "node:assert/strict";
import { tmpdir } from "node:os";

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

async function fixture(): Promise<string> {
  const directory = await realpath(
    await mkdtemp(join(tmpdir(), "adapter-files-")),
  );
  directories.push(directory);
  return directory;
}

test("returns null only for missing filesystem entries", async () => {
  const directory = await fixture();
  expect(await metadata(join(directory, "missing"))).toBeNull();
  const entry = await metadata(directory);
  expect(entry?.isDirectory()).toBe(true);
  const file = join(directory, "file");
  await writeFile(file, "keep");
  await rejects(metadata(join(file, "child")), { code: "ENOTDIR" });
});

test("preserves existing directories and propagates unexpected mkdir errors", async () => {
  const directory = await fixture();
  const destination = join(directory, "first/second");
  await ensureDirectories(directory, destination);
  await ensureDirectories(directory, destination);
  const entry = await metadata(destination);
  expect(entry?.isDirectory()).toBe(true);
  const file = join(directory, "file");
  await writeFile(file, "keep");
  await rejects(ensureDirectories(file, join(file, "child")), {
    code: "ENOTDIR",
  });
  await rejects(
    ensureDirectories(directory, join(file, "child")),
    /Divergent directory/u,
  );
});
