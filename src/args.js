import pathlib from "node:path";
import { format, parseArgs as nodeParseArgs } from "node:util";
import { assert } from "./helper.js";
import pkg from "../package.json" with { type: "json" };

const { version } = pkg;

const usageText = (execPath = process.argv[1]) => {
  const execPathInfo = pathlib.parse(execPath);
  return format(
    `
usage: %s [<options>]

options:
  --queue FILE       links to download (defaults to queue.txt)
  --history FILE     links and files that were processed (defaults to queue_history.txt)
  --restore FILE     restore queue before starting for debugging (defaults to queue_restore.txt)
  --retries NUMBER   number of retries for failing downloads (defaults to 3)
  --limit NUMBER     bytes per second limit for download (defaults to 0, no limit)
  --router TYPE      router for ip refreshing, e.g. fritzbox
  --flatten          ignore directories
`,
    execPathInfo.name,
  );
};

const versionText = () => `version ${version}`;

const _parseNonNegativeNumber = (value, optionName, { integer = false } = {}) => {
  assert(typeof value === "string" && value.trim().length > 0, `option --${optionName} requires a number`);
  const parsed = Number(value);
  assert(
    Number.isFinite(parsed) && parsed >= 0 && (!integer || Number.isInteger(parsed)),
    `option --${optionName} must be a non-negative ${integer ? "integer" : "number"}, got '${value}'`,
  );
  return parsed;
};

const _parseNonEmptyString = (value, optionName) => {
  assert(typeof value === "string" && value.trim().length > 0, `option --${optionName} has no associated argument`);
  return value;
};

const parseArgs = (args) => {
  const { values } = nodeParseArgs({
    args,
    strict: true,
    allowPositionals: false,
    options: {
      help: { type: "boolean", default: false },
      version: { type: "boolean", default: false },
      flatten: { type: "boolean", default: false },
      queue: { type: "string" },
      history: { type: "string" },
      restore: { type: "string" },
      retries: { type: "string" },
      limit: { type: "string" },
      router: { type: "string" },
    },
  });

  const queueFile = values.queue !== undefined ? _parseNonEmptyString(values.queue, "queue") : "queue.txt";
  const retainFile = "queue_retain.txt";
  const historyFile =
    values.history !== undefined ? _parseNonEmptyString(values.history, "history") : "queue_history.txt";
  const restoreFile =
    values.restore !== undefined ? _parseNonEmptyString(values.restore, "restore") : "queue_restore.txt";
  const retries =
    values.retries !== undefined ? _parseNonNegativeNumber(values.retries, "retries", { integer: true }) : 3;
  const limit = values.limit !== undefined ? _parseNonNegativeNumber(values.limit, "limit") : 0;
  const routername = values.router !== undefined ? _parseNonEmptyString(values.router, "router") : null;

  return {
    help: values.help,
    version: values.version,
    flatten: values.flatten,
    queueFile,
    retainFile,
    historyFile,
    restoreFile,
    retries,
    limit,
    routername,
  };
};

export { versionText, usageText, parseArgs };
