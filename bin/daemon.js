#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const { promisify } = require("util");
const { spawn } = require("child_process");

const open = promisify(fs.open);
const close = promisify(fs.close);
const readFile = promisify(fs.readFile);
const writeFile = promisify(fs.writeFile);
const unlink = promisify(fs.unlink);

const PID_FILE = "queueget.pid";
const LOG_FILE = "queueget.txt";
const SCRIPT = path.join(__dirname, "cli.js");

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
    // eslint-disable-next-line no-empty
  } catch (err) {}
  try {
    await unlink(PID_FILE);
    // eslint-disable-next-line no-empty
  } catch (err) {}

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

if (require.main === module) {
  main();
}

module.exports = {
  _parsePid,
  _kill,
  _isStopCommand,
};
