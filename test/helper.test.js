import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { resolveSafeFilepath } from "../src/helper.js";

describe("resolveSafeFilepath", () => {
  const baseDir = path.join(os.tmpdir(), "queueget-base");

  test("accepts valid relative paths", () => {
    expect(resolveSafeFilepath("file.bin", baseDir)).toBe("file.bin");
    expect(resolveSafeFilepath("./file.bin", baseDir)).toBe("file.bin");
    expect(resolveSafeFilepath(path.join("nested", "dir", "file.bin"), baseDir)).toBe(
      path.join("nested", "dir", "file.bin"),
    );
  });

  test.each([
    null,
    undefined,
    "",
    "   ",
    ".",
    "..",
    "../secret.txt",
    "sub/../../secret.txt",
    "sub/../other.txt",
    "sub\\..\\other.txt",
    "/etc/passwd",
    "\\windows\\system32\\cmd.exe",
    "C:\\windows\\win.ini",
    "foo\0bar.txt",
  ])("rejects unsafe or invalid filepath %p", (badPath) => {
    expect(() => resolveSafeFilepath(badPath, baseDir)).toThrow(/invalid filepath|unsafe filepath/i);
  });
});
