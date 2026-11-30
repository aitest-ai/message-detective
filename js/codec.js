(function (root) {
  var SALT = "qinghe-detective-v2";

  function bytesFromBase64(payload) {
    var binary = atob(payload);
    var raw = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) raw[i] = binary.charCodeAt(i);
    return raw;
  }

  async function sha256Bytes(text) {
    var data = new TextEncoder().encode(text);
    var buf = await crypto.subtle.digest("SHA-256", data);
    return new Uint8Array(buf);
  }

  async function unseal(payload, itemId, field) {
    var raw = bytesFromBase64(payload);
    var key = await sha256Bytes(SALT + itemId + field);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i += 1) out[i] = raw[i] ^ key[i % key.length];
    return JSON.parse(new TextDecoder().decode(out));
  }

  root.MDACodec = { SALT: SALT, unseal: unseal };
})(typeof globalThis !== "undefined" ? globalThis : this);
