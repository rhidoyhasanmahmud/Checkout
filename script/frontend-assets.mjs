// Derive client types from the same compiled contracts used for experiments.
import { cpSync, readFileSync, writeFileSync } from "node:fs";

const contracts = [
  [
    "registryAbi",
    "Registry",
    "Registry",
    [
      "register",
      "recover",
      "nextNonce",
      "commitmentOf",
      "recoveryChallenge",
      "delegation",
      "token",
      "emailVerifier",
      "setPaused",
      "paused",
    ],
  ],
  ["delegationAbi", "Delegation", "Delegation", ["agree", "Paid"]],
  [
    "emailAbi",
    "EmailProofVerifier",
    "EmailDomainVerifier",
    ["setEmailHash", "walletToEmailHash", "verify", "approved", "prover"],
  ],
  ["proverAbi", "EmailDomainProver", "EmailDomainProver", ["main"]],
];
let output = "// Generated from Foundry artifacts by script/frontend-assets.mjs\n";
for (const [name, file, contract, methods] of contracts) {
  const { abi } = JSON.parse(readFileSync("out/" + file + ".sol/" + contract + ".json"));
  const used = abi.filter((f) => methods.includes(f.name));
  if (used.length !== methods.length) throw new Error("Stale contract ABI for " + name);
  output += "export const " + name + " = " + JSON.stringify(used) + " as const;\n";
}
writeFileSync("frontend/lib/contracts.ts", output);
cpSync("frontend/node_modules/@vladmandic/human/models", "frontend/public/human", { recursive: true });
cpSync(
  "frontend/node_modules/@vladmandic/human/dist/human.esm.js",
  "frontend/public/human/human.esm.js",
);
