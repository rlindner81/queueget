"use strict";

const http = require("http");
const https = require("https");
const { URL } = require("url");

const _toStr = (input) => {
  switch (typeof input) {
    case "undefined":
    case "symbol":
    case "function":
      return "";
    case "string":
      return input;
    case "object":
      return input === null ? "" : JSON.stringify(input);
    default:
      return String(input);
  }
};

const DEFAULT_TIMEOUT_MS = 30_000;

const requestRaw = ({ url, method, query, data, headers, timeout = DEFAULT_TIMEOUT_MS }) =>
  new Promise((resolve, reject) => {
    if (!url) {
      return reject(new Error("url is required"));
    }
    const requestUrl = new URL(url);
    if (requestUrl.protocol !== "https:" && requestUrl.protocol !== "http:") {
      return reject(new Error(`unsupported protocol: ${requestUrl.protocol}`));
    }

    if (query instanceof Object) {
      Object.entries(query).forEach(([key, value]) => {
        requestUrl.searchParams.append(key, _toStr(value));
      });
    }

    const requestOptions = {
      method: method ? method : data ? "POST" : "GET",
      headers,
    };

    const req =
      requestUrl.protocol === "https:"
        ? https.request(requestUrl, requestOptions)
        : http.request(requestUrl, requestOptions);

    if (timeout > 0) {
      req.setTimeout(timeout, () => {
        req.destroy(new Error(`request timed out after ${timeout}ms`));
      });
    }

    req.on("response", resolve);
    req.on("error", reject);

    if (data) {
      req.end(Buffer.isBuffer(data) ? data : Buffer.from(_toStr(data)));
    } else {
      req.end();
    }
  });

const request = async ({ url, method, query, data, headers, timeout }) => {
  const response = await requestRaw({ url, method, query, data, headers, timeout });
  const chunks = [];
  for await (const chunk of response) {
    chunks.push(chunk);
  }
  const buffer = Buffer.concat(chunks);

  const contentType = response.headers["content-type"];
  const mediaType = typeof contentType === "string" ? contentType.split(";")[0].trim().toLowerCase() : "";
  if (buffer.length > 0) {
    response.data = mediaType === "application/json" ? JSON.parse(buffer.toString()) : buffer.toString();
  }
  return response;
};

module.exports = {
  requestRaw,
  request,
};
