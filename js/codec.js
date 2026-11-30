const SHA = "SHA-256";
const PAD = 512;
const TAG = new TextEncoder().encode("mda-seal-v3");
const HARD = String.fromCharCode(22256, 38627);
let materialPromise = null;

function parts() {
  const raw = globalThis.MDA_SEAL_PARTS;
  if (!raw || raw.length < 3) throw new Error("缺少密封金鑰");
  return [0, 1, 2].map(function (index) { return Uint8Array.from(raw[index]); });
}

function concat(list) {
  let size = 0;
  list.forEach(function (item) { size += item.length; });
  const out = new Uint8Array(size);
  let offset = 0;
  list.forEach(function (item) { out.set(item, offset); offset += item.length; });
  return out;
}

function sha256(bytes) {
  return crypto.subtle.digest(SHA, bytes).then(function (buf) { return new Uint8Array(buf); });
}

function material() {
  if (!materialPromise) {
    const got = parts();
    materialPromise = sha256(concat([got[0], got[1], got[2], TAG]));
  }
  return materialPromise;
}

async function keystream(itemId, field, size) {
  const mat = await material();
  const ident = new TextEncoder().encode(String(itemId));
  const name = new TextEncoder().encode(String(field));
  const chunks = [];
  let counter = 0;
  let got = 0;
  while (got < size) {
    const ctr = new Uint8Array(4);
    new DataView(ctr.buffer).setUint32(0, counter, false);
    chunks.push(await sha256(concat([mat, ident, new Uint8Array([0]), name, ctr])));
    got += 32;
    counter += 1;
  }
  return concat(chunks).slice(0, size);
}

function bytesFromBase64(payload) {
  const text = atob(String(payload || ""));
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) out[i] = text.charCodeAt(i);
  return out;
}

export async function openField(payload, itemId, field) {
  const raw = bytesFromBase64(payload);
  const stream = await keystream(itemId, field, raw.length);
  const mixed = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) mixed[i] = raw[i] ^ stream[i];
  const text = new TextDecoder().decode(mixed).replace(/\s+$/, "");
  return JSON.parse(text);
}

export async function signState(text) {
  const mat = await material();
  const digest = await sha256(concat([mat, new TextEncoder().encode("\n" + String(text))]));
  let hex = "";
  for (let i = 0; i < digest.length; i += 1) hex += digest[i].toString(16).padStart(2, "0");
  return hex;
}

export async function verifyState(text, mac) {
  if (typeof mac !== "string" || mac.length !== 64) return false;
  const got = await signState(text);
  let diff = 0;
  for (let i = 0; i < got.length; i += 1) diff |= got.charCodeAt(i) ^ mac.charCodeAt(i);
  return diff === 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(text) {
  let h = 2166136261;
  const s = String(text);
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function shuffle(list, rand) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function separateHard(day1, day2, hardIds, trueSet) {
  function move(from, to) {
    const found = hardIds.filter(function (id) { return from.indexOf(id) !== -1; });
    if (found.length < 2) return;
    const moving = found[1];
    const fromIndex = from.indexOf(moving);
    let toIndex = -1;
    for (let i = 0; i < to.length; i += 1) {
      if (hardIds.indexOf(to[i]) === -1 && !trueSet.has(to[i])) toIndex = i;
    }
    if (toIndex < 0) return;
    const tmp = to[toIndex];
    to[toIndex] = from[fromIndex];
    from[fromIndex] = tmp;
  }
  move(day1, day2);
  move(day2, day1);
}

export async function splitDays(messages, seedText) {
  const trues = [];
  const falses = [];
  const hardIds = [];
  for (let i = 0; i < messages.length; i += 1) {
    const item = messages[i];
    const answer = await openField(item.sealed.answer, item.id, "answer");
    const teacher = await openField(item.sealed.teacher, item.id, "teacher");
    if (answer.truth) trues.push(item.id);
    else falses.push(item.id);
    if (teacher.difficulty === HARD) hardIds.push(item.id);
  }
  const half = messages.length / 2;
  if (trues.length !== half || falses.length !== half) throw new Error("draw");
  const rand = mulberry32(hashSeed(seedText));
  let day1 = [];
  let day2 = [];
  const trueSet = new Set(trues);
  const low = messages.length / half;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const trueCount = low + Math.floor(rand() * (low + 1));
    const t = shuffle(trues, rand);
    const f = shuffle(falses, rand);
    day1 = shuffle(t.slice(0, trueCount).concat(f.slice(0, 6 - trueCount)), rand);
    day2 = shuffle(t.slice(trueCount).concat(f.slice(6 - trueCount)), rand);
    const together = hardIds.length === 2 && (
      (day1.indexOf(hardIds[0]) !== -1 && day1.indexOf(hardIds[1]) !== -1) ||
      (day2.indexOf(hardIds[0]) !== -1 && day2.indexOf(hardIds[1]) !== -1)
    );
    if (!together) return { day1: day1, day2: day2 };
  }
  separateHard(day1, day2, hardIds, trueSet);
  return { day1: day1, day2: day2 };
}
