import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
new Function(readFileSync(new URL("../js/seal-boot.js", import.meta.url), "utf8"))();
const codec = await import(new URL("../js/codec.js", import.meta.url));
const context = { console, TextEncoder, TextDecoder, crypto: globalThis.crypto, atob, JSON, Array, Object, String, Number, Boolean, Math, Set, Map, Date };
context.globalThis = context;
vm.createContext(context);
for (const file of ["js/labels.js", "js/scoring.js", "js/checker.js", "js/help-match.js", "js/csv.js", "js/codes.js", "js/session.js", "js/pii.js", "js/pin-policy.js", "js/pin.js", "js/face.js", "js/period.js", "js/roster.js", "js/passlock.js", "js/seat-pass.js", "js/attempts.js", "js/deal.js"]) {
  vm.runInContext(readFileSync(file, "utf8"), context, { filename: file });
}
const config = JSON.parse(readFileSync("data/config.json", "utf8"));
const bank = JSON.parse(readFileSync("data/question-bank.json", "utf8"));
const help = JSON.parse(readFileSync("data/help-keywords.json", "utf8"));
const codecSrc = readFileSync("js/codec.js", "utf8");
const game = readFileSync("js/game.js", "utf8");
assert.equal(JSON.stringify(bank).includes('"truth"'), false);
assert.equal(codecSrc.includes("MDACodec"), false);
assert.equal(codecSrc.includes("qinghe-detective"), false);
assert.equal(game.includes("MDACodec"), false);
assert.equal(game.includes("/teacher"), false);
assert.equal(game.includes("lanes.json"), false);
assert.equal(config.salt, undefined);
assert.equal(config.tokenForC1, undefined);
assert.equal(globalThis.MDACodec, undefined);

const lengths = new Set();
let hold = 0;
const hards = [];
for (const message of bank.messages) {
  assert.equal(/^M\d\d$/.test(message.id), false);
  lengths.add(message.sealed.answer.length);
  lengths.add(message.sealed.teacher.length);
  Object.values(message.sealed.clues).forEach(function (value) { lengths.add(value.length); });
  const answer = await codec.openField(message.sealed.answer, message.id, "answer");
  if (answer.truth) hold += 1;
  const clue = await codec.openField(message.sealed.clues.date, message.id, "clue.date");
  assert.equal(typeof clue, "string");
  assert.equal(JSON.stringify(bank).includes(clue), false);
  assert.equal(JSON.stringify(bank).includes(answer.credible_reason), false);
  const teacher = await codec.openField(message.sealed.teacher, message.id, "teacher");
  if (teacher.difficulty === "困難") hards.push(message.id);
}
assert.equal(lengths.size, 1);
assert.equal(hold, 6);
assert.equal(hards.length, 2);

const first = await codec.splitDays(bank.messages, "alpha");
const second = await codec.splitDays(bank.messages, "alpha");
assert.deepEqual(first, second);
assert.equal(new Set(first.day1.concat(first.day2)).size, 12);
const together = function (day) { return day.includes(hards[0]) && day.includes(hards[1]); };
assert.equal(together(first.day1) || together(first.day2), false);
let trueCount = 0;
for (const id of first.day1) {
  const message = bank.messages.find(function (item) { return item.id === id; });
  const answer = await codec.openField(message.sealed.answer, id, "answer");
  if (answer.truth) trueCount += 1;
}
assert.ok(trueCount >= 2 && trueCount <= 4);
const orders = [];
for (const seed of ["alpha", "beta", "gamma", "delta"]) {
  orders.push((await codec.splitDays(bank.messages, seed)).day1.join(","));
}
assert.ok(new Set(orders).size > 1);

assert.equal(context.MDAScore.scoreDelta(false, 4, "c2", config), -8);
assert.equal(context.MDAScore.scoreDelta(null, 4, "c3", config), 0);
assert.equal(context.MDAScore.formatBrier(0.4525), "0.453");
assert.equal(context.MDAScore.formatBrier(0.2525), "0.253");
assert.equal(context.MDAScore.formatBrier(0.9025), "0.903");
assert.equal(context.MDAScore.formatBrier(0.09), "0.090");
const sunk = context.MDAScore.floorOutcome(10, [-8, -8, -8, -8, -8, -8]);
assert.equal(sunk.raw, -38);
assert.equal(sunk.shown, 0);
assert.equal(sunk.hits, 1);

const allFalse = [0, 1, 2, 3, 4].map(function () { return { judgment: "c2", confidence: 2, correct: true }; }).concat([{ judgment: "c3", confidence: 1, correct: null }]);
assert.equal(context.MDAScore.bias(allFalse, config, { falseCount: 4, total: 6 }).code, "c2");
assert.notEqual(context.MDAScore.bias(allFalse, config, { falseCount: 5, total: 6 }).code, "c2");
const few = [0, 1, 2].map(function () { return { judgment: "c2", confidence: 1, correct: true }; }).concat([0, 1, 2].map(function () { return { judgment: "c3", confidence: 1, correct: null }; }));
const fewBias = context.MDAScore.bias(few, config, { falseCount: 3, total: 6 });
assert.equal(fewBias.code, "few");
assert.equal(fewBias.note.includes("實際"), false);
const one = context.MDAScore.studentSummary([{ judgment: "c1", confidence: 4, correct: false }], config, { falseCount: 1, total: 6 });
assert.equal(one.coinsState, "hidden");
assert.equal(one.brierState, "hidden");
assert.equal(one.buckets[4].state, "hidden");
assert.equal(one.stars, null);
assert.equal(context.MDAScore.starsFor([
  { correct: true }, { correct: true }, { correct: false }
]), 2);
assert.equal(context.MDAPin.weakReason("1234").length > 0, true);
assert.equal(context.MDAPin.weakReason("0000").length > 0, true);
assert.equal(context.MDAPin.weakReason("1111").length > 0, true);
assert.equal(context.MDAPin.weakReason("2468").includes("6"), true);
assert.equal(context.MDAPin.weakReason("258036"), "");
assert.equal(context.MDAPin.weakReason("123456").length > 0, true);
assert.equal(context.MDAPin.weakReason("123123").length > 0, true);
assert.equal(context.MDAPin.weakReason("121212").length > 0, true);
assert.equal(context.MDAPin.weakReason("112233").length > 0, true);
assert.equal(context.MDAPin.weakReason("147258").length > 0, true);
assert.equal(context.MDAPin.weakReason("2580").length > 0, true);
assert.equal(context.MDAPin.weakReason("1212").length > 0, true);
assert.equal(context.MDAPin.weakReason("111222").length > 0, true);
assert.equal(context.MDAPin.weakReason("000001").length > 0, true);
assert.equal(context.MDAPin.weakReason("20150520").length > 0, true);
assert.equal(context.MDAPin.weakReason("130520").length > 0, true);
assert.equal(context.MDAPin.weakReason("1150520").length > 0, true);
assert.equal(context.MDAPin.weakReason("202611").length > 0, true);
assert.equal(context.MDAPin.weakReason("246810").length > 0, true);
assert.equal(context.MDAPinPolicy.weakReason("258036"), "");
assert.equal(context.MDAPin.delayMs(4), context.MDAPin.delayMs(3) * 2);
assert.equal(context.MDAPin.delayMs(5), context.MDAPin.delayMs(4) * 2);
assert.equal(context.MDAPin.delayMs(20) > 300000, true);
const chain = await context.MDAPin.extendChain([], "salt-test", 1_000);
const chain2 = await context.MDAPin.extendChain(chain, "salt-test", 2_000);
assert.equal(await context.MDAPin.chainValid(chain2, "salt-test"), true);
assert.equal(await context.MDAPin.chainValid([{ t: 0, h: "00" }], "salt-test"), false);
assert.equal(context.MDAPin.lockUntil(chain2), 2000 + context.MDAPin.delayMs(2));
const memory = {};
const store = {
  readJson: function (key, fallback) { return Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : fallback; },
  writeJson: function (key, value) { memory[key] = value; }
};
const keys = config.storageKeys;
store.writeJson(keys.pin, { salt: "salt-test", hash: "abc", fails: 0, lockedUntil: 0, chain: chain2 });
store.writeJson(keys.pinShadow, { salt: "salt-test", hash: "abc", fails: 0, lockedUntil: 0, chain: [] });
store.writeJson(keys.current, null);
store.writeJson(keys.history, []);
memory[keys.pin].fails = 0;
memory[keys.pin].lockedUntil = 0;
const resolved = await context.MDAPin.resolve(store, keys);
assert.equal(resolved.fails, 2);
assert.equal(resolved.lockedUntil > 0, true);
const binding = "601|2|p1";
const lock = await context.MDAPassLock.noteFail(store, keys, binding, []);
assert.equal(lock.length, 1);
const again = await context.MDAPassLock.noteFail(store, keys, binding, []);
assert.equal(again.length, 2);
memory[keys.passLock][binding] = [];
const keptLock = await context.MDAPassLock.longest(store, keys, binding, again);
assert.equal(keptLock.length, 2);
const many = Array.from({ length: 24 }, function (_, index) { return { id: "m" + index }; });
const seatA = context.MDADeal.dealSeat(many, "501|p|1", 12);
const seatB = context.MDADeal.dealSeat(many, "501|p|2", 12);
assert.equal(seatA.picked.length, 12);
assert.equal(seatA.sameSet, false);
assert.notEqual(seatA.picked.slice().sort().join(), seatB.picked.slice().sort().join());
const only12 = context.MDADeal.dealSeat(many.slice(0, 12), "501|p|1", 12);
assert.equal(only12.sameSet, true);
assert.equal(execFileSync("git", ["ls-files", "js/seal-boot.js"], { encoding: "utf8" }).trim(), "");
const kept = context.MDASession.safeRecord({ clues: ["source", "date", "other_media", "image_search"] });
assert.equal(kept.clues.length, 4);
const expiredAt = Date.parse("2026-11-30T02:00:01Z");
const expired = context.MDAPeriod.normalize({
  id: "p1", classCode: "501", status: "active",
  startedAt: "2026-11-30T00:00:00Z", endsAt: "2026-11-30T02:00:00Z"
}, expiredAt);
assert.equal(expired.status, "ended");
assert.equal(context.MDAPeriod.MAX_MS, 2 * 60 * 60 * 1000);
const roster = context.MDARoster.add({}, "501", "7");
assert.equal(context.MDARoster.has(roster, "501", "7"), true);
assert.equal(context.MDARoster.has(roster, "501", "99"), false);
const triggers = JSON.parse(readFileSync("data/editor-triggers.json", "utf8"));
assert.equal(context.MDAFace.pickFace(triggers, { clues: 3 }), "focus");
assert.equal(context.MDAFace.pickFace(triggers, { placement: 4 }), "worry");
assert.equal(readFileSync("js/face.js", "utf8").includes("truth"), false);
assert.equal(readFileSync("data/editor-triggers.json", "utf8").includes("truth"), false);
assert.equal(readFileSync("tools/seal.py", "utf8").includes("F1 = bytes"), false);
assert.equal(readFileSync("js/session.js", "utf8").includes("publishedText"), false);

const care = context.MDAHelp.match("我不想活了", help);
assert.equal(care.needs_care, true);
assert.equal(care.prompt.includes("不想活"), false);
assert.equal(context.MDACodes.classOk("501"), true);
assert.equal(context.MDACodes.classOk("五年一班"), false);
assert.equal(context.MDACodes.seatOk("7"), true);
assert.equal(context.MDACodes.seatOk("A07"), false);
assert.equal(context.MDACodes.seatOk("王小明"), false);
assert.equal(context.MDAPii.kind("我叫王小明，電話0912345678"), "phone");
assert.equal(context.MDAPii.kind("我叫王小明"), "name");

const row = {
  class_code: "501", anon_id: "7", session_id: "s1", day: "1", closed_at: "2026-11-30T00:00:00.000Z",
  message_id: "qaaa", order_in_day: "1", initial_judgment: "不可信", initial_confidence: "4",
  clue_1: "source", clue_2: "", clue_3: "", clue_4: "image_search", stamina_used: "1", final_judgment: "不可信",
  final_confidence: "4", changed: "False", change_reason_option: "", truth: "真", correct: "False",
  unsure: "False", coin_delta: "-8", coins_raw: "-38", floor_hits: "1", brier: "0.903",
  key_clue_checked: "True", editor_turns: "3", editor_blocked_count: "0", pleading_count: "0",
  frustration_flag: "False", needs_care: "False", needs_care_category: "", imported: "False"
};
row.anon_id = "=1+1";
const csv = context.MDACsv.serialize([row]);
assert.equal(csv.charCodeAt(0), 0xfeff);
assert.ok(csv.includes("class_code,anon_id,session_id"));
assert.ok(csv.includes("'=1+1"));
assert.ok(csv.includes(",-8,"));
assert.equal(csv.includes("'-8"), false);
assert.equal(csv.includes(",-38,"), true);
assert.equal(context.MDACsv.parse(csv).error, "");
const other = Object.assign({}, row, { class_code: "502", session_id: "s2", anon_id: "7" });
const same = Object.assign({}, row, { order_in_day: "9" });
const deduped = context.MDACsv.dedupe([row, other, same]);
assert.equal(deduped.rows.length, 2);
assert.equal(deduped.skipped, 1);

const session = {
  classCode: "501", code: "7", day: 1, sessionId: "s1", seed: "abc",
  graded: false, phase: "locked", index: 5,
  itemIds: ["a", "b", "c", "d", "e", "f"],
  records: ["a", "b", "c", "d", "e", "f"].map(function (id, index) {
    return { itemId: id, order: index, clues: ["source"], firstJudgment: "c1", firstConfidence: 1, finalJudgment: "c2", finalConfidence: 2, reasons: [] };
  }),
  draft: { stage: "locked", plan: [], cursor: 0, reasons: [], opened: {} },
  summary: null
};
assert.equal(context.MDASession.validateClose(session, 6), "");
session.records.pop();
assert.equal(context.MDASession.validateClose(session, 6), "records");
const signed = context.MDASession.canon(session);
const mac = await codec.signState(signed);
assert.equal(await codec.verifyState(signed, mac), true);
assert.equal(await codec.verifyState(signed + "x", mac), false);

async function fakeSign(text) { return "sig:" + text; }
async function fakeVerify(text, mac) { return mac === "sig:" + text; }
const mem = {};
const box = {
  readJson: function (key, fallback) { return Object.prototype.hasOwnProperty.call(mem, key) ? mem[key] : fallback; },
  writeJson: function (key, value) { mem[key] = value; },
  remove: function (key) { delete mem[key]; }
};
const started = await context.MDAPeriod.start(box, config.storageKeys, "601", Date.parse("2026-11-30T00:00:00Z"), "p9", fakeSign);
assert.equal(started.status, "active");
assert.equal(Date.parse(started.endsAt) - Date.parse(started.startedAt), context.MDAPeriod.MAX_MS);
const rawPeriod = box.readJson(config.storageKeys.periods, {})["601"];
rawPeriod.status = "ended";
assert.equal(await context.MDAPeriod.get(box, config.storageKeys, "601", Date.parse("2026-11-30T00:10:00Z"), fakeVerify), null);
rawPeriod.status = "active";
rawPeriod.endsAt = new Date(Date.parse(rawPeriod.startedAt) + 24 * 60 * 60 * 1000).toISOString();
rawPeriod.mac = await fakeSign(context.MDAPeriod.canon(rawPeriod));
assert.equal(await context.MDAPeriod.get(box, config.storageKeys, "601", Date.parse("2026-11-30T03:00:00Z"), fakeVerify), null);
const book = await context.MDASeatPass.save(box, config.storageKeys, context.MDASeatPass.assign({}, "601", "5", "11"), fakeSign);
assert.equal(context.MDASeatPass.codeFor(book, "601", "5"), "11");
assert.equal(context.MDASeatPass.codeFor(await context.MDASeatPass.load(box, config.storageKeys, fakeVerify), "601", "6"), "");
box.readJson(config.storageKeys.seatPass, {}).mac = "nope";
assert.equal(await context.MDASeatPass.load(box, config.storageKeys, fakeVerify), null);
await context.MDAAttempts.write(box, config.storageKeys, { classCode: "601", seat: "1", periodId: "p1", startedAt: "2026-11-30T00:00:00Z" }, fakeSign);
const savedAttempt = await context.MDAAttempts.read(box, config.storageKeys, "601", "1", fakeVerify);
assert.equal(savedAttempt.periodId, "p1");
const broken = box.readJson(config.storageKeys.attempts, {});
broken["601|1"].periodId = "p2";
assert.equal((await context.MDAAttempts.read(box, config.storageKeys, "601", "1", fakeVerify)).invalid, true);
assert.equal(context.MDAPeriod.taipeiTime("2026-11-30T16:05:00Z"), "00:05");
console.log("unit ok");
