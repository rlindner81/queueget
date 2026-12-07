"use strict";

const { EventEmitter } = require("events");
const http = require("http");
const { Readable } = require("stream");
const { request, requestRaw } = require("../src/request");

describe("request", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("rejects missing url", async () => {
    await expect(requestRaw({ url: "" })).rejects.toThrow(/url is required/i);
    await expect(request({ url: null })).rejects.toThrow(/url is required/i);
  });

  test("rejects unsupported protocols", async () => {
    await expect(requestRaw({ url: "ftp://example.com/file" })).rejects.toThrow(/unsupported protocol/i);
  });

  test("concatenates multi-chunk responses and parses JSON with charset parameter", async () => {
    jest.spyOn(http, "request").mockImplementation(() => {
      const req = new EventEmitter();
      req.setTimeout = jest.fn();
      req.end = jest.fn(() => {
        const res = Readable.from([Buffer.from('{"ok":'), Buffer.from("true}")]);
        res.headers = { "content-type": "application/json; charset=utf-8" };
        req.emit("response", res);
      });
      return req;
    });

    const res = await request({ url: "http://example.com/json" });
    expect(res.data).toEqual({ ok: true });
  });

  test("destroys and rejects when request times out", async () => {
    jest.spyOn(http, "request").mockImplementation(() => {
      const req = new EventEmitter();
      req.destroy = jest.fn((err) => {
        req.emit("error", err);
      });
      req.setTimeout = jest.fn((ms, cb) => {
        setTimeout(cb, ms);
      });
      req.end = jest.fn();
      return req;
    });

    await expect(requestRaw({ url: "http://example.com/slow", timeout: 20 })).rejects.toThrow(/timed out/i);
  });
});
