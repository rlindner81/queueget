#!/usr/bin/env node

import { versionText, usageText, parseArgs } from "../src/args.js";
import queue from "../src/queue.js";

(async () => {
  try {
    const options = parseArgs(process.argv.slice(2));

    if (!options || options.help) {
      return console.info(usageText());
    }

    if (options.version) {
      return console.info(versionText());
    }

    await queue(options);
  } catch (err) {
    console.error("error:", err.stack || err.message);
    process.exitCode = 1;
  }
})();
