# Optional offline benchmark receipt

`receipt.js` exports `createBenchmarkReceipt({ jobRecord, ledgerRow, privateKey, keyId })` and `verifyBenchmarkReceipt(envelope, trustedPublicKey)`. The caller must pass the already committed job record and winning ledger row; the module never writes, signs automatically, changes a queue, generates credentials, or publishes. Both inputs must be parsed from trusted committed files. The exporter checks their linkage, the job-record digest, frozen kernel state hash, stock, calendar, 100 living residents, and result structure before signing. It does not rerun the evaluator.

The returned envelope has exactly `payload` and `signature`, both unpadded canonical base64url strings. Decode `payload` to the exact UTF-8 bytes that are signed. The bytes are the repository's `simulation/kernel/canonicalJson` encoding: object keys sorted by UTF-16 code units, JSON primitive serialization, no whitespace, original array order, valid Unicode, safe integer values, and no non-JSON values. The verifier parses UTF-8 strictly and requires byte-for-byte equality with reserialization; this rejects duplicate keys, alternate number representations, whitespace, and different key orders. It does not claim that arbitrary external JSON serialization is equivalent. The explicit signed prefix is the UTF-8 bytes of `craftera:last100:benchmark-receipt:v1` followed by one zero byte, then the payload bytes; Ed25519 signs the combined bytes directly.

The payload binds schema, fixed algorithm, key ID, bunker ID, stock ID, rules version, frozen canonical kernel state hash, SHA-256 of the exact UTF-8 kernel-save string, complete result including final state hash and days, and `jobId`. `jobId` is SHA-256 of the UTF-8 `canonicalJson` of `{schemaVersion, bunkerId, stockId, version, checkpointHash, kernelSaveSha256}`. It differs from both the job filename and its existing `JSON.stringify(job)` digest.

The verifier always receives a trusted Ed25519 public key from outside the envelope. `keyId` is signed metadata, not a source of trust; callers that use a key registry must select an allowed key and enforce the expected key ID independently. Never accept an envelope-supplied key as authoritative. Signatures attest only that the holder of that private key signed these exact claims; they do not prove fair play, an uncompromised host, unique global submission, or that the evaluator produced the claims. A separately supplied frozen save and independent replay with the specified trusted rules are needed to assess the latter. Keep production private keys outside shipped clients.

Legacy unsigned records remain usable in the existing local ranking but are not verified receipts. Ledger singleton and retry behavior are unchanged. Test keys must be ephemeral and never used for production.


## Offline verification command

With Node.js available, run from the repository root:

```powershell
node games/the-last-100/benchmark/verify-receipt.js --receipt C:/path/receipt.json --public-key C:/path/trusted-public-key.pem
```

The PEM must be an independently trusted Ed25519 public key, not one obtained from the receipt. On success the command prints one JSON object with bunker ID, rules version, survival ticks, checkpoint and final-state hashes, kernel-save SHA-256, and job ID; it never prints key material. Exit `0` means the signature and receipt structure verified, exit `1` means verification or file loading failed, and exit `2` means incorrect arguments. A successful verification does not rerun the simulation. The command does not create receipts or keys; use the explicit library API above for signing with a separately managed private key.
