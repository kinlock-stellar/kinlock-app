// Prints SQL that seeds the E2E indexer's `payees` table with the fixture payee, read from chain.
//
// The fixture payee was registered long ago, and testnet RPC only serves about 7 days of events,
// so an indexer started inside the retention window never sees its PayeeRegistered event. The
// e2e workflow therefore starts the indexer near the current ledger and seeds this one row from
// chain state instead. Every value comes from `getPayee`; nothing about the payee is hard-coded.
//
// Usage: node e2e/seed-fixture-payee.mjs | psql ...
// Env: E2E_RPC_URL, E2E_NETWORK_PASSPHRASE, E2E_CONTRACT_ID, E2E_FIXTURE_PAYEE_ID
import { getPayee } from "@kinlock/sdk";

const env = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

const payeeId = env("E2E_FIXTURE_PAYEE_ID");
const payee = await getPayee(
  {
    rpcUrl: env("E2E_RPC_URL"),
    networkPassphrase: env("E2E_NETWORK_PASSPHRASE"),
    contractId: env("E2E_CONTRACT_ID"),
  },
  payeeId,
);
if (!payee) throw new Error(`fixture payee ${payeeId} is not registered on the fixture contract`);

// Values are interpolated into SQL, so each one must match its expected shape exactly.
const check = (value, pattern, field) => {
  const text = String(value);
  if (!pattern.test(text)) throw new Error(`unexpected ${field} from chain: ${text}`);
  return text;
};
const ADDRESS = /^[GC][A-Z2-7]{55}$/;
const HEX32 = /^[0-9a-f]{64}$/;
const NAME = /^[A-Za-z]+$/;
const SECONDS = /^[0-9]+$/;

const id = check(payeeId, HEX32, "payee id");
const category = check(payee.category, NAME, "category");
const status = check(payee.status, NAME, "status");
const statusChangedAt = check(payee.statusChangedAt, SECONDS, "status_changed_at");
const payout = check(payee.payout, ADDRESS, "payout");
const attester = check(payee.attester, ADDRESS, "attester");
const metaHash = check(payee.metaHash, HEX32, "meta_hash");
const registeredAt = check(payee.registeredAt, SECONDS, "registered_at");

console.log(
  `INSERT INTO payees (payee_id, category, status, status_changed_at, payout, attester, meta_hash, registered_at) VALUES ('${id}', '${category}', '${status}', to_timestamp(${statusChangedAt}), '${payout}', '${attester}', '${metaHash}', to_timestamp(${registeredAt}));`,
);
