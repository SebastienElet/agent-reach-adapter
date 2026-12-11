import {
  invalidValue,
  parseText,
  revisionPattern,
  tupleSizeIssues,
  validate,
} from "./agent-reach-validation.ts";
import { lstat, readFile, readdir } from "node:fs/promises";
import type { Issue } from "./agent-reach-validation.ts";
import { createHash } from "node:crypto";
import { join } from "node:path";

type GitTree = Readonly<{ entries: readonly (readonly [string, string])[] }>;

async function sourceFiles(root: string, path = ""): Promise<string[]> {
  const files: string[] = [];
  const entries = await readdir(join(root, path), { withFileTypes: true });
  for (const entry of entries) {
    if (path !== "" || entry.name !== ".git") {
      const child = join(path, entry.name);
      if (entry.isDirectory()) {
        files.push(...(await sourceFiles(root, child)));
      } else if (entry.isFile()) {
        files.push(child);
      } else {
        throw new Error(`divergent source resource: ${child}`);
      }
    }
  }
  return files.toSorted();
}

function parseTreeEntry(fields: readonly string[]): string {
  const length = 3;
  const issues: Issue[] = [...tupleSizeIssues(fields.length, length)];
  const report = issues.push.bind(issues);
  if (fields.length < length) {
    validate(issues);
  }
  const [mode, kind, revision] = fields;
  if (mode !== "100644" && mode !== "100755") {
    issues.push(invalidValue(["100644", "100755"], [0]));
  }
  if (kind !== "blob") {
    issues.push(invalidValue(["blob"], [1]));
  }
  const hashIndex = 2;
  const hash = parseText(revision, report, {
    path: [hashIndex],
    pattern: revisionPattern,
  });
  validate(issues);
  return hash;
}

function gitTree(tree: string): GitTree {
  const expected = new Map<string, string>();
  for (const line of tree.split("\0").filter(Boolean)) {
    const separator = line.indexOf("\t");
    if (separator === -1) {
      throw new Error("Invalid Git tree entry");
    }
    const hash = parseTreeEntry(line.slice(0, separator).split(" "));
    const issues: Issue[] = [];
    const report = issues.push.bind(issues);
    const path = parseText(line.slice(separator + 1), report, { path: [] });
    validate(issues);
    if (path.startsWith("/") || path.split("/").includes("..")) {
      throw new Error("Invalid Git tree path");
    }
    expected.set(path, hash);
  }
  return { entries: [...expected] };
}

async function verifyGitSourceBytes(root: string, tree: string): Promise<void> {
  const expected = gitTree(tree).entries;
  const actual = await sourceFiles(root);
  if (
    expected.length === 0 ||
    JSON.stringify(expected.map(([path]) => path).toSorted()) !==
      JSON.stringify(actual)
  ) {
    throw new Error("divergent source file inventory");
  }
  for (const [path, hash] of expected) {
    const file = join(root, path);
    const entry = await lstat(file);
    if (!entry.isFile() || entry.isSymbolicLink() || entry.nlink !== 1) {
      throw new Error(`divergent source resource: ${path}`);
    }
    const bytes = await readFile(file);
    const observed = createHash("sha1")
      .update(`blob ${bytes.length}\0`)
      .update(bytes)
      .digest("hex");
    if (observed !== hash) {
      throw new Error(`divergent source bytes: ${path}`);
    }
  }
}

export { verifyGitSourceBytes };
