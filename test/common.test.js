import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../src/request.js", () => ({
  requestRaw: vi.fn(),
}));

import { requestRaw } from "../src/request.js";
import { commonload } from "../src/loader/common.js";

const createMockResponse = ({ statusCode = 200, statusMessage = "OK", headers = {}, body = "" }) => {
  const stream = Readable.from([Buffer.from(body)]);
  stream.statusCode = statusCode;
  stream.statusMessage = statusMessage;
  stream.headers = headers;
  return stream;
};

describe("commonload", () => {
  let origCwd;
  let tmpDir;

  beforeEach(() => {
    origCwd = process.cwd();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "queueget-common-"));
    process.chdir(tmpDir);
    requestRaw.mockReset();
  });

  afterEach(() => {
    process.chdir(origCwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test("rejects path traversal before making any network request", async () => {
    await expect(commonload({ filepath: "../escape.txt", url: "https://example.com/a" })).rejects.toThrow(/unsafe/i);
    expect(requestRaw).not.toHaveBeenCalled();
  });

  test("resumes .partial file with Range header when requestSize is 0 and server returns 206", async () => {
    fs.writeFileSync("sample.bin.partial", "01234");
    requestRaw.mockResolvedValueOnce(
      createMockResponse({
        statusCode: 206,
        headers: { "content-range": "bytes 5-9/10", "content-length": "5" },
        body: "56789",
      }),
    );

    const result = await commonload({ filepath: "sample.bin", url: "https://example.com/sample.bin" });

    expect(result).toEqual(["sample.bin"]);
    expect(requestRaw).toHaveBeenCalledWith({
      url: "https://example.com/sample.bin",
      headers: { range: "bytes=5-" },
    });
    expect(fs.readFileSync("sample.bin", "utf8")).toBe("0123456789");
    expect(fs.existsSync("sample.bin.partial")).toBe(false);
  });

  test("truncates .partial file instead of appending when server ignores Range and returns 200", async () => {
    fs.writeFileSync("sample.bin.partial", "01234");
    requestRaw.mockResolvedValueOnce(
      createMockResponse({
        statusCode: 200,
        headers: { "content-length": "10" },
        body: "0123456789",
      }),
    );

    const result = await commonload({ filepath: "sample.bin", url: "https://example.com/sample.bin" });

    expect(result).toEqual(["sample.bin"]);
    expect(requestRaw).toHaveBeenCalledWith({
      url: "https://example.com/sample.bin",
      headers: { range: "bytes=5-" },
    });
    expect(fs.readFileSync("sample.bin", "utf8")).toBe("0123456789");
  });

  test("follows 302 redirects and resolves relative Location headers", async () => {
    const redirectRes = createMockResponse({
      statusCode: 302,
      headers: { location: "/cdn/final.bin" },
      body: "redirecting",
    });
    const resumeSpy = vi.spyOn(redirectRes, "resume");
    requestRaw
      .mockResolvedValueOnce(redirectRes)
      .mockResolvedValueOnce(createMockResponse({ statusCode: 200, headers: { "content-length": "4" }, body: "data" }));

    const result = await commonload({ filepath: "final.bin", url: "https://example.com/start" });

    expect(result).toEqual(["final.bin"]);
    expect(resumeSpy).toHaveBeenCalled();
    expect(requestRaw).toHaveBeenNthCalledWith(2, { url: "https://example.com/cdn/final.bin" });
    expect(fs.readFileSync("final.bin", "utf8")).toBe("data");
  });

  test("does not rename .partial when errorStatusHandler returns false", async () => {
    const errorRes = createMockResponse({ statusCode: 404, statusMessage: "Not Found", body: "nope" });
    const resumeSpy = vi.spyOn(errorRes, "resume");
    requestRaw.mockResolvedValueOnce(errorRes);

    const result = await commonload({
      filepath: "missing.bin",
      url: "https://example.com/missing.bin",
      errorStatusHandler: async () => false,
    });

    expect(result).toEqual([]);
    expect(resumeSpy).toHaveBeenCalled();
    expect(fs.existsSync("missing.bin")).toBe(false);
  });

  test("handles chunked responses without Content-Length and wildcard Content-Range", async () => {
    requestRaw.mockResolvedValueOnce(
      createMockResponse({
        statusCode: 206,
        headers: { "content-range": "bytes 0-5/*" },
        body: "abcdef",
      }),
    );

    const result = await commonload({
      filepath: "chunked.bin",
      url: "https://example.com/chunked.bin",
      requestSize: 100,
    });

    expect(result).toEqual(["chunked.bin"]);
    expect(fs.readFileSync("chunked.bin", "utf8")).toBe("abcdef");
  });

  test("forwards custom headers alongside range headers when resuming", async () => {
    fs.writeFileSync("auth.bin.partial", "abc");
    requestRaw.mockResolvedValueOnce(
      createMockResponse({
        statusCode: 206,
        headers: { "content-range": "bytes 3-5/6", "content-length": "3" },
        body: "def",
      }),
    );

    const result = await commonload({
      filepath: "auth.bin",
      url: "https://example.com/auth.bin",
      headers: { Cookie: "accountToken=tok123", "User-Agent": "TestAgent" },
    });

    expect(result).toEqual(["auth.bin"]);
    expect(requestRaw).toHaveBeenCalledWith({
      url: "https://example.com/auth.bin",
      headers: { Cookie: "accountToken=tok123", "User-Agent": "TestAgent", range: "bytes=3-" },
    });
    expect(fs.readFileSync("auth.bin", "utf8")).toBe("abcdef");
  });
});
