"use strict";

const vm = require("vm");
const { sep: pathSep } = require("path");
const { commonload } = require("./common");
const { request } = require("../request");

const API_BASE_URL = "https://api.gofile.io";
const WT_SCRIPT_URL = "https://gofile.io/js/wt.obf.js";
const USER_AGENT = "Mozilla/5.0";
const LANGUAGE = "en-US";
const WT_CACHE_TTL_MS = 60 * 60 * 1000;
const PAGE_SIZE = 100;

let cachedToken = null;
let cachedWtGenerator = null;
let cachedWtFetchedAt = 0;

const _resetCache = () => {
  cachedToken = null;
  cachedWtGenerator = null;
  cachedWtFetchedAt = 0;
};

const _getAccountToken = async () => {
  if (cachedToken) {
    return cachedToken;
  }
  const response = await request({
    method: "POST",
    url: `${API_BASE_URL}/accounts`,
    headers: {
      "User-Agent": USER_AGENT,
    },
  });
  if (response.statusCode >= 400 || response.data?.status !== "ok" || !response.data?.data?.token) {
    const apiStatus = response.data?.status || `HTTP ${response.statusCode}`;
    throw new Error(`failed to create gofile guest account (${apiStatus})`);
  }
  cachedToken = response.data.data.token;
  return cachedToken;
};

const _getWebsiteToken = async (accountToken) => {
  if (!cachedWtGenerator || Date.now() - cachedWtFetchedAt > WT_CACHE_TTL_MS) {
    const response = await request({
      url: WT_SCRIPT_URL,
      headers: {
        "User-Agent": USER_AGENT,
      },
    });
    if (response.statusCode !== 200 || typeof response.data !== "string") {
      throw new Error(`failed to fetch gofile website token script (HTTP ${response.statusCode})`);
    }
    const context = vm.createContext({
      navigator: { userAgent: USER_AGENT, language: LANGUAGE },
      Date,
      Math,
      Array,
      String,
      parseInt,
      decodeURIComponent,
    });
    vm.runInContext(response.data, context, { timeout: 5000 });
    if (typeof context.generateWT !== "function") {
      throw new Error("gofile website token script did not define generateWT");
    }
    cachedWtGenerator = context.generateWT;
    cachedWtFetchedAt = Date.now();
  }
  const wt = cachedWtGenerator(accountToken);
  if (typeof wt !== "string" || wt.length === 0) {
    throw new Error("gofile generateWT returned an invalid token");
  }
  return wt;
};

const _fetchContentPage = async (contentId, page, { router }) => {
  let refreshedAuth = false;
  let refreshedIp = false;

  for (;;) {
    const token = await _getAccountToken();
    const wt = await _getWebsiteToken(token);

    const response = await request({
      url: `${API_BASE_URL}/contents/${encodeURIComponent(contentId)}`,
      query: {
        page: String(page),
        pageSize: String(PAGE_SIZE),
        sortField: "name",
        sortDirection: "1",
      },
      headers: {
        Authorization: `Bearer ${token}`,
        "User-Agent": USER_AGENT,
        "X-BL": LANGUAGE,
        "X-Website-Token": wt,
      },
    });

    const apiStatus = response.data?.status;
    if (response.statusCode === 429 || apiStatus === "error-rateLimit") {
      if (router && !refreshedIp) {
        refreshedIp = true;
        console.info("rate limit exceeded refreshing ip");
        await router.refreshIp();
        cachedToken = null;
        continue;
      }
      throw new Error("gofile rate limit exceeded (429)");
    }

    if (
      (response.statusCode === 401 ||
        response.statusCode === 403 ||
        apiStatus === "error-token" ||
        apiStatus === "error-wrongToken") &&
      !refreshedAuth
    ) {
      refreshedAuth = true;
      _resetCache();
      continue;
    }

    if (response.statusCode >= 400 || apiStatus !== "ok" || !response.data?.data) {
      throw new Error(`gofile api error for ${contentId} (${apiStatus || `HTTP ${response.statusCode}`})`);
    }

    return {
      data: response.data.data,
      metadata: response.data.metadata || {},
      token,
    };
  }
};

const _assertFileDownloadable = (item) => {
  if (item.link) {
    return;
  }
  if (item.isCold) {
    throw new Error(`gofile file ${item.name} is in cold storage and cannot be downloaded directly`);
  }
  if (item.overloaded) {
    throw new Error(`gofile server hosting ${item.name} is currently overloaded`);
  }
  throw new Error(`gofile file ${item.name} has no download link`);
};

const _collectFiles = async (contentId, parentPath, { flatten, router }) => {
  const { data, metadata } = await _fetchContentPage(contentId, 1, { router });

  if (data.canAccess === false) {
    if (data.password || data.passwordStatus) {
      throw new Error(`gofile content ${contentId} is password protected`);
    }
    throw new Error(`gofile content ${contentId} is not accessible`);
  }

  if (data.type === "file") {
    _assertFileDownloadable(data);
    return [
      {
        filepath: parentPath ? [parentPath, data.name].join(pathSep) : data.name,
        link: data.link,
      },
    ];
  }

  if (data.type !== "folder") {
    throw new Error(`unknown gofile content type ${data.type}`);
  }

  const folderPath = flatten ? "" : parentPath ? [parentPath, data.name].join(pathSep) : data.name || "";
  const children = [...Object.values(data.children || {})];
  const totalPages = Number(metadata?.totalPages) || 1;

  for (let page = 2; page <= totalPages; page++) {
    const nextPage = await _fetchContentPage(contentId, page, { router });
    children.push(...Object.values(nextPage.data.children || {}));
  }

  const files = [];
  for (const child of children) {
    if (child.type === "file") {
      _assertFileDownloadable(child);
      files.push({
        filepath: folderPath ? [folderPath, child.name].join(pathSep) : child.name,
        link: child.link,
      });
    } else if (child.type === "folder") {
      const childId = child.code || child.id;
      const nested = await _collectFiles(childId, folderPath, { flatten, router });
      files.push(...nested);
    }
  }

  return files;
};

const load = async (url, urlParts, { flatten, limit, router }) => {
  const match = /^\/d\/([^/]+)\/?$/.exec(urlParts.pathname);
  if (!match) {
    throw new Error(`unsupported gofile pathname ${urlParts.pathname}`);
  }
  const contentId = match[1];

  const files = await _collectFiles(contentId, "", { flatten, router });
  files.sort((a, b) => a.filepath.localeCompare(b.filepath));

  const token = await _getAccountToken();
  const downloadHeaders = {
    Cookie: `accountToken=${token}`,
    "User-Agent": USER_AGENT,
  };

  const downloaded = [];
  for (const { filepath, link } of files) {
    const result = await commonload({
      filepath,
      url: link,
      headers: downloadHeaders,
      bytesPerSecond: limit,
    });
    downloaded.push(...result);
  }
  return downloaded;
};

module.exports = {
  name: __filename.slice(__dirname.length + 1, -3),
  load,
  _resetCache,
};
