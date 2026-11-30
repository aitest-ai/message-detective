(function (root) {
  function read(store, keys) {
    return store.readJson(keys.roster, {}) || {};
  }

  function write(store, keys, roster) {
    store.writeJson(keys.roster, roster || {});
  }

  function list(roster, classCode) {
    var rows = roster && roster[classCode];
    return Array.isArray(rows) ? rows.map(function (seat) { return String(seat); }) : [];
  }

  function has(roster, classCode, seat) {
    return list(roster, classCode).indexOf(String(seat)) !== -1;
  }

  function add(roster, classCode, seat) {
    var copy = Object.assign({}, roster || {});
    var seats = list(copy, classCode);
    var code = String(seat);
    if (seats.indexOf(code) === -1) seats.push(code);
    seats.sort(function (a, b) { return Number(a) - Number(b) || a.localeCompare(b); });
    copy[classCode] = seats;
    return copy;
  }

  function removeSeat(roster, classCode, seat) {
    var copy = Object.assign({}, roster || {});
    copy[classCode] = list(copy, classCode).filter(function (item) { return item !== String(seat); });
    return copy;
  }

  root.MDARoster = {
    read: read,
    write: write,
    list: list,
    has: has,
    add: add,
    removeSeat: removeSeat
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
