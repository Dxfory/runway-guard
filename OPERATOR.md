# Private operator guide

Use this path to evaluate the actual market decision, not to host a price feed. The keyless replay and chain check do not require any of these settings. Start in a new local installation after the README setup. A valid authorized account, current quota and a direct TLS route are prerequisites. API permissions, fees, retention and any display rights remain the operator's responsibility. Never publish a service URL, session link, log or private observation.

## One new market observation

1. Confirm that your own existing CoinGecko plan covers the mint-price, Solana pool and pool-trade endpoints, plus this use. Verify **at least three included requests** remain, the allowance is **at least 65 RPM**, and no extra billing is needed. These figures are guard conditions, not proof of entitlement. Stop if you cannot verify them.
2. Use a dedicated terminal, trusted browser and direct TLS to `api.mainnet-beta.solana.com` and `pro-api.coingecko.com`. The operator rejects proxy, debugging, logging and custom TLS environment settings. Do not bypass an organizational control. Create an access-restricted, unshared local directory outside this checkout, not a parent or child of it, symlink, synced or network folder.
3. Use a trusted secret manager to inject **only into this private process** the key under `COINGECKO_PRO_API_KEY`. Never place it in a file, command argument, shell history, URL or browser. [The example](.env.example) is a field reference, not a configuration loader. The program never requests a wallet key.
4. Set the non-secret fields below from the explicit approval and current quota check. Example for PowerShell, with the secret already injected. The window ID must be new, lowercase, 32 hexadecimal characters. The first request must start before the 13-digit UTC millisecond deadline, at most five minutes ahead.

```powershell
$env:RUNWAY_PERMISSION = 'APPROVED_ONE_READ'
$env:RUNWAY_PRIVATE_DIR = Read-Host 'Existing private folder (absolute path)'
$env:RUNWAY_ROUTE = 'PUBLIC_DIRECT_TLS'
$env:RUNWAY_BILLING = 'EXISTING_INCLUDED_ONLY'
$env:RUNWAY_CG_REMAINING = Read-Host 'Verified included requests remaining'
$env:RUNWAY_CG_RPM = Read-Host 'Verified requests per minute'
$env:RUNWAY_WINDOW = [guid]::NewGuid().ToString('N')
$env:RUNWAY_START_BY = [DateTimeOffset]::UtcNow.AddMinutes(4).ToUnixTimeMilliseconds().ToString()
node src/review/operator.mjs judge
```

5. Open the printed URL **once within 28 seconds**. Click **Check once within 30 seconds of launch**. The fragment is exchanged for a local, scoped session cookie. Do not log or forward it. The agent checks the chain first and only then requests the quote, fixed pool and trade page. It never issues a second observation on its own in this mode.
6. Read the stage, reason and counts. An eligible response can support a short-lived reference or trigger review. A refusal, bad shape, time mismatch, missing qualifying trade or incomplete request cannot establish a current mark. A technical success cannot prove permissions. **Never retry a refusal or unknown outcome using another route or a new window.** Inspect the private record instead.
7. Stop with Ctrl+C. End the isolated process and its parent terminal so the credential does not remain in the environment. An observation, if completed and written, is under the private folder in `rg-<window>/observation-1.json`. A claimed window without a valid observation is not a successful result.

In a separate keyless terminal use `npm run verify:market -- /private/path/observation-1.json`. Optionally append an independently trusted 64-character lowercase SHA-256 reference. This checks packet format, checksums, scope, signedness flags, times and supported arithmetic; it cannot re-price discarded quotes, guarantee the origin of the file or turn old data into a new confirmation. This verifier is for J1 single-asset observation packets only, not other archive formats. Treat the result as private. Receipt metadata includes quantities, public scope, counts and timestamps. The app does not enforce your retention schedule on these files.

## Separate watch permission

Only with a distinct watch approval and at least **nine** included requests, use `APPROVED_THREE_CHECKS` and `node src/review/operator.mjs watch` instead. Use a new grant, not a previous window. Pair within 28 seconds and click **Start market watch** within 60 seconds. Three checks maximum, spaced five minutes apart. A short-lived market signal may expire between them. The first valid read defines the comparison scope; changed coverage or conflicting prices open a review. A duplicate cannot clear it. Recovery requires two independent, advancing clean reads. The three-check limit may leave an episode open.

Use **Stop watch** or Ctrl+C. Closing a tab alone does not cancel an active operation. There is no automatic restart. After interruption, use only the original non-secret `RUNWAY_PRIVATE_DIR` and `RUNWAY_WINDOW` in a fresh keyless terminal with `node src/review/operator.mjs inspect`. This reads an existing watch checkpoint and cannot reopen the authorization.

## Optional model-assisted review

The deterministic policy and the watch do not require an external model. To grant a separate, budgeted tool-selection request, use a process **without** market credentials. Set `RUNWAY_LLM_AUTHORIZED=YES`, `RUNWAY_LLM_PROVIDER=openai` or `xai`, the corresponding allowed Responses-compatible model ID in `RUNWAY_LLM_MODEL`, and `RUNWAY_LLM_CALL_LIMIT=1` (supported: 1–6). Inject only the matching `RUNWAY_OPENAI_API_KEY` or `RUNWAY_XAI_API_KEY` from a secret manager. Confirm expected charges before enabling; no model request is made on startup.

Run `node src/review/public-launch.mjs --en --planner`, pair privately, and perform one mainnet check. Choose a review focus. **Inspect with rules** uses no model. Only **Ask configured model to select a check** sends the intent, risk category, context label, nonce and temporary choices to the configured provider. It does not send a wallet, amount, prices, draft text or user-entered need. Only an exact allowed selection can change which evidence check is read. Selection failure falls back to labeled rules when the receipt is still valid for review; stale or moved evidence can block the answer. No model can change the source or sign a payment.

Never proxy these local services, serve the checkout root, or publish private receipts. Only `docs/` is intended for static hosting.

[Powered by CoinGecko API](https://www.coingecko.com/en/api) · [On-chain data provided by GeckoTerminal](https://www.geckoterminal.com/) · [API terms](https://www.coingecko.com/en/api_terms)
