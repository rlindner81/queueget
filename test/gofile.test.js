import path from "node:path";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../src/request.js", () => ({
  request: vi.fn(),
}));

vi.mock("../src/loader/common.js", () => ({
  commonload: vi.fn(),
}));

import { request } from "../src/request.js";
import { commonload } from "../src/loader/common.js";
import gofile from "../src/loader/gofile-io.js";

const MOCK_WT_SCRIPT = `
  function generateWT(token) {
    return "wt:" + navigator.language + ":" + token;
  }
`;

describe("gofile-io loader", () => {
  beforeEach(() => {
    gofile._resetCache();
    request.mockReset();
    commonload.mockReset();
  });

  test("rejects unsupported pathnames", async () => {
    const url = "https://gofile.io/invalid/abc";
    await expect(gofile.load(url, new URL(url), { flatten: false, limit: 0, router: null })).rejects.toThrow(
      /unsupported gofile pathname/i,
    );
    expect(request).not.toHaveBeenCalled();
  });

  test("downloads a folder with pagination and nested subfolders", async () => {
    request.mockImplementation(async ({ url, method, query }) => {
      if (url === "https://api.gofile.io/accounts" && method === "POST") {
        return { statusCode: 200, data: { status: "ok", data: { token: "guestToken123" } } };
      }
      if (url === "https://gofile.io/js/wt.obf.js") {
        return { statusCode: 200, data: MOCK_WT_SCRIPT };
      }
      if (url === "https://api.gofile.io/contents/yylNRBHi" && query.page === "1") {
        return {
          statusCode: 200,
          data: {
            status: "ok",
            metadata: { totalPages: 2 },
            data: {
              type: "folder",
              name: "RootFolder",
              canAccess: true,
              children: {
                f2: { type: "file", name: "b.txt", link: "https://store1.gofile.io/download/b.txt" },
                sub1: { type: "folder", id: "sub-id", code: "subCode", name: "Sub" },
              },
            },
          },
        };
      }
      if (url === "https://api.gofile.io/contents/yylNRBHi" && query.page === "2") {
        return {
          statusCode: 200,
          data: {
            status: "ok",
            metadata: { totalPages: 2 },
            data: {
              type: "folder",
              name: "RootFolder",
              canAccess: true,
              children: {
                f1: { type: "file", name: "a.txt", link: "https://store1.gofile.io/download/a.txt" },
              },
            },
          },
        };
      }
      if (url === "https://api.gofile.io/contents/subCode") {
        return {
          statusCode: 200,
          data: {
            status: "ok",
            metadata: { totalPages: 1 },
            data: {
              type: "folder",
              name: "Sub",
              canAccess: true,
              children: {
                f3: { type: "file", name: "c.txt", link: "https://store2.gofile.io/download/c.txt" },
              },
            },
          },
        };
      }
      throw new Error(`unexpected request: ${url}`);
    });

    commonload.mockImplementation(async ({ filepath }) => [filepath]);

    const url = "https://gofile.io/d/yylNRBHi";
    const result = await gofile.load(url, new URL(url), { flatten: false, limit: 1024, router: null });

    expect(result).toEqual([
      path.join("RootFolder", "a.txt"),
      path.join("RootFolder", "b.txt"),
      path.join("RootFolder", "Sub", "c.txt"),
    ]);

    const contentsCall = request.mock.calls.find(([req]) => req.url === "https://api.gofile.io/contents/yylNRBHi")[0];
    expect(contentsCall.headers.Authorization).toBe("Bearer guestToken123");
    expect(contentsCall.headers["X-BL"]).toBe("en-US");
    expect(contentsCall.headers["X-Website-Token"]).toBe("wt:en-US:guestToken123");

    expect(commonload).toHaveBeenCalledWith(
      expect.objectContaining({
        filepath: path.join("RootFolder", "a.txt"),
        url: "https://store1.gofile.io/download/a.txt",
        bytesPerSecond: 1024,
        headers: expect.objectContaining({ Cookie: "accountToken=guestToken123" }),
      }),
    );
  });

  test("flattens directory paths when flatten is true", async () => {
    request.mockImplementation(async ({ url, method }) => {
      if (url === "https://api.gofile.io/accounts" && method === "POST") {
        return { statusCode: 200, data: { status: "ok", data: { token: "tok" } } };
      }
      if (url === "https://gofile.io/js/wt.obf.js") {
        return { statusCode: 200, data: MOCK_WT_SCRIPT };
      }
      if (url === "https://api.gofile.io/contents/abc") {
        return {
          statusCode: 200,
          data: {
            status: "ok",
            data: {
              type: "folder",
              name: "Folder",
              canAccess: true,
              children: {
                f1: { type: "file", name: "movie.mkv", link: "https://store1.gofile.io/download/movie.mkv" },
              },
            },
          },
        };
      }
      throw new Error(`unexpected request: ${url}`);
    });
    commonload.mockImplementation(async ({ filepath }) => [filepath]);

    const url = "https://gofile.io/d/abc";
    const result = await gofile.load(url, new URL(url), { flatten: true, limit: 0, router: null });
    expect(result).toEqual(["movie.mkv"]);
  });

  test("throws descriptive error for password-protected content", async () => {
    request.mockImplementation(async ({ url, method }) => {
      if (url === "https://api.gofile.io/accounts" && method === "POST") {
        return { statusCode: 200, data: { status: "ok", data: { token: "tok" } } };
      }
      if (url === "https://gofile.io/js/wt.obf.js") {
        return { statusCode: 200, data: MOCK_WT_SCRIPT };
      }
      if (url === "https://api.gofile.io/contents/secret") {
        return {
          statusCode: 200,
          data: {
            status: "ok",
            data: { type: "folder", name: "Locked", canAccess: false, password: true },
          },
        };
      }
      throw new Error(`unexpected request: ${url}`);
    });

    const url = "https://gofile.io/d/secret";
    await expect(gofile.load(url, new URL(url), { flatten: false, limit: 0, router: null })).rejects.toThrow(
      /password protected/i,
    );
  });

  test("refreshes router IP on 429 rate limit and retries", async () => {
    let attempts = 0;
    request.mockImplementation(async ({ url, method }) => {
      if (url === "https://api.gofile.io/accounts" && method === "POST") {
        return { statusCode: 200, data: { status: "ok", data: { token: `tok-${attempts}` } } };
      }
      if (url === "https://gofile.io/js/wt.obf.js") {
        return { statusCode: 200, data: MOCK_WT_SCRIPT };
      }
      if (url === "https://api.gofile.io/contents/rate") {
        attempts++;
        if (attempts === 1) {
          return { statusCode: 429, data: { status: "error-rateLimit", data: {} } };
        }
        return {
          statusCode: 200,
          data: {
            status: "ok",
            data: { type: "file", name: "ok.zip", canAccess: true, link: "https://store1.gofile.io/ok.zip" },
          },
        };
      }
      throw new Error(`unexpected request: ${url}`);
    });
    commonload.mockImplementation(async ({ filepath }) => [filepath]);
    const router = { refreshIp: vi.fn().mockResolvedValue() };

    const url = "https://gofile.io/d/rate";
    const result = await gofile.load(url, new URL(url), { flatten: false, limit: 0, router });

    expect(router.refreshIp).toHaveBeenCalledTimes(1);
    expect(result).toEqual(["ok.zip"]);
  });

  test("refreshes cached token once on 401 unauthorized", async () => {
    let accountCalls = 0;
    let contentCalls = 0;
    request.mockImplementation(async ({ url, method }) => {
      if (url === "https://api.gofile.io/accounts" && method === "POST") {
        accountCalls++;
        return { statusCode: 200, data: { status: "ok", data: { token: `tok-${accountCalls}` } } };
      }
      if (url === "https://gofile.io/js/wt.obf.js") {
        return { statusCode: 200, data: MOCK_WT_SCRIPT };
      }
      if (url === "https://api.gofile.io/contents/reauth") {
        contentCalls++;
        if (contentCalls === 1) {
          return { statusCode: 401, data: { status: "error-wrongToken", data: {} } };
        }
        return {
          statusCode: 200,
          data: {
            status: "ok",
            data: { type: "file", name: "fresh.bin", canAccess: true, link: "https://store1.gofile.io/fresh.bin" },
          },
        };
      }
      throw new Error(`unexpected request: ${url}`);
    });
    commonload.mockImplementation(async ({ filepath }) => [filepath]);

    const url = "https://gofile.io/d/reauth";
    const result = await gofile.load(url, new URL(url), { flatten: false, limit: 0, router: null });

    expect(accountCalls).toBe(2);
    expect(result).toEqual(["fresh.bin"]);
  });
});
