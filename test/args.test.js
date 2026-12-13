import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { usageText, parseArgs } from "../src/args.js";

test("usage log", () => {
  const readme = readFileSync(join(import.meta.dirname, "..", "README.md")).toString();
  const syntaxRe = /## Usage\n\n```([\w\W]*?)\n```/;
  const usageDoc = syntaxRe.exec(readme)[1];
  const usageLog = usageText("queueget");
  expect(usageLog).toEqual(usageDoc);
});

describe("parseArgs", () => {
  test("returns defaults when no arguments are given", () => {
    expect(parseArgs([])).toEqual({
      help: false,
      version: false,
      flatten: false,
      queueFile: "queue.txt",
      retainFile: "queue_retain.txt",
      historyFile: "queue_history.txt",
      restoreFile: "queue_restore.txt",
      retries: 3,
      limit: 0,
      routername: null,
    });
  });

  test("preserves file paths containing spaces", () => {
    const result = parseArgs(["--queue", "my queue file.txt", "--history", "dir with spaces/hist.txt"]);
    expect(result.queueFile).toBe("my queue file.txt");
    expect(result.historyFile).toBe("dir with spaces/hist.txt");
  });

  test("parses valid numeric, string, and boolean options", () => {
    const result = parseArgs([
      "--flatten",
      "--retries",
      "5",
      "--limit",
      "1024.5",
      "--router",
      "fritzbox",
      "--restore",
      "backup.txt",
    ]);
    expect(result.flatten).toBe(true);
    expect(result.retries).toBe(5);
    expect(result.limit).toBe(1024.5);
    expect(result.routername).toBe("fritzbox");
    expect(result.restoreFile).toBe("backup.txt");
  });

  test.each([
    [["--retries", "abc"]],
    [["--retries", "-1"]],
    [["--retries", "1.5"]],
    [["--limit", "abc"]],
    [["--limit", "-100"]],
    [["--limit", "Infinity"]],
    [["--flatten", "unexpected"]],
    [["--queue", ""]],
    [["--retain", "custom.txt"]],
    [["--unknown"]],
  ])("rejects invalid arguments %j", (badArgs) => {
    expect(() => parseArgs(badArgs)).toThrow(Error);
  });
});
