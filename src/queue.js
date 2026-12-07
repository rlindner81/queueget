"use strict";

const newFilestack = require("./filestack");
const { sleep, tryAccess, readableBytes } = require("./helper");
const loaders = require("./loader");
const routers = require("./router");

const RETRY_FREQUENCY = 60;

const _getAdapter = (name, collection) =>
  Object.prototype.hasOwnProperty.call(collection, name)
    ? collection[name]
    : Object.prototype.hasOwnProperty.call(collection, "fallback")
      ? collection.fallback
      : null;

const _decodeBase64UrlEntry = (entry) => {
  if (entry.length < 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(entry)) {
    return null;
  }
  const decoded = Buffer.from(entry, "base64").toString("utf8").trim();
  return /^https?:\/\/\S+/.test(decoded) ? decoded : null;
};

const queue = async ({ flatten, queueFile, retainFile, historyFile, restoreFile, retries = 3, limit, routername }) => {
  const router = _getAdapter(routername, routers);
  if (router != null) {
    console.log(`using router ${router.name}`);
  }
  if (limit !== 0) {
    console.log(`using limit ${readableBytes(limit)} per second`);
  }

  const queueStack = newFilestack(queueFile);
  if (restoreFile !== null && (await tryAccess(restoreFile))) {
    await queueStack.restore(restoreFile);
    console.log(`restored queue ${restoreFile}`);
  }
  if (!(await tryAccess(queueFile))) {
    console.error(`error: could not find queue file ${queueFile}`);
    process.exitCode = 1;
    return;
  }
  console.log(`loading queue ${queueFile} (${await queueStack.size()})`);
  if (retainFile !== null && (await tryAccess(retainFile))) {
    const retainStack = newFilestack(retainFile);
    const entries = await retainStack.unflush();
    await queueStack.pushBottom(...entries);
    console.log(`added retained queue (${entries.length})`);
  }

  const historyStack = newFilestack(historyFile);
  console.log(`saving history ${historyFile}`);

  for (;;) {
    const entry = await queueStack.peek();
    if (entry === null) {
      break;
    }
    const decodedEntry = _decodeBase64UrlEntry(entry);
    if (decodedEntry !== null) {
      await queueStack.remove(entry);
      await queueStack.pushTop(decodedEntry);
      continue;
    }

    const urlMatch = /^https?:\/\/\S+/.exec(entry);
    if (urlMatch === null) {
      await queueStack.remove(entry);
      continue;
    }
    const [url] = urlMatch;
    let urlParts;
    try {
      urlParts = new URL(url);
    } catch (err) {
      console.error(`error: could not parse url ${url}`);
      await queueStack.remove(entry);
      continue;
    }
    const { hostname } = urlParts;
    let filenames = null;
    let succeeded = false;
    for (let retry = 1; ;) {
      try {
        const loader = _getAdapter(hostname, loaders);
        console.info(`using hoster ${loader.name} for ${url}`);
        filenames = await loader.load(url, urlParts, { flatten, queueStack, limit, router });
        succeeded = true;
        break;
      } catch (err) {
        console.error(err.stack || err.message);
        if (++retry <= retries) {
          console.warn(`waiting ${RETRY_FREQUENCY}sec for try ${retry} of ${retries}`);
          await sleep(RETRY_FREQUENCY);
        } else {
          break;
        }
      }
    }
    await queueStack.remove(entry);
    if (!succeeded) {
      await historyStack.pushTop(`# FAILED: ${entry}`, "");
    } else if (filenames && Array.isArray(filenames) && filenames.length > 0) {
      await historyStack.pushTop(entry, ...filenames, "");
    } else {
      await historyStack.pushTop(entry, "");
    }
  }
};

module.exports = queue;
