# Runway Guard

**A balance is not permission to pay.** A treasury analyst sees 1,450,000.0201 USDC. The chain can establish a token quantity. Can the team defend a dollar mark, and who can release the payment?

Runway Guard checks those questions separately. It watches a fixed public Solana reference, tests a CoinGecko mint price against eligible trades in a specific pool, and names the evidence still needed. It has no wallet, transaction builder or payment authority.

[Powered by CoinGecko API](https://www.coingecko.com/en/api) · [On-chain data provided by GeckoTerminal](https://www.geckoterminal.com/) · [Solana RPC](https://solana.com/docs/rpc)

![The third finalized read shows an unchanged balance and a payment hold](screenshots/01-evidence.png)

## Start here

Use **Node.js 24.19.0 or later** with npm and a modern browser. In a clean checkout, run:

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm start
```

Open the loopback address printed by the server. No configuration or wallet is needed. Stop the server with Ctrl+C. Use HTTP on loopback or HTTPS, not a file URL; the browser uses ES modules and Web Crypto. The static site is the contents of [docs/](docs/) and can be served from a subdirectory.

**A one-minute review**

1. Select **01**, then **03**. Between 11:08:08 and 11:10:28 UTC on 14 December 2026, finalized slots advanced from 481386942 to 481387588. One account was included and two excluded. The scoped balance did not change.
2. Open **Market gate**. These three real, recorded Solana reads contain no market calls. A more recent slot cannot refresh a quote. Expand each condition to see what a separately authorized check needs.
3. In **Funding need**, enter your own bill or monthly burn. The calculation uses integer cents, rounds the buffer up and lists omissions. It never infers available dollars from a token balance.
4. In **Handoff**, edit a reviewer request, download the note or inspect the selected evidence JSON. The excerpt digest covers `JSON.stringify(observation)` in UTF-8, not a provider signature. Optional device memory stores event codes and times per read, not free text. Up to 24 events remain for seven days; expired events are pruned on access. Use **Clear this history** to remove a read's saved history.

### Which mode should I run?

| Mode | Start | What happens |
| --- | --- | --- |
| Public companion | Static site or `npm start` | Inspect three dated observations, the policy, funding arithmetic and handoff. No upstream request. |
| New chain observation | `npm run live` | Pair locally and click **Read once** or **Watch up to 3 reads**. Fixed mainnet scope. No market price or model by default. |
| New market decision | [Private operator instructions](OPERATOR.md) | A separate authorized process checks Solana and up to three CoinGecko endpoints. A price reference can be supported, challenged or withheld. |
| Optional AI tool selection | [Configure a local session](OPERATOR.md#optional-model-assisted-review) | On request, a configured model chooses a permitted evidence check. Verification and all financial arithmetic stay in code. |

The film shows the full 4.4.7 workbench, including a **dated** comparison with a separate two-asset vault and a saved AI-assisted explanation. This public review edition shares the fixed USDC decision engine. It replaces the private archive UI with the three recorded mainnet reads and excludes historical market packets, saved model notes and operator files. It does not recreate the separate vault case. The public page is not a streaming market terminal.

## How CoinGecko API is used

The treasury agent **withholds** a market mark unless all three checks succeed. The production adapter uses the authenticated `pro-api.coingecko.com/api/v3` host. A reviewer runs it privately with their own approved entitlement. No key is needed or accepted by the public page.

| Source | Question | Stop or review condition |
| --- | --- | --- |
| [Token price by address](https://docs.coingecko.com/reference/simple-token-price) | What is the USDC mint's USD reference and update time? | Missing mint, malformed units, future or stale quote. |
| [Pool by address](https://docs.coingecko.com/reference/pool-address) | Does this Orca pool match the chain-derived address, pair and venue? | Wrong pool, inconsistent exchange rates, reserves below $10,000, 24-hour volume below $1,000 or price too far from the reference. |
| [Pool trades](https://docs.coingecko.com/reference/pool-trades-contract-address) | What is the latest qualifying USDC → WSOL trade? | Exclude reverse, anomalous, stale or sub-dollar observations. Reject conflicting latest ties. A print is not executable depth for the position. |

The oldest block, reference and selected trade must be less than 300 seconds old, with no more than 120 seconds between extrema. The pool has its own expiry bound. The agent compares the latest qualifying trade's input price with the mint reference using exact rational arithmetic. At **more than 200 basis points** of deviation it returns `REVIEW`; an in-band observation is `MATCH` only at capture. Missing evidence returns `WITHHELD`. An unknown transport outcome is not retried. Neither a match nor a successful HTTP response authorizes spending.

[Source acquisition](src/review/operator-read.mjs) · [Joint clock and valuation](src/review/treasury-j1.mjs) · [Pool selection and trade filtering](src/review/observed-market.mjs) · [Episode state machine](src/review/watch.mjs)

![The policy explains why a newer chain read cannot refresh a quote](screenshots/02-market.png)

## How Solana is used

The fixed scope uses a [published Credible treasury reference](https://metadao.fi/companies/credible), not a customer or an endorsement. The reader checks mainnet genesis, separates SPL and Token-2022 accounts, and re-reads the selected accounts with the USDC mint and the fixed Orca Whirlpool at a finalized slot. It derives the pool address and checks token order, program, tier, state and units. Separate block-time reads prevent an old ledger observation from being mistaken for a fresh one.

The read stays within seven RPC requests, does not scan arbitrary wallets, and excludes unverified extensions, restricted authority states and other mints. “Excluded” is a scope choice, not evidence that an asset is worthless.

For a fresh check, run `npm run live`. Open the **one-use** local URL within 28 seconds in a trusted browser. The user must click to start. A watch waits at least 61 seconds after a successful advancing read; it stops after three or earlier on failure, no advance or cancellation. Use **Stop watch** or Ctrl+C, not just tab close. Before exiting, save advancing receipts privately in order. From a keyless terminal, verify the first through the selected read:

```sh
npm run verify:chain -- /private/path/Read-FIRST.json /private/path/Read-SECOND.json
```

Use your actual downloaded names; one file is enough for a single check. This verifier accepts new advancing chain receipts, **not** public excerpt JSON. It checks digest, policy, times, scope and deltas. It does not assert an upstream signature. If your RPC provider refuses a request, stop and inspect the reason. No keyless market fallback is enabled.

## What was built from 1 December 2026 onward

The hackathon feature is the read-only treasury evidence agent: fixed-scope account and pool verification, mint-specific market checks, direction-aware trade selection, time alignment, exact decimal comparison, bounded monitoring with conflict recovery, and a review trail for the human handling the payment. The 14 December public companion adds a self-contained, recorded Solana walkthrough using selected fields and a clean launch path that does not depend on the private archive. Earlier project work is not claimed as a new submission.

## Evidence and distribution boundaries

The public screenshots come from this companion. Only selected [recorded Solana fields](docs/reads.mjs) are included; no provider payloads, raw market feeds, personal account files, reviewer exports, private credentials or third-party pricing datasets. Values used to test arithmetic boundaries in [the test suite](test/review.test.mjs) are isolated unit inputs, never samples in the UI. Replay is not a claim about current balances or prices.

[Provider terms](https://www.coingecko.com/en/api_terms) · [Attribution](https://brand.coingecko.com/resources/attribution-guide) · [Third-party dependency notices](THIRD_PARTY_NOTICES.md) · [API field reference](.env.example)

![Editable request for treasury operations with optional local event history](screenshots/03-handoff.png)
