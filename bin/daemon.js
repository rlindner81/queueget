#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { spawn } from "node:child_process";

const open = promisify(fs.open);
const close = promisify(fs.close);
const readFile = promisify(fs.readFile);
const writeFile = promisify(fs.writeFile);
const unlink = promisify(fs.unlink);

const PID_FILE = "queueget.pid";
const LOG_FILE = "queueget.txt";
const SCRIPT = path.join(import.meta.dirname, "cli.js");

const _parsePid = (content) => {
  const trimmed = String(content).trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const pid = Number(trimmed);
  return Number.isSafeInteger(pid) && pid > 0 ? pid : null;
};

const _kill = (pid) => {
  if (Number.isSafeInteger(pid) && pid > 0) {
    process.kill(pid);
  }
};

const _isStopCommand = (command) => typeof command === "string" && /^(stop|kill)$/i.test(command);

const main = async () => {
  const [command] = process.argv.slice(2);
  try {
    const pid = _parsePid((await readFile(PID_FILE)).toString());
    _kill(pid);
  } catch {
    // ignore missing or stale pid file
  }
  try {
    await unlink(PID_FILE);
  } catch {
    // ignore missing pid file
  }

  if (_isStopCommand(command)) {
    console.log("stopping queuegetd");
    process.exit(0);
  }

  const foutlog = await open(LOG_FILE, "w");
  try {
    const child = spawn(process.execPath, [SCRIPT].concat(process.argv.slice(2)), {
      stdio: ["ignore", foutlog, foutlog],
      detached: true,
    });
    await writeFile(PID_FILE, String(child.pid));
    child.unref();
  } finally {
    await close(foutlog);
  }
};

if (import.meta.main) {
  main();
}

export { _parsePid, _kill, _isStopCommand };
