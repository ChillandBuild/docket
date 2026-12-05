// Make a PERSONAL Hedera key pair for the 2-of-2 fee collector (CLAUDE.md rule 5; handoff-A-to-B §5 item 5).
//
//   node scripts/keys/new-personal-key.mjs [--out <file>]
//
// - The private key goes to a file OUTSIDE the repo (default ~/.docket/fee-collector-personal.key, mode 600).
//   It is NOT written to .env on purpose: the agent loads .env, and the whole point of the 2-of-2 is that the
//   agent can never sign for the collector.
// - Only the PUBLIC key is printed. Send it to your teammate for FEE_COLLECTOR_PUBLIC_KEYS (public keys are safe
//   to share). Never paste the private key anywhere.
// - Refuses to overwrite an existing key file: losing it means the collector's fees can't be moved.
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { PrivateKey } from "@hiero-ledger/sdk";

const i = process.argv.indexOf("--out");
const out = resolve(i > 0 && process.argv[i + 1] ? process.argv[i + 1] : `${homedir()}/.docket/fee-collector-personal.key`);

if (out.startsWith(resolve(import.meta.dirname, "../.."))) {
  console.error(`refused: ${out} is inside the repo. Keep personal keys outside it.`);
  process.exit(1);
}
if (existsSync(out)) {
  console.error(`refused: ${out} already exists. Not overwriting a key (the collector would lose a signer).`);
  process.exit(1);
}

const key = PrivateKey.generateED25519();
mkdirSync(dirname(out), { recursive: true, mode: 0o700 });
writeFileSync(out, `${key.toStringDer()}\n`, { mode: 0o600, flag: "wx" });
chmodSync(out, 0o600);

console.log(`private key saved to ${out} (only you can read it; back it up somewhere safe, never commit or paste it)`);
console.log(`\npublic key (safe to share, send this to your teammate):\n${key.publicKey.toStringDer()}`);
