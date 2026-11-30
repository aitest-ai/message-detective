import { writeFileSync } from "node:fs";

const raw = String(process.env.MDA_SEAL_KEY || "").trim();
const bytes = Buffer.from(raw, "base64");
if (bytes.length !== 48) {
  console.error("需要環境變數 MDA_SEAL_KEY。這是建置時注入的 48 位元組，不要寫進倉庫。");
  process.exit(1);
}
const parts = [0, 1, 2].map(function (index) {
  return Array.from(bytes.slice(index * 16, index * 16 + 16));
});
writeFileSync(new URL("../js/seal-boot.js", import.meta.url), "globalThis.MDA_SEAL_PARTS=" + JSON.stringify(parts) + ";\n");
console.log("seal-boot.js ready");
