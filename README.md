# OpenGuard Seizable Supply

**One live number: how many dollars of Solana stablecoins and tokenized stocks an issuer key can freeze, pause or seize, and which keys hold those powers.**

Built for the Superteam × CoinGecko **Long Tail** hackathon, Analytics track. Read-only. No wallet connection.

**Live app:** https://openguard-seizable-supply.allibaba112.workers.dev  
**Demo video (1:39, on X):** https://x.com/OpenGuardLabs/status/2130529051307655555

<p>
<img src="docs/screens/390-1-hero.png" width="180" alt="Headline at 390px: the live dollar figure under an issuer kill switch">
<img src="docs/screens/390-2-keys.png" width="180" alt="The keys at 390px: keys ranked by the dollars they could freeze, pause or seize">
<img src="docs/screens/390-3-wallet.png" width="180" alt="Check your wallet at 390px: dollars under a kill switch and a frozen account">
</p>

<img src="docs/screens/1280-4-ledger.png" width="720" alt="Token-by-token ledger at 1280px: supply, CoinGecko price, each power and its key, and verify links">

## What it shows

1. **The headline:** the dollar value of tracked tokens whose mint gives an issuer a kill switch (freeze authority, Token-2022 permanent delegate, or pausable), split into "seize or burn" and "freeze or pause only".
2. **The keys:** every key that holds a kill-switch power, ranked by the dollars it controls, with keys shared across tokens called out. For example, `2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk` is freeze authority and permanent delegate on PYUSD, USDG and USDP.
3. **Check your wallet:** paste any address to see how many of its dollars sit under a kill switch, which keys hold it, and whether any account is **frozen right now**.
4. **Token by token:** supply, CoinGecko price and market cap, every power with its key and current state, and verify links (Solana Explorer, CoinGecko, the issuer's published address).
5. **Change log:** a daily snapshot (Workers KV, free tier) records any change to powers or keys, plus the headline value by day.
6. **Share card:** `/og.png` is a 1200×630 card with the live number, drawn in the Worker (no image libraries).

## Method

- **Powers** are read live from each mint account via Solana RPC `getMultipleAccounts` with `jsonParsed`: `freezeAuthority`, and the Token-2022 extensions `permanentDelegate`, `pausableConfig`, `transferHook`, `transferFeeConfig`, `scaledUiAmountConfig`. Mint authority is shown but not counted.
- **Kill switch** = freeze, pause, or permanent delegate. Hooks and fees that are off today but can be switched on are listed, not counted.
- **Dollars** = Solana supply (raw supply ÷ 10^decimals × scaled-UI multiplier) × CoinGecko USD price (`/coins/markets`). If that exceeds CoinGecko's circulating market cap (issuer inventory sitting on chain, common for xStocks), the market cap is counted instead and the row says so.
- **Wallet check** derives the wallet's associated token account for each tracked mint and reads them with `getMultipleAccounts` (free public RPCs block indexed owner scans). Balances are not stored or cached.
- **Failures** are labelled: if RPC or CoinGecko fails, the page serves the last stored daily snapshot marked "stored snapshot", or says live data is unavailable. It never shows a made-up number.
- **Capability, not misconduct.** Regulated issuers keep these powers to comply with court orders and sanctions law. The page shows who could act, not that anyone has.

## Run it (judges)

```sh
npm ci
cp .env.example .dev.vars   # optional: add a CoinGecko key; leave empty for the public keyless API
npm run dev                 # builds and starts wrangler dev on http://localhost:8787
npm test
```

To seed the change log locally: `npx wrangler dev --test-scheduled` then open `http://localhost:8787/__scheduled`.

API (read-only JSON): `/api/v1/supply`, `/api/v1/keys`, `/api/v1/wallet?address=…`, `/api/v1/changes`, `/og.png`.

## CoinGecko API usage

- `GET /coins/markets?vs_currency=usd&ids=…` for price, market cap and `last_updated` of all 50 tokens in one call. The key (`CG_API_KEY`, Worker secret) is only ever sent in the outbound header; without it the Worker uses the public API and says so.
- `GET /coins/list?include_platform=true` and `/coins/markets?category=xstocks-ecosystem` were used to build the candidate list, cross-checked against issuers below.

## Solana usage

Mint accounts (SPL Token and Token-2022 extensions) and token accounts, read directly over public RPC (`solana-rpc.publicnode.com`, then `api.mainnet-beta.solana.com`). Optional `SOLANA_RPC_URL` secret for a private RPC.

## Token list and sources

Every mint was checked against the issuer's own published address on 9 Dec 2026. xStocks addresses are confirmed by the official xStocks public API (`deployments[].network == "Solana"`).

| Symbol | Name | Mint | Source |
|---|---|---|---|
| USDC | USD Coin | `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` | [issuer docs](https://developers.circle.com/stablecoins/usdc-contract-addresses) |
| USDT | Tether USD | `Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB` | [issuer docs](https://tether.to/en/supported-protocols/) |
| PYUSD | PayPal USD | `2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo` | [issuer docs](https://docs.paxos.com/guides/stablecoin/pyusd/mainnet) |
| USDG | Global Dollar | `2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH` | [issuer docs](https://docs.paxos.com/guides/stablecoin/usdg/mainnet) |
| USD1 | World Liberty Financial USD | `USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB` | [issuer docs](https://docs.worldlibertyfinancial.com/usd1-token/contract-addresses) |
| EURC | Euro Coin | `HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr` | [issuer docs](https://developers.circle.com/stablecoins/eurc-contract-addresses) |
| USDe | Ethena USDe | `DEkqHyPN7GMRJ5cArtQFAWefqbZb33Hyf6s5iCwjEonT` | [issuer docs](https://docs.ethena.fi/technical-design/key-addresses) |
| USDY | Ondo US Dollar Yield | `A1KLoBrKBde8Ty9qtNQUtq3C2ortoC3u7twggz7sEto6` | [issuer docs](https://ondo.finance/usdy) |
| USDS | Sky Dollar | `USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA` | [issuer docs](https://developers.skyeco.com/guides/skylink/usds-ethereum-solana-bridge/) |
| USDP | Pax Dollar | `HVbpJAQGNpkgBaYBZQBR1t7yFdvaYVp2vCQQfKKEN4tM` | [issuer docs](https://docs.paxos.com/guides/stablecoin/usdp/mainnet) |
| NVDAx | NVIDIA xStock | `Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/NVDAx) |
| CRCLx | Circle xStock | `XsueG8BtpquVJX9LVLLEGuViXUungE6WmK5YZ3p3bd1` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/CRCLx) |
| STRCx | Strategy PP Variable xStock | `Xs78JED6PFZxWc2wCEPspZW9kL3Se5J7L5TChKgsidH` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/STRCx) |
| SPYx | SP500 xStock | `XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/SPYx) |
| MSTRx | MicroStrategy xStock | `XsP7xzNPvEHS1m6qfanPUGjNmdnmsLKEoNAnHjdxxyZ` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/MSTRx) |
| QQQx | Nasdaq xStock | `Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/QQQx) |
| SPCXx | SpaceX xStock | `Xs3oZwbHvqis4NYcf4YKWmEia2eC84wSiVrcYcTqpH8` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/SPCXx) |
| GOOGLx | Alphabet xStock | `XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/GOOGLx) |
| TSLAx | Tesla xStock | `XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/TSLAx) |
| ANTx | Anthropic xStock | `XsYzw7XHj8K2WHeoeNQVyevMmzjzXfcJ8tQ4FmdN1DL` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/ANTx) |
| INTCx | Intel xStock | `XshPgPdXFRWB8tP1j82rebb2Q9rPgGX37RuqzohmArM` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/INTCx) |
| SNDKx | Sandisk Corporation xStock | `Xswbpc8UqU6e1j9QZEWCjBMjyvz4twqD7PCy6j2e7jj` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/SNDKx) |
| AAPLx | Apple xStock | `XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/AAPLx) |
| COINx | Coinbase xStock | `Xs7ZdzSHLU9ftNJsii5fCeJhoRWSC32SQGzGQtePxNu` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/COINx) |
| SKHYx | SK Hynix xStock | `XsnhgGRQwhExfS2bmWzR6EYddKGPRGDEjeJsatkmKqU` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/SKHYx) |
| AMZNx | Amazon xStock | `Xs3eBt7uRfJX8QUs4suhyU8p2M6DoUDrJyWBa8LLZsg` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/AMZNx) |
| GLDx | Gold xStock | `Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/GLDx) |
| METAx | Meta xStock | `Xsa62P5mvPszXL1krVUnU5ar38bBSVcWAB6fmPCo5Zu` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/METAx) |
| HOODx | Robinhood xStock | `XsvNBAYkrDRNhA7wPHQfX3ZUXZyZLdnCQDfHZ56bzpg` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/HOODx) |
| MSFTx | Microsoft xStock | `XspzcW1PRtgf6Wj92HCiZdjzKCyFekVD8P5Ueh3dRMX` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/MSFTx) |
| TQQQx | TQQQ xStock | `XsjQP3iMAaQ3kQScQKthQpx9ALRbjKAjQtHg6TFomoc` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/TQQQx) |
| AMDx | AMD xStock | `XsXcJ6GZ9kVnjqGsjBnktRcuwMBmvKWh8S93RefZ1rF` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/AMDx) |
| MRVLx | Marvell xStock | `XsuxRGDzbLjnJ72v74b7p9VY6N66uYgTCyfwwRjVCJA` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/MRVLx) |
| AVGOx | Broadcom xStock | `XsgSaSvNSqLTtFuyWPBhK9196Xb9Bbdyjj4fH3cPJGo` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/AVGOx) |
| TSMx | TSMC xStock | `XsafvsGtzFqqHgTnA3aPC83EAMkacU5mcGtcSayhpVV` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/TSMx) |
| ORCLx | Oracle xStock | `XsjFwUPiLofddX5cWFHW35GCbXcSu1BCUGfxoQAQjeL` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/ORCLx) |
| PLTRx | Palantir xStock | `XsoBhf2ufR8fTyNSjqfU71DYGaE6Z3SUGAidpzriAA4` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/PLTRx) |
| BMNRx | Bitmine xStock | `XsrBCwaH8c46xiqXBChzobgufRKxQxAWUWbndgBNzFn` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/BMNRx) |
| BRK.Bx | Berkshire Hathaway xStock | `Xs6B6zawENwAbWVi7w92rjazLuAr5Az59qgWKcNb45x` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/BRK.Bx) |
| NFLXx | Netflix xStock | `XsEH7wWfJJu2ZT3UCFeVfALnVA6CP5ur7Ee11KmzVpL` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/NFLXx) |
| GMEx | Gamestop xStock | `Xsf9mBktVB9BSU5kf4nHxPq5hCBJ2j2ui3ecFGxPRGc` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/GMEx) |
| MCDx | McDonald's xStock | `XsqE9cRRpzxcGKDXj1BJ7Xmg4GRhZoyY1KpmGSxAWT2` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/MCDx) |
| SLVx | iShares Silver Trust xStock | `XsxAd6okt8y1RRK6gNg7iJaqiWNiq5Md5EDf3ZrF2dm` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/SLVx) |
| VTIx | Vanguard xStock | `XsssYEQjzxBCFgvYFFNuhJFBeHNdLWYeUSP8F45cDr9` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/VTIx) |
| LLYx | Eli Lilly xStock | `Xsnuv4omNoHozR6EEW5mXkw8Nrny5rB3jVfLqi6gKMH` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/LLYx) |
| ASMLx | ASML xStock | `XshuHQ6o6SVpUNawvnnTMxsZ4tacZsNgVCLorv7TkFq` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/ASMLx) |
| MARAx | MARA xStock | `XsguBZPkM9BDmxspmWe29EmrYZBv21ENcC27Pqh7grB` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/MARAx) |
| KOx | Coca-Cola xStock | `XsaBXg8dU5cPM6ehmVctMkVqoiRG2ZjMo1cyBJ3AykQ` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/KOx) |
| IBMx | International Business Machines xStock | `XspwhyYPdWVM8XBHZnpS9hgyag9MKjLRyE3tVfmCbSr` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/IBMx) |
| APPx | AppLovin xStock | `XsPdAVBi8Zc1xvv53k4JcMrQaEDTgkGqKYeh7AYgPHV` | [xStocks API](https://api.xstocks.fi/api/v2/public/assets/APPx) |

## Security

Strict CSP (`default-src 'self'`, no inline script or style), HSTS, `frame-ancestors 'none'`, nosniff, Referrer-Policy, Permissions-Policy, COOP and CORP on every response. All data is rendered with `textContent`; no `innerHTML`. Input is validated server-side; the wallet endpoint is rate-limited and `no-store`. Outbound fetches use `redirect: "error"`. No secrets in the repo; lockfile committed; `npm audit` clean.

## Deploy (owner only, free plan)

```sh
npx wrangler kv namespace create SNAPSHOTS   # paste the id into wrangler.toml
npx wrangler secret put CG_API_KEY           # optional
npx wrangler deploy
```

## Roadmap to revenue

The core (`src/core/`) is pure and I/O-free, and each endpoint under `/api/v1/` maps to a future product: issuer-power registry API, key map, wallet exposure, and change feed (alerts / webhooks / embeddable widget).

## License

MIT
