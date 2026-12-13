import { commonload } from "./common.js";

const load = (url, urlParts, { limit }) => {
  const filename = urlParts.pathname.replace(/^\//, "").replace(/[^.\w]/g, "-");
  return commonload({ filepath: filename, url, bytesPerSecond: limit });
};

export default {
  name: import.meta.filename.slice(import.meta.dirname.length + 1, -3),
  load,
};
