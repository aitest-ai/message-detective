"""密封金鑰與長度。必須和 js/codec.js 的片段、填充長度一致。

這是混淆，不是加密。片段會進前端模組，懂程式的人仍然解得開。
不要把明文題庫放進這個倉庫。
"""
import base64
import hashlib
import json

F1 = bytes([9, 186, 198, 203, 51, 56, 250, 223, 246, 226, 23, 207, 60, 50, 76, 123])
F2 = bytes([102, 236, 203, 65, 123, 195, 46, 125, 211, 50, 142, 233, 30, 63, 131, 161])
F3 = bytes([178, 72, 216, 145, 253, 107, 209, 3, 178, 2, 68, 199, 208, 216, 254, 102])
PAD = 512
TAG = b"mda-seal-v3"


def material():
    return hashlib.sha256(F1 + F2 + F3 + TAG).digest()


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
    text = mixed.decode().rstrip(" ")
    return json.loads(text)
