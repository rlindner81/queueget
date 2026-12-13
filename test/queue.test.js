import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../src/loader/index.js", () => ({
  default: {
    fallback: {
      name: "fallback",
      load: vi.fn(),
    },
  },
}));

import loaders from "../src/loader/index.js";
import queue from "../src/queue.js";

describe("queue", () => {
  let tmpDir;
  let origExitCode;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "queueget-queue-"));
    origExitCode = process.exitCode;
    process.exitCode = undefined;
    loaders.fallback.load.mockReset();
  });

  afterEach(() => {
    process.exitCode = origExitCode;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test("sets non-zero exitCode when queue file is missing", async () => {
    await queue({
      flatten: false,
      queueFile: path.join(tmpDir, "missing.txt"),
      retainFile: null,
      historyFile: path.join(tmpDir, "history.txt"),
      restoreFile: null,
      retries: 1,
      limit: 0,
      routername: null,
    });
    expect(process.exitCode).toBe(1);
  });

  test("ignores plain words instead of base64-decoding them, and decodes valid base64 URLs", async () => {
    const queueFile = path.join(tmpDir, "queue.txt");
    const historyFile = path.join(tmpDir, "history.txt");
    const encodedUrl = Buffer.from("https://example.com/decoded.bin").toString("base64");
    fs.writeFileSync(queueFile, ["plainword", encodedUrl].join("\n"));

    loaders.fallback.load.mockResolvedValueOnce(["decoded.bin"]);

    await queue({
      flatten: false,
      queueFile,
      retainFile: null,
      historyFile,
      restoreFile: null,
      retries: 1,
      limit: 0,
      routername: null,
    });

    expect(loaders.fallback.load).toHaveBeenCalledTimes(1);
    expect(loaders.fallback.load.mock.calls[0][0]).toBe("https://example.com/decoded.bin");
    expect(fs.readFileSync(queueFile, "utf8")).toBe("");
  });

  test("removes processed entry by value when loader pushes new links on top", async () => {
    const queueFile = path.join(tmpDir, "queue.txt");
    const historyFile = path.join(tmpDir, "history.txt");
    fs.writeFileSync(queueFile, "https://example.com/parent");

    loaders.fallback.load
      .mockImplementationOnce(async (url, urlParts, { queueStack }) => {
        await queueStack.pushTop("https://example.com/child");
        return [];
      })
      .mockResolvedValueOnce(["child.bin"]);

    await queue({
      flatten: false,
      queueFile,
      retainFile: null,
      historyFile,
      restoreFile: null,
      retries: 1,
      limit: 0,
      routername: null,
    });

    expect(loaders.fallback.load).toHaveBeenCalledTimes(2);
    expect(loaders.fallback.load.mock.calls[0][0]).toBe("https://example.com/parent");
    expect(loaders.fallback.load.mock.calls[1][0]).toBe("https://example.com/child");
    expect(fs.readFileSync(queueFile, "utf8")).toBe("");
  });

  test("marks failed entries in history after retries are exhausted", async () => {
    const queueFile = path.join(tmpDir, "queue.txt");
    const historyFile = path.join(tmpDir, "history.txt");
    fs.writeFileSync(queueFile, "https://example.com/fail.bin");

    loaders.fallback.load.mockRejectedValue(new Error("boom"));

    await queue({
      flatten: false,
      queueFile,
      retainFile: null,
      historyFile,
      restoreFile: null,
      retries: 1,
      limit: 0,
      routername: null,
    });

    expect(fs.readFileSync(historyFile, "utf8")).toContain("# FAILED: https://example.com/fail.bin");
  });
});
