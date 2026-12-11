#!/usr/bin/env bun
import {
  invalidValue,
  objectInput,
  parseText,
  parseTools,
  revisionPattern,
  tupleSizeIssues,
  validate,
  validationError,
  versionPattern,
} from "./agent-reach-validation.ts";
import { readFile, realpath } from "node:fs/promises";
import type { Issue } from "./agent-reach-validation.ts";
import { diagnosePrerequisites } from "./prerequisites.ts";
import { fetchAgentReachSource } from "./agent-reach-source.ts";
import packageMetadata from "../package.json";
import { prepareAgentReachPlugin } from "./agent-reach-package.ts";

const argumentOffset = 2;
const indentation = 2;
const prepareArgumentCount = 2;

function commandIssues(args: readonly string[], command: string): Issue[] {
  const length = command === "prepare" ? prepareArgumentCount : 1;
  const issues: Issue[] = [...tupleSizeIssues(args.length, length)];
  const report = issues.push.bind(issues);
  if (args.length < length) {
    return issues;
  }
  if (args[0] !== command) {
    issues.push(invalidValue([command], [0]));
  }
  if (command === "prepare") {
    parseText(args[1], report, { path: [1] });
  }
  return issues;
}

type Invocation =
  | readonly ["plan"]
  | readonly ["doctor"]
  | readonly ["prepare", string];

function isInvocation(args: readonly string[]): args is Invocation {
  return (
    (args.length === 1 && (args[0] === "plan" || args[0] === "doctor")) ||
    (args.length === prepareArgumentCount &&
      args[0] === "prepare" &&
      typeof args[1] === "string" &&
      args[1].length > 0)
  );
}

function parseInvocation(args: readonly string[]): Invocation {
  if (isInvocation(args)) {
    return args;
  }
  const errors = ["plan", "doctor", "prepare"].map((command) =>
    commandIssues(args, command),
  );
  if (args.length === prepareArgumentCount && args[0] === "prepare") {
    validate(errors[2] ?? []);
  }
  throw validationError([
    { code: "invalid_union", errors, path: [], message: "Invalid input" },
  ]);
}

function parseConfiguration(input: unknown): Readonly<{
  version: string;
  revision: string;
  python: readonly string[];
  node: readonly string[];
}> {
  const record = objectInput(input);
  const issues: Issue[] = [];
  const report = issues.push.bind(issues);
  const configuration = {
    version: parseText(record.version, report, {
      path: ["version"],
      pattern: versionPattern,
    }),
    revision: parseText(record.revision, report, {
      path: ["revision"],
      pattern: revisionPattern,
    }),
    python: parseTools(record.python, report, ["python"]),
    node: parseTools(record.node, report, ["node"]),
  };
  const keys = Object.keys(record).filter(
    (key) => !Object.hasOwn(configuration, key),
  );
  if (keys.length > 0) {
    issues.push({
      code: "unrecognized_keys",
      keys,
      path: [],
      message: `Unrecognized key${keys.length === 1 ? "" : "s"}: ${keys.map((key) => JSON.stringify(key)).join(", ")}`,
    });
  }
  validate(issues);
  return configuration;
}

async function main(): Promise<void> {
  const invocation = parseInvocation(process.argv.slice(argumentOffset));
  const configuration = parseConfiguration(
    JSON.parse(
      await readFile(
        new URL("../resources/source.json", import.meta.url),
        "utf8",
      ),
    ),
  );
  if (invocation[0] === "plan") {
    process.stdout.write(
      `${JSON.stringify(configuration, null, indentation)}\n`,
    );
    return;
  }
  if (invocation[0] === "doctor") {
    const issues: Issue[] = [];
    const report = issues.push.bind(issues);
    const home = parseText(process.env.HOME, report, { path: [] });
    validate(issues);
    await diagnosePrerequisites(home);
    return;
  }
  if (process.platform !== "darwin" || process.arch !== "arm64") {
    throw new Error("Agent-Reach adaptation targets macOS ARM64");
  }
  const home = await realpath(invocation[1]);
  const source = await fetchAgentReachSource({
    home,
    repository: "https://github.com/Panniantong/Agent-Reach.git",
    revision: configuration.revision,
  });
  const marketplace = await prepareAgentReachPlugin({
    source,
    home,
    version: packageMetadata.version,
    revision: configuration.revision,
  });
  process.stdout.write(`${marketplace}\n`);
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    process.stderr.write(
      `Agent-Reach: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  }
}
