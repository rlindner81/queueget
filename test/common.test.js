"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { Readable } = require("stream");

jest.mock("../src/request", () => ({
  requestRaw: jest.fn(),
}));

const { requestRaw } = require("../src/request");
const { commonload } = require("../src/loader/common");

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
});
