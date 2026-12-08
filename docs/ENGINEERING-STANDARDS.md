# OpenGuard Labs Engineering Standards

**Version 0.3**  
**Date:** 7 December 2026, Africa/Johannesburg (SAST)  
**Owner:** Ayuba Alli, OpenGuard Labs  
**Applies to:** every OpenGuard Labs web and mobile build, including work done by AI coding agents

These are binding, checkable rules. A change that fails a MUST rule is not ready to merge or ship.

## Changelog

- **0.3 — 7 December 2026 (SAST).** Monthly standards refresh, approved by Ayuba: OWASP ASVS 5.0.0 Level 1 (Level 2 for secrets or wallet signing); Worker `fetch()` `redirect: "error"`; Worker Previews instead of Version URLs, with 30-day / 100-version retention and a git-tag fallback; GitHub Actions pinned to commit SHAs; design principles (not a single library), including 3:1 control-border contrast; and binding hardening release gates. Astryx is a reference only; pin 0.7.19 only if a build uses it.
- **0.2 — 6 December 2026 (SAST).** Minimalism as the default; design-system references.
- **0.1 — 6 December 2026 (SAST).** Initial draft.

## How to apply these rules

- **MUST** — required. A failing MUST blocks merge and release.
- **SHOULD** — the default. If you deviate, say why in the pull request, in one line.
- **Evidence** — put the proof in the pull request: command output, Lighthouse scores, phone-width screenshots, or a preview URL.
- **Exceptions** — only Ayuba can grant one, in writing (a pull-request comment or a direct message), with a time limit. Agents cannot grant exceptions.
- **Hard stops** — these three need his written exception, and almost never get one: never handle seed phrases or private keys; never change the `solana-openguard` repository without his explicit approval for that change; never add a paid plan or a payment method.

## Scope

OpenGuard Labs builds blockchain risk intelligence. Products today:

| Product | Role | Constraint |
| --- | --- | --- |
| `solana-openguard` | Token inspector | Do not change this repo unless Ayuba explicitly approves the exact change |
| `openguard-preswap` | Pre-swap safety checker, Cloudflare Workers free plan, at https://openguard-preswap.allibaba112.workers.dev | All rules in this document apply |
| iOS and Android apps | Planned | Design web UI so it can be carried over; store rules in section 8 apply as soon as an app is built |

The stack is Solana first and will expand to other chains. Products handle wallet addresses and token data. They never handle private keys or seed phrases. Core risk checks stay read-only and must not require a wallet connection unless Ayuba approves that change.

---

## 1. Security

Web work is designed and tested against the [OWASP Top 10:2025](https://owasp.org/Top10/2025/en/) and verified against the [OWASP Application Security Verification Standard (ASVS) 5.0.0](https://asvs.owasp.org/) ([v5.0.0 release, 30 May 2025](https://github.com/OWASP/ASVS/releases/tag/v5.0.0_release)). Mobile apps are also verified against the [OWASP Mobile Application Security Verification Standard (MASVS)](https://mas.owasp.org/MASVS/). The latest published MASVS release verified for this document is [v2.1.0](https://github.com/OWASP/masvs/releases/tag/v2.1.0) (18 January 2024).

### MUST

1. Address every OWASP Top 10:2025 category that applies to the change, especially broken access control (A01), security misconfiguration (A02), software supply chain failures (A03), cryptographic failures (A04), injection (A05), insecure design (A06), authentication failures (A07), software or data integrity failures (A08), logging and alerting failures (A09), and mishandling of exceptional conditions (A10).
2. For iOS and Android, meet MASVS control groups STORAGE, CRYPTO, AUTH, NETWORK, PLATFORM, CODE, and PRIVACY. Treat RESILIENCE (anti-tamper) as SHOULD until a store release needs it.
3. Store secrets (API keys, access tokens, credentials) only in the platform secret store: Cloudflare Worker secrets, GitHub Actions secrets, or the mobile OS Keychain / Android Keystore. Never put a secret in client code, the git repository, a committed `.env` file, a screenshot, a log, a pull request, or chat. If a secret leaks, rotate it. The CoinGecko API key stays server-side and is never printed.
4. Serve HTTPS only. Set security headers on every HTML and API response, following the [OWASP Secure Headers Project configuration proposal](https://secure-headers-project.owasp.org/best-practices/):
   - `Strict-Transport-Security: max-age=63072000` and add `includeSubDomains` only on a domain OpenGuard controls
   - `Content-Security-Policy` of at least `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests`. Do not use `'unsafe-eval'` or `'unsafe-inline'`. Use nonces or hashes for any required inline script or style
   - `X-Content-Type-Options: nosniff`
   - `Referrer-Policy: no-referrer`
   - `Permissions-Policy` that disables unused features, including camera, microphone, geolocation, and payment
5. Validate every external input (mint addresses, wallet addresses, query parameters, headers, body fields). Reject invalid input; do not pass it through to an RPC, HTML, or log. Encode all untrusted output. Treat injection and cross-site scripting as merge blockers. Follow the [OWASP Content Security Policy Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html) when tightening CSP.
6. Run `npm audit` (or the repo's equivalent) in CI. Do not merge or ship with unfixed high or critical vulnerabilities unless Ayuba has approved a written, time-boxed exception. Keep a committed lockfile and install in CI with `npm ci` (or the package manager's lockfile-strict equivalent): [npm ci](https://docs.npmjs.com/cli/commands/npm-ci). Enable [Dependabot alerts](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-alerts) and [Dependabot security updates](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-security-updates) on every repo this standard covers; both are included with GitHub Free.
7. Give CI and hosting tokens the least privilege that still works: one service, minimal scopes, no wildcard account tokens, and a short lifetime where the platform allows it. Pin GitHub Actions and reusable workflows to a full commit SHA, or lock workflow dependencies with a lockfile, following the [OWASP GitHub Actions Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/GitHub_Actions_Security_Cheat_Sheet.html). Set least-privilege `permissions` on `GITHUB_TOKEN` ([GitHub Docs](https://docs.github.com/en/actions/tutorials/authenticate-with-github_token)).
8. Never request, accept, store, transmit, or log a seed phrase, private key, or raw signing key. There is no support, debug, or “backup” exception. The product UI must say that we never ask for them.
9. If a feature will request a wallet signature, show a clear, human-readable summary of what will be signed. Blind signing is forbidden. Read-only token checks must not require a wallet connection unless Ayuba has approved that change.
10. Rate-limit public endpoints. A single client must not be able to trigger unbounded RPC or API fan-out. Return `429` when the limit is hit. Do not leak internals in error bodies. Log enough to debug, and never log secrets or full wallet-query histories by default.
11. Follow the Protection of Personal Information Act 4 of 2013 (POPIA). Official text: [South African Government](https://www.gov.za/documents/protection-personal-information-act). The [Information Regulator](https://inforegulator.org.za/) enforces it. In practice:
    - Collect and keep only what the feature needs (minimality, section 10).
    - A wallet or token address can be personal information when it can identify a person. Do not store or log query history by default.
    - Do not sell or share personal information.
    - Publish a privacy notice that states what is processed, why, and which third parties are used (chain RPC, price APIs).
    - Protect personal information with reasonable security safeguards (section 19).
12. Verify web and API work against [OWASP ASVS 5.0.0](https://asvs.owasp.org/) Level 1. Use Level 2 for any endpoint that holds secrets or handles wallet signing. The current release is [v5.0.0, 30 May 2025](https://github.com/OWASP/ASVS/releases/tag/v5.0.0_release).
13. Every Worker `fetch()` that carries a secret (the CoinGecko key, RPC auth, or any other credential) or goes to a URL built from user input must set `redirect: "error"`, so a redirect cannot forward secret headers or hop to an unvalidated host. Source: [Cloudflare changelog, 28 November 2026](https://developers.cloudflare.com/changelog/post/2026-11-28-fetch-redirect-error/).

### SHOULD

- Add `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Resource-Policy: same-origin` after confirming they do not break the app.
- Roll out a stricter CSP with `Content-Security-Policy-Report-Only` first, then enforce it.
- Send `Cache-Control: no-store` on responses that include wallet, token, or risk results. Static assets may be cached.
- Strip `Server` and other fingerprinting headers where the platform allows it.
- Include a short threat note in the pull request for a new endpoint or any wallet feature: what can go wrong, and what the change does about it.

### Pre-merge checklist

- [ ] MUST security headers are present on the preview URL, including a CSP with no `'unsafe-inline'` or `'unsafe-eval'`
- [ ] No secrets in the diff, the repo, or the logs
- [ ] Inputs are validated and outputs are encoded
- [ ] Lockfile is committed; CI uses `npm ci`; `npm audit` is clean of high and critical issues, or an approved exception is recorded
- [ ] New or changed Worker `fetch()` calls that carry a secret or use a user-input URL set `redirect: "error"`
- [ ] The change meets ASVS 5.0.0 Level 1, or Level 2 if it holds secrets or handles wallet signing
- [ ] Actions used by CI are pinned to a full commit SHA (or a workflow lockfile), with least-privilege `GITHUB_TOKEN` permissions
- [ ] No seed-phrase or private-key request in the UI or the API
- [ ] Public endpoints that were added or changed are rate-limited
- [ ] No new collection or retention of personal information without a privacy-notice update

---

## 2. Mobile-first and accessibility

Design for the phone first, because iOS and Android apps are coming. Then scale up to desktop.

### MUST

1. Design and test at **360px** width first. A layout that only works on a wide screen is not done.
2. Interactive targets are at least **44 × 44 pt** on iOS, per Apple's Human Interface Guidelines ([UI Design Dos and Don'ts](https://developer.apple.com/design/tips/) and [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons)), and at least **48 × 48 dp** on Android, per [Android Accessibility Help](https://support.google.com/accessibility/android/answer/7101858). On the web, use a **48 CSS-pixel** minimum hit area so the same UI can move to native apps. This is stricter than [WCAG 2.2](https://www.w3.org/TR/WCAG22/) Success Criterion 2.5.8 Target Size (Minimum), which is 24 CSS pixels at Level AA.
3. Body text and form controls are at least **16px**. Text can be resized to 200% (WCAG 1.4.4). Form fields stay at 16px or larger so iOS Safari does not zoom on focus.
4. Conform to **WCAG 2.2 Level AA**: all Level A and all Level AA success criteria. Official standard: [https://www.w3.org/TR/WCAG22/](https://www.w3.org/TR/WCAG22/) (W3C Recommendation, 12 December 2024). Conformance is defined in [Understanding Conformance](https://www.w3.org/WAI/WCAG22/Understanding/conformance.html). Pay particular attention to contrast (1.4.3, 1.4.11), keyboard access, visible focus that is not fully hidden (2.4.11), a non-drag alternative where dragging is used (2.5.7), and accessible authentication if login is added (3.3.8).
5. Control borders and other UI component edges have at least **3:1** contrast against the adjacent surface, in both light and dark appearance (WCAG 2.2 Success Criterion 1.4.11 Non-text Contrast). This is a design principle, not a requirement to use any one library's token.
6. Support light and dark appearance through the system preference (`prefers-color-scheme`). Both themes meet AA contrast.
7. For user-facing web changes, [Lighthouse](https://developer.chrome.com/docs/lighthouse) in **mobile** emulation scores **Performance ≥ 90** and **Accessibility ≥ 95**. Record the scores and the Lighthouse version in the pull request. Scoring is documented at [Performance scoring](https://developer.chrome.com/docs/lighthouse/performance/performance-scoring) and [Accessibility scoring](https://developer.chrome.com/docs/lighthouse/accessibility/scoring).
8. Screenshot and test at **360, 390, and 414** CSS pixels. The page must not scroll sideways (except an intentional code block or table). Buttons stay easy to tap; text stays readable without pinch-zoom.

### SHOULD

- Also test 768 and 1280 CSS pixels.
- Lighthouse Best Practices ≥ 90.
- Honour `prefers-reduced-motion`.
- Keep a visible focus ring with at least 3:1 contrast against the adjacent background.

### Pre-merge checklist

- [ ] Screenshots at 360, 390, and 414 (light and dark if the change is visual)
- [ ] Tap targets and 16px type have been checked
- [ ] Control borders meet at least 3:1 contrast against the surface in light and dark
- [ ] Lighthouse mobile Performance ≥ 90 and Accessibility ≥ 95, with scores in the pull request
- [ ] No sideways page scroll at 360px

---

## 3. Design quality

The binding rules in this section are principles: OpenGuard's own unique, minimalist, accessible design — mobile-first, WCAG 2.2 AA, and a 3:1 contrast on control borders. No component library is the standard. Learn from current design systems; do not make the product look like one of them.

### MUST

1. Design is minimalist by default. These checks must pass on every user-facing screen:
   - One primary action per screen: only one visually dominant button or call to action. Other actions are visually quieter.
   - Generous whitespace from the spacing scale. A 360px screenshot must not be packed edge to edge without a reason in the pull request.
   - A restrained palette: neutrals plus one accent, OpenGuard yellow. No extra accent colour unless it is a named token and the pull request says why.
   - At most two font weights in any one view (for example regular and semibold).
   - No decorative clutter: no stock or neon gradients, ornamental shadows, emoji used as icons, or ornaments that do not convey information.
   - Progressive disclosure: the decision and the primary risk come first; raw authorities, extra metadata, and advanced detail expand on request.
   - Content before chrome: the result or task leads; navigation, toolbars, and marketing chrome stay out of the way.
2. Use a single design system with named tokens for colour, type, space, radius, motion, and elevation. Do not introduce one-off colours or font sizes in feature code. Non-React and native surfaces use the same token values even if they cannot use the same component library.
3. Use one deliberate type scale and one font pairing chosen for OpenGuard. Do not change fonts from page to page.
4. Do not use filler copy such as “revolutionize your workflow”, “next-generation”, “seamless”, “unleash”, or “the future of”, or generic stock illustrations.
5. Product images are real screenshots or recordings of the shipped product, never mockups of invented UI.
6. Copy is specific. Say what the product does (for example, “check who can mint, freeze, or control a token”) rather than vague claims.
7. Components are consistent and portable: the same names, states, and spacing so they can be reimplemented in React Native, Expo, or native iOS and Android without a redesign.
8. Learn from current patterns in the design references below, but never clone another product's brand, layout, or assets wholesale. Respect licences: MIT and similar permissive licences are fine, with attribution where the licence requires it. Do not copy logos, illustration packs, or a distinctive layout from another product.
9. Every user-facing visual change is shown to Ayuba before production.

### SHOULD

- Learn from the design references below when choosing patterns, components, or interaction details. Pick tools that serve OpenGuard's own look; do not adopt a library as the product's visual identity.
- If a build actually uses [Astryx](https://astryx.atmeta.com/), pin `@astryxdesign/*` packages to **0.7.19** (the latest release verified on 7 December 2026) and set `--color-border-control` so the control edge is at least 3:1 against the surface (this theme role was added in [Astryx v0.7.18](https://github.com/meta/astryx/releases/tag/v0.7.18)). Because Astryx is in Beta, pin exact versions. Upgrade only with `astryx upgrade --from <old> --apply` after Ayuba approves.
- Do not rewrite existing non-React apps onto a new UI library. `openguard-preswap` is plain TypeScript on Cloudflare Workers; it should mirror the same OpenGuard token values so it looks like the same product.
- iOS and Android apps use the same design tokens through the platform's own components, and follow [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/) and [Material Design 3](https://m3.material.io/) for platform conventions.
- Keep a short design-system note in the repo that lists tokens and components.
- Reuse an existing component before adding a new one.

### Design references

Use these official systems as pattern references, not as the OpenGuard standard and not as brands to copy. Each URL returned HTTP 200 on 7 December 2026, Africa/Johannesburg (SAST):

- [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/)
- [Material Design 3](https://m3.material.io/)
- [Radix UI](https://www.radix-ui.com/)
- [shadcn/ui](https://ui.shadcn.com/)
- [Fluent 2](https://fluent2.microsoft.design/)
- [IBM Carbon](https://carbondesignsystem.com/) (Apache 2.0)
- [Astryx](https://astryx.atmeta.com/) (Meta; MIT; React web; currently in Beta)

### Pre-merge checklist

- [ ] Minimalism checks pass: one primary action, generous whitespace, neutrals plus OpenGuard yellow, at most two font weights, no decorative clutter, progressive disclosure, content before chrome
- [ ] The UI looks like OpenGuard, not like a copied library or another product
- [ ] Control borders meet at least 3:1 contrast against the surface
- [ ] Tokens are used; no new raw colour or type values without a token
- [ ] No filler-copy or invented-UI screenshot violations
- [ ] If the build uses Astryx, packages are pinned to 0.7.19 and `--color-border-control` meets 3:1; otherwise this item is not applicable
- [ ] Non-React or native UI uses the same token values
- [ ] No wholesale clone of another product's brand, layout, or assets; licences respected
- [ ] Ayuba has approved the user-facing change

---

## 4. Code quality

### MUST

1. TypeScript with `"strict": true`. Do not add a new `any` unless a comment explains why, and a precise type is planned in the same pull request or a linked issue.
2. Lint and format run in CI (ESLint and Prettier, or a single equivalent such as Biome). The pull request must pass both.
3. One concern per pull request. Do not mix an unrelated refactor with a feature or a fix.
4. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/): `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `security`, or `revert`.
5. Each repo has a README that covers purpose, local run, test, and deploy, and an `.env.example` (or equivalent) that lists environment variables with no secret values.

### SHOULD

- Keep functions and modules small and named for their risk or interface job.
- Stay on the existing stack (Cloudflare Workers and the current UI approach) rather than introducing a new framework. No UI library is the design standard; do not add one without a reason in the pull request.
- Remove dead code in its own pull request.

### Pre-merge checklist

- [ ] `strict` is still on; no unexplained `any`
- [ ] Lint and format are clean
- [ ] Commit messages follow Conventional Commits
- [ ] README or env docs are updated if behaviour or variables changed

---

## 5. Testing

### MUST

1. Unit-test risk logic (authority, mint, freeze, and any scoring or policy decision). New risk behaviour ships with tests in the same pull request.
2. An end-to-end smoke test at phone width (360 CSS pixels) covers the primary user path. Use a free runner (Playwright or equivalent) on GitHub Actions.
3. CI is required and stays on the free GitHub Actions plan. A red CI run blocks merge. Do not ignore failing tests or skip CI to ship. Pin Actions and reusable workflows to a full commit SHA, or use a workflow dependency lockfile, following the [OWASP GitHub Actions Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/GitHub_Actions_Security_Cheat_Sheet.html). CI installs from the committed lockfile with `npm ci` (or equivalent).
4. Tests must not use production secrets or paid APIs. Use fixtures or a free test endpoint.

### SHOULD

- Every exported risk function has at least one passing case and one failing case.
- Keep the smoke test short (a few minutes at most).
- Add a regression test when a bug is fixed.

### Pre-merge checklist

- [ ] Risk-logic tests were added or updated if risk logic changed
- [ ] The phone-width smoke test passed in CI
- [ ] CI is green

---

## 6. Reviews and change control

### MUST

1. Every change goes through a pull request. Do not push directly to `main`.
2. Protect `main`: a pull request is required, CI must pass, direct pushes are blocked, and force-push is disabled. See [About protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches).
3. Ayuba approves anything user-facing (copy, layout, behaviour, or a public API) before production.
4. Do not change the `solana-openguard` repository without Ayuba's explicit approval for that change. If a standards fix is needed there, stop and ask first.
5. Every production deploy has a documented rollback and instructions for how to run it. Use Worker Previews for pull-request previews; never use Version URLs, which run with production bindings. Cloudflare deletes Worker versions older than 30 days, except the 100 most recent and what is currently deployed, so rollback can only reach one of those 100 most recent versions. Keep a git tag as the fallback so a previous build can be redeployed if a Worker version has been deleted. If rollback is not possible, do not ship. Source: [Cloudflare changelog, 19 November 2026](https://developers.cloudflare.com/changelog/post/2026-11-19-workers-pages-version-retention/).

### SHOULD

- Keep pull requests small enough to review in one sitting.
- Agents include a short pull-request summary: why, what changed, how it was checked, and any remaining risk.
- Do not force-push to a shared branch after review has started.

### Pre-merge checklist

- [ ] A pull request is open against `main`; this is not a direct push
- [ ] User-facing changes have Ayuba's approval
- [ ] If the repo is `solana-openguard`, explicit approval is recorded
- [ ] Rollback steps are written in the pull request, including a git tag as fallback
- [ ] The preview is a Worker Preview URL, not a Version URL

---

## 7. Release and operations

### MUST

1. Deploy to a Worker Preview URL first, not a Version URL (Version URLs run with production bindings). Production follows only after preview checks and, for user-facing work, founder approval. Source: [Cloudflare changelog, 19 November 2026](https://developers.cloudflare.com/changelog/post/2026-11-19-workers-pages-version-retention/).
2. Version releases with semantic versioning. Keep a `CHANGELOG.md` for user-visible and security changes ([Keep a Changelog](https://keepachangelog.com/) is a good format).
3. Monitor with free-tier tools only: Cloudflare Workers analytics and logs on the free plan, plus CI. Any new monitoring product needs founder approval and must not require a payment method.
4. On an incident: (1) contain it — rate-limit, disable the failing route, or roll back; (2) tell Ayuba immediately if there is a data leak, a secret leak, a signing-related bug, or a user-facing outage; (3) preserve logs; (4) fix with a pull request; (5) write a short incident note covering what happened, who was affected, what changed, and how it will be prevented.

### SHOULD

- Tag releases in git.
- Keep a one-page runbook for deploy, rollback, and secret rotation.
- Watch error rates after each production deploy.

### Pre-release checklist

- [ ] The preview is a Worker Preview URL (not a Version URL) and has been checked
- [ ] Version and changelog are updated if this is a release
- [ ] Rollback steps are recorded, and a git tag exists as fallback
- [ ] Hardening release gates have all passed
- [ ] No new paid service has been added

---

## Hardening release gates

These gates are required before a web or API build ships. They reduce the chance of a successful attack. No system is unhackable, and we do not claim otherwise. Use only free-tier tools; never add a payment method or buy a paid GitHub security product.

### MUST

1. The repo has a committed lockfile, and CI installs with `npm ci` (or the package manager's lockfile-strict equivalent). Source: [npm ci](https://docs.npmjs.com/cli/commands/npm-ci).
2. `npm audit` reports zero high or critical vulnerabilities, unless Ayuba has approved a written, time-boxed exception.
3. [Dependabot alerts](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-alerts) and [Dependabot security updates](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-security-updates) are enabled. Both are included with GitHub Free.
4. GitHub secret scanning and push protection are enabled. These features are free for public repositories on GitHub.com and do not require a paid Secret Protection product; they are not free for private repositories. Do not make a repo private, or buy a paid product, to get them. Sources: [Secret scanning](https://docs.github.com/en/code-security/concepts/secret-security/secret-scanning) and [GitHub security features](https://docs.github.com/en/code-security/getting-started/github-security-features).
5. CodeQL code scanning is enabled and runs on pull requests. Code scanning is free for public repositories on GitHub.com; it is not free for private repositories (that would require paid GitHub Code Security, which we must not buy). Source: [Code scanning](https://docs.github.com/en/code-security/concepts/code-scanning/code-scanning).
6. `main` is branch-protected: a pull request is required, CI must pass, direct pushes are blocked, and force-push is disabled. Source: [About protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches).
7. GitHub Actions are pinned to full commit SHAs, or a workflow dependency lockfile is in use, and workflows set least-privilege `permissions` on `GITHUB_TOKEN`. Sources: [OWASP GitHub Actions Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/GitHub_Actions_Security_Cheat_Sheet.html) and [Authenticating with the GITHUB_TOKEN](https://docs.github.com/en/actions/tutorials/authenticate-with-github_token).
8. Every HTML and API response has the section 1 security headers, including HSTS, a strict CSP with no `'unsafe-inline'` or `'unsafe-eval'`, `X-Content-Type-Options: nosniff`, `frame-ancestors 'none'`, `Referrer-Policy`, and `Permissions-Policy`.
9. All untrusted input is validated on the server, and untrusted output is escaped or encoded.
10. Public endpoints are rate-limited.
11. Secrets live only in Cloudflare Worker secrets or other platform secret stores. They are never in client code, the repo, or logs.
12. Two-factor authentication is enabled on the GitHub, Cloudflare, and npm accounts that can change this software. Sources: [GitHub 2FA](https://docs.github.com/en/authentication/securing-your-account-with-two-factor-authentication-2fa), [Cloudflare 2FA](https://developers.cloudflare.com/fundamentals/user-profiles/2fa/), and [npm 2FA](https://docs.npmjs.com/configuring-two-factor-authentication).

### Ship checklist

- [ ] Lockfile committed; CI uses `npm ci`
- [ ] `npm audit` has zero high or critical issues, or an approved exception is recorded
- [ ] Dependabot alerts and security updates are on
- [ ] Secret scanning and push protection are on (public repo, free tier)
- [ ] CodeQL runs on pull requests (public repo, free tier)
- [ ] `main` is protected: PR required, CI required, no direct push, no force-push
- [ ] Actions are SHA-pinned (or lockfiled) with least-privilege `GITHUB_TOKEN` permissions
- [ ] Strict security headers, including CSP without `'unsafe-inline'` or `'unsafe-eval'`
- [ ] Server-side validation and output escaping are in place
- [ ] Public endpoints are rate-limited
- [ ] No secrets in the client, the repo, or the logs
- [ ] 2FA is on for GitHub, Cloudflare, and npm

---

## 8. Mobile app store readiness

These rules apply as soon as an iOS or Android app is built or submitted. Web work must not invent features that would later break store rules.

### MUST

1. Complete [Apple App Privacy details](https://developer.apple.com/app-store/app-privacy-details/) and [Google Play Data safety](https://support.google.com/googleplay/android-developer/answer/10787469) accurately. The labels must match what the app and its SDKs actually collect.
2. Request only the permissions the feature uses. Justify each permission in the store listing and in the app. Remove unused SDKs and entitlements.
3. OpenGuard apps are risk-intelligence tools. They must not include hidden or undeclared crypto-trading, exchange, swap-execution, brokerage, ICO, or custodial-wallet features. Executing a swap or holding user funds is out of scope unless Ayuba approves it and a store-policy review is finished first.
4. Follow the [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), especially 3.1.5 Cryptocurrencies: no on-device mining; no paying users in crypto for tasks; wallets and exchanges have account and licensing rules OpenGuard does not currently meet.
5. Follow Google Play's [Financial features declaration](https://support.google.com/googleplay/android-developer/answer/13849271) and [Cryptocurrency Exchanges and Software Wallets Policy](https://support.google.com/googleplay/android-developer/answer/16329703). Do not declare the app as an exchange or a custodial wallet if it is not one. If a future wallet or trading feature is approved, complete the declaration and any required licences before shipping, including South Africa FSCA registration where that policy applies.
6. Copy must not imply that a pre-swap check executes a trade.
7. Do not request a seed phrase (this is also a store and safety issue). Do not mine cryptocurrency in the background.

### SHOULD

- In review notes, state clearly that the app inspects token risk and does not custody assets or execute trades.
- Recheck privacy labels when an SDK is added.
- Test a store build on a current iOS and Android official simulator or device.

### Pre-submit checklist

- [ ] Privacy labels and Data safety match actual collection
- [ ] The permission list is minimal and justified
- [ ] No trading, custody, or seed-phrase flows
- [ ] Store copy matches the product

---

## 9. Cost guardrail

### MUST

1. Stay on free tiers only: the Cloudflare Workers free plan, GitHub Actions free minutes, free Dependabot, and the free analytics already in use.
2. Never add a payment method, start a trial that requires a card, or upgrade a plan.
3. Any change that would incur a cost, even a small one, needs Ayuba's explicit approval before it is made.

### SHOULD

- Prefer tooling already included in Cloudflare or GitHub over a new free-tier vendor.
- If a change may approach a free-tier limit (Workers requests, Actions minutes), say so in the pull request.

### Pre-merge checklist

- [ ] No new paid service, trial, or payment method
- [ ] Any optional vendor is a no-card free tier, or it was not added

---

## 10. Definition of Done

A change is done only when all of the following are true. If an item cannot be met, the change is not done. Ask Ayuba; do not ship around the gap.

1. Every MUST rule in sections 1–9 that applies to the change is met, and every Hardening release gate that applies has passed.
2. The pre-merge (or pre-release / pre-submit) checklists that apply are complete, with evidence in the pull request.
3. CI is green on GitHub Actions.
4. Typecheck, lint, and format pass.
5. Risk-logic tests and the phone-width smoke test pass when those areas are affected.
6. Lighthouse mobile thresholds are met for user-facing web changes (Performance ≥ 90, Accessibility ≥ 95).
7. Preview has been checked at 360px, and at 390 and 414 for visual work, on a Worker Preview URL (not a Version URL). User-facing UI meets the section 3 minimalism checks and 3:1 control-border contrast.
8. No secrets are in the client, the repo, or the logs.
9. User-facing work has Ayuba's approval.
10. `solana-openguard` was not modified, or Ayuba gave explicit approval for the exact change.
11. Rollback steps are written.
12. README, env docs, and the changelog are updated when needed.
13. No paid service or payment method was added.
14. The founder can see what changed and how to undo it.

---

## Official sources

Standards cited in this document were checked against official pages on 6 December 2026, Africa/Johannesburg (SAST). Design-system, ASVS, Cloudflare, GitHub, npm, and hardening URLs were re-checked on 7 December 2026 and returned HTTP 200:

- [OWASP Top 10:2025](https://owasp.org/Top10/2025/en/)
- [OWASP MASVS](https://mas.owasp.org/MASVS/) and [MASVS v2.1.0 release](https://github.com/OWASP/masvs/releases/tag/v2.1.0)
- [OWASP ASVS](https://asvs.owasp.org/) and [ASVS 5.0.0 release](https://github.com/OWASP/ASVS/releases/tag/v5.0.0_release)
- [OWASP GitHub Actions Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/GitHub_Actions_Security_Cheat_Sheet.html)
- [Cloudflare: reject redirects in Workers fetch](https://developers.cloudflare.com/changelog/post/2026-11-28-fetch-redirect-error/)
- [Cloudflare: Workers and Pages version retention](https://developers.cloudflare.com/changelog/post/2026-11-19-workers-pages-version-retention/)
- [GitHub security features](https://docs.github.com/en/code-security/getting-started/github-security-features)
- [GitHub secret scanning](https://docs.github.com/en/code-security/concepts/secret-security/secret-scanning)
- [GitHub code scanning](https://docs.github.com/en/code-security/concepts/code-scanning/code-scanning)
- [Dependabot alerts](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-alerts)
- [Dependabot security updates](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-security-updates)
- [About protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
- [Authenticating with the GITHUB_TOKEN](https://docs.github.com/en/actions/tutorials/authenticate-with-github_token)
- [npm ci](https://docs.npmjs.com/cli/commands/npm-ci)
- [GitHub 2FA](https://docs.github.com/en/authentication/securing-your-account-with-two-factor-authentication-2fa)
- [Cloudflare 2FA](https://developers.cloudflare.com/fundamentals/user-profiles/2fa/)
- [npm 2FA](https://docs.npmjs.com/configuring-two-factor-authentication)
- [OWASP Secure Headers Project — best practices](https://secure-headers-project.owasp.org/best-practices/)
- [OWASP Content Security Policy Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html)
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) (W3C Recommendation, 12 December 2024)
- [WCAG 2.2 Understanding Conformance](https://www.w3.org/WAI/WCAG22/Understanding/conformance.html)
- [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/)
- [Apple UI Design Dos and Don'ts](https://developer.apple.com/design/tips/) (44 × 44 pt hit targets)
- [Apple Human Interface Guidelines — Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons)
- [Material Design 3](https://m3.material.io/)
- [Astryx](https://astryx.atmeta.com/) (Meta; MIT; currently in Beta)
- [Astryx Getting Started](https://astryx.atmeta.com/docs/getting-started)
- [Astryx source](https://github.com/meta/astryx)
- [Astryx v0.7.18](https://github.com/meta/astryx/releases/tag/v0.7.18) (`--color-border-control`)
- [Astryx v0.7.19](https://github.com/meta/astryx/releases/tag/v0.7.19)
- [Radix UI](https://www.radix-ui.com/)
- [shadcn/ui](https://ui.shadcn.com/)
- [Fluent 2](https://fluent2.microsoft.design/)
- [GitHub Primer](https://primer.style/) (MIT)
- [IBM Carbon](https://carbondesignsystem.com/) (Apache 2.0)
- [Android Accessibility Help — touch target size](https://support.google.com/accessibility/android/answer/7101858) (48 × 48 dp)
- [Lighthouse Performance scoring](https://developer.chrome.com/docs/lighthouse/performance/performance-scoring)
- [Lighthouse Accessibility scoring](https://developer.chrome.com/docs/lighthouse/accessibility/scoring)
- [Protection of Personal Information Act 4 of 2013](https://www.gov.za/documents/protection-personal-information-act)
- [Information Regulator (South Africa)](https://inforegulator.org.za/)
- [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- [Apple App Privacy details](https://developer.apple.com/app-store/app-privacy-details/)
- [Google Play Data safety](https://support.google.com/googleplay/android-developer/answer/10787469)
- [Google Play Financial features declaration](https://support.google.com/googleplay/android-developer/answer/13849271)
- [Google Play Cryptocurrency Exchanges and Software Wallets Policy](https://support.google.com/googleplay/android-developer/answer/16329703)
- [Conventional Commits](https://www.conventionalcommits.org/)
- [Keep a Changelog](https://keepachangelog.com/)

## Document control

Changes to this document need Ayuba's approval. After approval, agents and humans follow the approved version on every OpenGuard Labs web and mobile build. This file is kept at `/workspace/engineering/ENGINEERING-STANDARDS.md` for review. It is not pushed to a repository until Ayuba says so.
