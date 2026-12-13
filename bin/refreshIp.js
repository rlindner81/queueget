#!/usr/bin/env node

import fritzbox from "../src/router/fritzbox.js";

await fritzbox.refreshIp();
