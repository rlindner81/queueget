"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const newFilestack = require("../src/filestack");

describe("filestack", () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "queueget-filestack-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test("remove deletes matching entry even if another entry was prepended", async () => {
    const filepath = path.join(tmpDir, "queue.txt");
    const stack = newFilestack(filepath);
    await stack.flush(["first", "second"]);
    await stack.pushTop("prepended");

    expect(await stack.remove("first")).toBe(true);
    expect(await stack.unflush()).toEqual(["prepended", "second"]);
    expect(await stack.remove("missing")).toBe(false);
  });

  test("flush propagates write errors instead of swallowing them", async () => {
    const invalidPath = path.join(tmpDir, "nonexistent-dir", "queue.txt");
    const stack = newFilestack(invalidPath);
    await expect(stack.flush(["line"])).rejects.toThrow();
  });
});
