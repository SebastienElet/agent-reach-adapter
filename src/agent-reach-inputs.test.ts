import { afterEach, expect, test } from "bun:test";
import { mkdtemp, readdir, realpath, rm } from "node:fs/promises";
import { fetchAgentReachSource } from "./agent-reach-source.ts";
import { join } from "node:path";
import { prepareAgentReachPlugin } from "./agent-reach-package.ts";
import { rejects } from "node:assert/strict";
import { tmpdir } from "node:os";

const directories: string[] = [];
const revisionLength = 40;

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

async function fixture(): Promise<
  Readonly<{
    home: string;
    source: string;
    repository: string;
    version: string;
    revision: string;
  }>
> {
  const home = await realpath(await mkdtemp(join(tmpdir(), "adapter-inputs-")));
  directories.push(home);
  return {
    home,
    source: home,
    repository: home,
    version: "0.1.0",
    revision: "a".repeat(revisionLength),
  };
}

test.each([
  { home: "" },
  { home: null },
  { repository: "" },
  { repository: [] },
  { revision: "a".repeat(revisionLength - 1) },
  { revision: "a".repeat(revisionLength + 1) },
  { revision: "A".repeat(revisionLength) },
  { revision: "--help" },
  { revision: null },
])(
  "refuses invalid source options %j before writing",
  async (override: Readonly<Record<string, unknown>>) => {
    const options = await fixture();
    await rejects(
      fetchAgentReachSource({ ...options, ...override }),
      /expected|Invalid string/u,
    );
    expect(await readdir(options.home)).toEqual([]);
  },
);

test.each([
  { source: "" },
  { source: null },
  { home: "" },
  { home: [] },
  { version: "1.2" },
  { version: "1.2.3-beta" },
  { version: null },
  { revision: "a".repeat(revisionLength - 1) },
  { revision: "a".repeat(revisionLength + 1) },
  { revision: "A".repeat(revisionLength) },
  { revision: null },
])(
  "refuses invalid preparation options %j before writing",
  async (override: Readonly<Record<string, unknown>>) => {
    const options = await fixture();
    await rejects(
      prepareAgentReachPlugin({ ...options, ...override }),
      /expected|Invalid string/u,
    );
    expect(await readdir(options.home)).toEqual([]);
  },
);

test.each([null, [], "options", {}].map((input: unknown) => ({ input })))(
  "refuses malformed source and preparation options %j",
  async ({ input }: Readonly<{ input: unknown }>) => {
    await rejects(fetchAgentReachSource(input), /Invalid input/u);
    await rejects(prepareAgentReachPlugin(input), /Invalid input/u);
  },
);
