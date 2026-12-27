const fs = require("fs");
const crypto = require("crypto");

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("Usage: node scripts/repair-export-backup.js INPUT OUTPUT");
const backup = JSON.parse(fs.readFileSync(input, "utf8"));
if (backup.format !== "partyfinder-backup-v1" || !/^sha256:[a-f0-9]{64}$/.test(backup.checksum || "") || !Array.isArray(backup.data?.auditLogs)) {
  throw new Error("Unsupported or incomplete backup");
}
const prefix = backup.checksum.slice(7, 19);
const matches = backup.data.auditLogs.filter(log => log.action === "export_backup" && log.details?.checksumPrefix === prefix);
if (matches.length !== 1) throw new Error("Expected exactly one matching export audit record");
backup.data.auditLogs = backup.data.auditLogs.filter(log => log !== matches[0]);
const checksum = `sha256:${crypto.createHash("sha256").update(JSON.stringify(backup.data)).digest("hex")}`;
if (checksum !== backup.checksum) throw new Error("Original snapshot checksum does not match; no output written");
fs.writeFileSync(output, JSON.stringify(backup, null, 2), { encoding: "utf8", flag: "wx" });
console.log(`Verified snapshot written to ${output}`);
