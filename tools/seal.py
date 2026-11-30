"""密封用的長度與演算。金鑰不在這個檔案裡。

設定環境變數 SEAL_KEY_FILE，指到一個沒有提交的 JSON：
{"f1":[...16 bytes...],"f2":[...],"f3":[...]}

這不是加密。靜態網站擋不住瀏覽器主控台。
不要把明文題庫或金鑰檔放進這個倉庫。
"""
import base64
import hashlib
import json
import os

PAD = 512
TAG = b"mda-seal-v3"


def load_parts():
    path = os.environ.get("SEAL_KEY_FILE", "")
    if not path:
        raise SystemExit("需要 SEAL_KEY_FILE 指向本機金鑰檔。金鑰不能提交。")
    data = json.load(open(path, encoding="utf-8"))
    parts = []
    for name in ("f1", "f2", "f3"):
        raw = bytes(data[name])
        if len(raw) < 8:
            raise SystemExit("金鑰片段太短")
        parts.append(raw)
    return parts


def material():
    f1, f2, f3 = load_parts()
    return hashlib.sha256(f1 + f2 + f3 + TAG).digest()


def keystream(item_id, field, size):
    mat = material()
    out = b""
    counter = 0
    ident = str(item_id).encode()
    name = str(field).encode()
    while len(out) < size:
        out += hashlib.sha256(mat + ident + b"\x00" + name + counter.to_bytes(4, "big")).digest()
        counter += 1
    return out[:size]


def seal(obj, item_id, field):
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode()
    if len(raw) > PAD:
        raise SystemExit("sealed field too long: %s %s %s" % (item_id, field, len(raw)))
    raw = raw + b" " * (PAD - len(raw))
    mixed = bytes(a ^ b for a, b in zip(raw, keystream(item_id, field, PAD)))
    return base64.b64encode(mixed).decode()


def unseal(payload, item_id, field):
    raw = base64.b64decode(payload)
    mixed = bytes(a ^ b for a, b in zip(raw, keystream(item_id, field, len(raw))))
    return json.loads(mixed.decode().rstrip(" "))
