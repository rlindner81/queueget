"use strict";

const fs = require("fs");
const { dirname } = require("path");
const { promisify } = require("util");
const { requestRaw } = require("../request");
const { readableBytes, cursorBackward, cursorForward, tryAccess, resolveSafeFilepath } = require("../helper");

const fsRenameAsync = promisify(fs.rename);
const fsMkdirAsync = promisify(fs.mkdir);
const sleep = promisify(setTimeout);

const PARTIAL_SUFFIX = ".partial";
const MAX_DOTS = 100;
const MAX_REDIRECTS = 10;
const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);

const _requestWithRedirects = async (url, headers) => {
  let currentUrl = url;
  for (let redirects = 0; ; redirects++) {
    const response =
      Object.keys(headers).length > 0
        ? await requestRaw({ url: currentUrl, headers })
        : await requestRaw({ url: currentUrl });

    if (REDIRECT_STATUS_CODES.has(response.statusCode) && response.headers.location) {
      response.resume();
      if (redirects >= MAX_REDIRECTS) {
        throw new Error(`too many redirects (${MAX_REDIRECTS}) for ${url}`);
      }
      currentUrl = new URL(response.headers.location, currentUrl).href;
      continue;
    }
    return response;
  }
};

const _parseContentRange = (contentRangeHeader, contentLengthHeader) => {
  if (typeof contentRangeHeader === "string") {
    const match = /bytes (\d+)-(\d+)\/(\d+|\*)/.exec(contentRangeHeader);
    if (match) {
      return [Number(match[1]), Number(match[2]), match[3] === "*" ? NaN : Number(match[3])];
    }
  }
  const contentLen = parseFloat(contentLengthHeader);
  if (Number.isFinite(contentLen)) {
    return [0, contentLen - 1, contentLen];
  }
  return [0, NaN, NaN];
};

const _writeChunk = async (fileHandle, data) => {
  const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
  let offset = 0;
  while (offset < buffer.length) {
    const { bytesWritten } = await fileHandle.write(buffer, offset, buffer.length - offset);
    offset += bytesWritten;
  }
};

const commonload = async ({
  filepath,
  url,
  headers = {},
  requestSize = 0,
  bytesPerSecond = 0,
  errorStatusHandler = async (response) => {
    throw new Error(`bad response ${response.statusCode} (${response.statusMessage})`);
  },
  chunkTransform,
}) => {
  filepath = resolveSafeFilepath(filepath);
  const filedir = dirname(filepath);
  if (filedir && filedir !== "." && !(await tryAccess(filedir))) {
    await fsMkdirAsync(filedir, { recursive: true });
  }
  if (await tryAccess(filepath)) {
    console.log(`file exists ${filepath}`);
    return [filepath];
  }
  console.log(`loading file ${filepath}`);

  let totalLoaded = 0;
  let totalLength = 0;

  chunkTransform && chunkTransform.initialize();
  const filepathPartial = `${filepath}${PARTIAL_SUFFIX}`;
  const partialExists = await tryAccess(filepathPartial);

  if (partialExists) {
    const fileIn = fs.createReadStream(filepathPartial);
    for await (const chunk of fileIn) {
      chunkTransform && (await chunkTransform.update(chunk));
      totalLoaded += chunk.length;
    }
    fileIn.destroy();
  }

  let fileOut = null;
  let completed = true;

  try {
    for (;;) {
      const contentLoadStartTime = Date.now();
      let contentLoadElapsedTime = 0;
      let contentRangeFrom = 0;
      let contentRangeTo = 0;
      let contentLoaded = 0;
      let contentLength = 0;
      let dots = 0;

      const requestHeaders = { ...headers };
      if (requestSize > 0) {
        requestHeaders.range = `bytes=${totalLoaded}-${totalLoaded + requestSize - 1}`;
      } else if (totalLoaded > 0) {
        requestHeaders.range = `bytes=${totalLoaded}-`;
      }

      const response = await _requestWithRedirects(url, requestHeaders);

      if (response.statusCode >= 400) {
        response.resume();
        if (await errorStatusHandler(response)) {
          continue;
        } else {
          completed = false;
          break;
        }
      }

      if (response.statusCode === 200 && totalLoaded > 0) {
        if (fileOut) {
          await fileOut.close();
          fileOut = null;
        }
        totalLoaded = 0;
        chunkTransform && chunkTransform.initialize();
      }
      fileOut = fileOut ?? (await fs.promises.open(filepathPartial, totalLoaded > 0 ? "a" : "w"));

      [contentRangeFrom, contentRangeTo, totalLength] = _parseContentRange(
        response.headers["content-range"],
        response.headers["content-length"],
      );
      if (Number.isFinite(totalLength) && contentRangeFrom === 0 && contentRangeTo + 1 === totalLength) {
        console.info(`receiving ${readableBytes(totalLength)}`);
      } else if (Number.isFinite(contentRangeFrom) && Number.isFinite(contentRangeTo) && Number.isFinite(totalLength)) {
        console.info(
          `receiving from ${readableBytes(contentRangeFrom)} to ${readableBytes(contentRangeTo + 1)} of ${readableBytes(
            totalLength,
          )}`,
        );
      }

      contentLength =
        Number.isFinite(contentRangeFrom) && Number.isFinite(contentRangeTo)
          ? contentRangeTo - contentRangeFrom + 1
          : NaN;
      const showProgress = Number.isFinite(contentLength) && contentLength > 0;

      // Prepare dots
      if (showProgress) {
        process.stdout.write("[");
        cursorForward(MAX_DOTS);
        process.stdout.write("]");
        cursorBackward(MAX_DOTS + 1);
      }

      for await (const chunk of response) {
        await _writeChunk(fileOut, chunkTransform ? chunkTransform.update(chunk) : chunk);
        contentLoaded += chunk.length;

        // Console update
        if (showProgress) {
          const contentLoadedDots = (contentLoaded / contentLength) * MAX_DOTS;
          while (contentLoadedDots > dots) {
            dots++;
            process.stdout.write(".");
          }
        }

        // Throttling
        contentLoadElapsedTime = Date.now() - contentLoadStartTime;
        let sleeptime = bytesPerSecond === 0 ? 0 : (contentLoaded / bytesPerSecond) * 1000 - contentLoadElapsedTime;
        if (sleeptime > 0) {
          await sleep(sleeptime);
        }
      }
      totalLoaded += contentLoaded;
      if (showProgress) {
        process.stdout.write("\n");
      }

      if (
        requestSize === 0 ||
        (Number.isFinite(totalLength) && contentRangeTo + 1 >= totalLength) ||
        contentLoaded === 0 ||
        contentLoaded < requestSize
      ) {
        break;
      }
    }
    if (fileOut && completed && chunkTransform) {
      await _writeChunk(fileOut, chunkTransform.finalize());
    }
  } finally {
    if (fileOut) {
      await fileOut.close();
    }
  }

  if (!completed) {
    return [];
  }

  await fsRenameAsync(filepathPartial, filepath);
  return [filepath];
};

module.exports = {
  commonload,
};
