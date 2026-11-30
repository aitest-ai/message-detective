(function (root) {
  function readJson(key, fallback) {
    try {
      const raw = root.localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (err) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    root.localStorage.setItem(key, JSON.stringify(value));
  }

  function remove(key) {
    root.localStorage.removeItem(key);
  }

  root.MDAStore = {
    readJson: readJson,
    writeJson: writeJson,
    remove: remove
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
