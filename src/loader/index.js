"use strict";

const gofile = require("./gofile-io");

module.exports = {
  "www.filefactory.com": require("./www-filefactory-com"),
  "1fichier.com": require("./1fichier-com"),
  "mega.nz": require("./mega-nz"),
  "gofile.io": gofile,
  "www.gofile.io": gofile,
  fallback: require("./fallback"),
};
