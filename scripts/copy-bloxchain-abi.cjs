// Regenerates apps/api/src/abi/bloxchain.ts from the installed @bloxchain/sdk (see that file's header).
const fs = require("fs");
const g = require("@bloxchain/sdk/abi/GuardController.abi.json");
const e = require("@bloxchain/sdk/abi/EngineBlox.abi.json");
const v = require("@bloxchain/sdk/package.json").version;
fs.writeFileSync("apps/api/src/abi/bloxchain.ts", `/**
 * Copied unchanged from @bloxchain/sdk ${v} (abi/GuardController.abi.json, and the errors of abi/EngineBlox.abi.json).
 * A .ts copy because Vercel does not bundle JSON imported from a package; test/bloxchain-abi.test.ts checks it equals the SDK files.
 * Regenerate: node scripts/copy-bloxchain-abi.cjs
 */
export const guardControllerAbi = ${JSON.stringify(g)} as const;

export const engineBloxErrors = ${JSON.stringify(e.filter((x) => x.type === "error"))} as const;
`);
console.log("apps/api/src/abi/bloxchain.ts written from @bloxchain/sdk", v);
