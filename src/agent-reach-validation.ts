type Issue = Readonly<Record<string, unknown>>;
type IssuePath = readonly (string | number)[];
type ReportIssue = (issue: Issue) => number;

const versionPattern = /^\d+\.\d+\.\d+$/u;
const revisionPattern = /^[a-f0-9]{40}$/u;
const indentation = 2;

function inputType(input: unknown): string {
  if (input === null) {
    return "null";
  }
  if (Array.isArray(input)) {
    return "array";
  }
  if (typeof input === "number" && !Number.isFinite(input)) {
    return String(input);
  }
  if (
    typeof input === "object" &&
    Object.getPrototypeOf(input) !== Object.prototype &&
    typeof input.constructor === "function"
  ) {
    return input.constructor.name;
  }
  return typeof input;
}

function invalidType(
  expected: string,
  input: unknown,
  path: IssuePath = [],
): Issue {
  return {
    expected,
    code: "invalid_type",
    path,
    message: `Invalid input: expected ${expected}, received ${inputType(input)}`,
  };
}

function tooSmall(origin: "string" | "array", path: IssuePath): Issue {
  return {
    origin,
    code: "too_small",
    minimum: 1,
    inclusive: true,
    path,
    message: `Too small: expected ${origin} to have >=1 ${origin === "string" ? "characters" : "items"}`,
  };
}

function invalidValue(values: readonly string[], path: IssuePath): Issue {
  return {
    code: "invalid_value",
    values,
    path,
    message:
      values.length === 1
        ? `Invalid input: expected ${JSON.stringify(values[0])}`
        : `Invalid option: expected one of ${values.map((value) => JSON.stringify(value)).join("|")}`,
  };
}

function validate(issues: readonly Issue[]): void {
  if (issues.length > 0) {
    throw validationError(issues);
  }
}

function validationError(issues: readonly Issue[]): Error {
  return new Error(JSON.stringify(issues, null, indentation));
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function objectInput(input: unknown): Record<string, unknown> {
  if (!isRecord(input)) {
    throw validationError([invalidType("object", input)]);
  }
  return input;
}

function parseText(
  input: unknown,
  report: ReportIssue,
  { path, pattern }: Readonly<{ path: IssuePath; pattern?: Readonly<RegExp> }>,
): string {
  if (typeof input !== "string") {
    report(invalidType("string", input, path));
    if (pattern === undefined && Array.isArray(input) && input.length === 0) {
      report(tooSmall("array", path));
    }
    return "";
  }
  if (pattern === undefined && input.length === 0) {
    report(tooSmall("string", path));
  }
  if (pattern !== undefined && !pattern.test(input)) {
    report({
      origin: "string",
      code: "invalid_format",
      format: "regex",
      pattern: `/${pattern.source}/${pattern.flags}`,
      path,
      message: `Invalid string: must match pattern /${pattern.source}/${pattern.flags}`,
    });
  }
  return input;
}

function parseTools(
  input: unknown,
  report: ReportIssue,
  path: IssuePath,
): readonly string[] {
  if (!Array.isArray(input)) {
    report(invalidType("array", input, path));
    if (input === "") {
      report(tooSmall("string", path));
    }
    return [];
  }
  const tools = input.map((value: unknown, index) =>
    parseText(value, report, { path: [...path, index] }),
  );
  if (input.length === 0) {
    report(tooSmall("array", path));
  }
  return Object.freeze(tools);
}

function tupleSizeIssues(length: number, expected: number): readonly Issue[] {
  if (length === expected) {
    return [];
  }
  return [
    {
      code: length < expected ? "too_small" : "too_big",
      ...(length < expected ? { minimum: expected } : { maximum: expected }),
      inclusive: true,
      origin: "array",
      path: [],
      message: `Too ${length < expected ? "small" : "big"}: expected array to have ${length < expected ? ">=" : "<="}${expected} items`,
    },
  ];
}

export {
  invalidValue,
  objectInput,
  parseText,
  parseTools,
  revisionPattern,
  tupleSizeIssues,
  validate,
  validationError,
  versionPattern,
};
export type { Issue };
