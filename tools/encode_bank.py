#!/usr/bin/env python3
"""把明文題庫編成可提交的 data/question-bank.json。

用法（在倉庫根目錄）：
  python3 tools/encode_bank.py /path/to/plain.json data/question-bank.json

明文請放在倉庫外面。這個指令不會把明文寫進 git。
密封方式見 tools/seal.py。所有欄位都補到固定長度，避免從密文長短猜真假。
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seal import seal, unseal

PUBLIC = ["id", "forwarded_by", "sender_type", "message", "has_image", "image_desc", "scene"]
SCENES = {
    "books", "bus", "goose", "hall", "stall", "tree", "bread", "bridge", "river", "dogs",
    "clinic", "cloud", "basket", "lantern", "school",
}


def build(src):
    meta = {k: v for k, v in src["meta"].items() if k not in ("clue_value_scale",)}
    meta["encoding"] = "固定長度密封。這是混淆，不是加密。演算法在前端模組裡，沒有全域解碼函式。"
    messages = sorted(src["messages"], key=lambda item: item["id"])
    out = {"meta": meta, "messages": []}
    for item in messages:
        if item["scene"] not in SCENES:
            raise SystemExit("unknown scene %s" % item["scene"])
        public = {key: item[key] for key in PUBLIC}
        public["sealed"] = {
            "answer": seal(
                {"truth": bool(item["truth"]), "credible_reason": item["credible_reason"]},
                item["id"],
                "answer",
            ),
            "clues": {key: seal(item["clues"][key], item["id"], "clue." + key) for key in item["clues"]},
            "teacher": seal(
                {
                    "key_clues": item["key_clues"],
                    "clue_value": item["clue_value"],
                    "teaching_point": item["teaching_point"],
                    "design_tags": item["design_tags"],
                    "difficulty": item["difficulty"],
                },
                item["id"],
                "teacher",
            ),
        }
        out["messages"].append(public)
    return out


def check(src, public):
    blob = json.dumps(public, ensure_ascii=False)
    if '"truth"' in blob:
        raise SystemExit("public bank contains truth key")
    lengths = {len(item["sealed"]["answer"]) for item in public["messages"]}
    lengths |= {len(item["sealed"]["teacher"]) for item in public["messages"]}
    for item in public["messages"]:
        lengths |= {len(value) for value in item["sealed"]["clues"].values()}
    if len(lengths) != 1:
        raise SystemExit("ciphertext lengths differ: %s" % sorted(lengths))
    truths = []
    for src_item, pub_item in zip(sorted(src["messages"], key=lambda item: item["id"]), public["messages"]):
        answer = unseal(pub_item["sealed"]["answer"], pub_item["id"], "answer")
        if answer["truth"] != bool(src_item["truth"]):
            raise SystemExit("roundtrip truth %s" % pub_item["id"])
        if answer["credible_reason"] != src_item["credible_reason"]:
            raise SystemExit("roundtrip reason %s" % pub_item["id"])
        for key, text in src_item["clues"].items():
            if unseal(pub_item["sealed"]["clues"][key], pub_item["id"], "clue." + key) != text:
                raise SystemExit("roundtrip clue %s %s" % (pub_item["id"], key))
            if text.strip() in ("真", "假", "可信", "不可信"):
                raise SystemExit("clue equals a verdict %s" % pub_item["id"])
            if text == src_item["credible_reason"]:
                raise SystemExit("clue equals explanation %s" % pub_item["id"])
        for secret in (src_item["credible_reason"], src_item["teaching_point"]):
            if secret and secret in blob and secret not in src_item["message"] and secret not in (src_item.get("image_desc") or ""):
                raise SystemExit("plaintext leaked %s" % pub_item["id"])
        truths.append(bool(answer["truth"]))
    if truths.count(True) != 6 or truths.count(False) != 6:
        raise SystemExit("bank is not 6 true / 6 false")
    alternating = all(flag == (index % 2 == 0) for index, flag in enumerate(truths))
    if alternating:
        raise SystemExit("file order alternates truth")
    odds = []
    for src_item in src["messages"]:
        tail = src_item["id"][-1]
        if tail.isdigit() and int(tail) % 2 == 1:
            odds.append(bool(src_item["truth"]))
    if len(odds) >= 6 and len(set(odds)) == 1:
        raise SystemExit("odd ids all share one truth")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("usage: python3 tools/encode_bank.py PLAIN.json OUT.json")
    source = json.load(open(sys.argv[1], encoding="utf-8"))
    public = build(source)
    check(source, public)
    with open(sys.argv[2], "w", encoding="utf-8") as handle:
        json.dump(public, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    print("wrote %s (%s messages)" % (sys.argv[2], len(public["messages"])))
