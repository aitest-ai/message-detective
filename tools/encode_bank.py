#!/usr/bin/env python3
"""把明文題庫轉成「可放公開 repo」的編碼版：question-bank-v2.public.json
⚠️ 這是混淆（防止孩子直接在 repo 或開發者工具裡看到答案），不是加密：金鑰必然出現在前端程式裡，懂的人可以解開。

編碼：sealed = base64( XOR( utf8(json), keystream ) )，keystream = 重複的 sha256(SALT + id + 欄位名)
  - 每則的 truth / credible_reason 合併封成 "answer"（結案時才解）
  - 每條線索各自封（孩子查那一條時才解）
  - key_clues / clue_value / teaching_point / design_tags 封成 "teacher"（教師端、儀表板用）
  - spoiler_terms 不放（不接 LLM 版不需要；只在開發時給 test_script_lines.py 用）
JS 解碼：bytes = Uint8Array.from(atob(s), c => c.charCodeAt(0)); key = sha256(SALT+id+field)（crypto.subtle.digest）；
         逐位 XOR 後 new TextDecoder().decode(...) → JSON.parse
"""
import json, base64, hashlib, sys
SALT = "qinghe-detective-v2"   # 公開沒關係，只是避免肉眼直接看到

def _ks(id_, field, n):
    k = hashlib.sha256((SALT + id_ + field).encode()).digest()
    return (k * (n // len(k) + 1))[:n]

def seal(obj, id_, field):
    b = json.dumps(obj, ensure_ascii=False).encode()
    return base64.b64encode(bytes(x ^ y for x, y in zip(b, _ks(id_, field, len(b))))).decode()

def unseal(s, id_, field):
    b = base64.b64decode(s)
    return json.loads(bytes(x ^ y for x, y in zip(b, _ks(id_, field, len(b)))).decode())

PUBLIC = ["id", "forwarded_by", "sender_type", "message", "has_image", "image_desc"]  # difficulty 不公開：困難題剛好都是假的，會洩題

if __name__ == "__main__":
    src = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "question-bank-v2.json", encoding="utf-8"))
    out = {"meta": {k: v for k, v in src["meta"].items() if k not in ("clue_value_scale",)}, "messages": []}
    out["meta"]["encoding"] = "見 encode_bank.py；混淆非加密"
    for m in src["messages"]:
        p = {k: m[k] for k in PUBLIC}
        p["sealed"] = {"answer": seal({"truth": m["truth"], "credible_reason": m["credible_reason"]}, m["id"], "answer"),
                       "clues": {c: seal(m["clues"][c], m["id"], "clue." + c) for c in m["clues"]},
                       "teacher": seal({k: m[k] for k in ["key_clues", "clue_value", "teaching_point", "design_tags", "difficulty"]}, m["id"], "teacher")}
        out["messages"].append(p)
    json.dump(out, open("question-bank-v2.public.json", "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    # 自我檢查：可還原、公開檔不含答案明文
    pub = json.dumps(out, ensure_ascii=False)
    for m, p in zip(src["messages"], out["messages"]):
        assert unseal(p["sealed"]["answer"], m["id"], "answer")["truth"] == m["truth"]
        assert unseal(p["sealed"]["clues"]["date"], m["id"], "clue.date") == m["clues"]["date"]
        for leak in [m["credible_reason"], m["clues"]["source"], m["teaching_point"]] + m.get("spoiler_terms", []):
            assert leak not in pub or leak in m["message"] + m["image_desc"], (m["id"], leak)  # 孩子畫面本來就看得到的不算
    assert '"truth"' not in pub
    print("question-bank-v2.public.json 已產生；還原測試通過；公開檔不含 truth／理由／線索／spoiler 明文")
