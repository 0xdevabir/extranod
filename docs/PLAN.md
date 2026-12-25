# ExtraNod: build plan

Read `PRD.md` first. Dev port **3105**. Tick features here as they ship: one feature, one commit, one push.

## 1. Stack
Next.js 16 App Router, React 19, TypeScript strict, Tailwind 4, SQLite (`better-sqlite3`) + Drizzle, Zod, `sharp`, `idb`, Vitest, Playwright, pnpm.

Differences from a plain default setup, and why:
- **`sharp`**: photos must be checked, resized and cleaned on the server.
- **`idb` + a small hand-written service worker**: drafts and signatures must survive no signal.
- **Playwright**: tap counts, offline and double-send behaviour are the product's main promises, so they are tested in a browser.
- **No PDF library**: the record is a print page. Browsers save it as PDF, and names in any alphabet work without bundling fonts.
- **No email, SMS, payment or analytics service.**

Checked on this machine on 2026-12-25 (Node 24, pnpm 11):
- **pnpm 11 refuses `better-sqlite3`'s build script until allowed.** Commit `pnpm-workspace.yaml` with `allowBuilds:` / `  better-sqlite3: true`. Add any other package `pnpm install` names (probably `esbuild`). Without this a clean install fails.
- **Pin `typescript` to `~5.9`.** Latest is 7.1, but `typescript-eslint` and `eslint-config-next` accept only versions below 6.1. Use ESLint 9.
- **`sharp` strips EXIF and GPS by default** when re-encoding; `.autoOrient()` applies rotation first. Its prebuilt reads AVIF but not iPhone HEIC, and it happily opens SVG, so the format allow-list in section 7 is required.
- SQLite triggers can lock signed rows while still allowing a status change.

### Commands
`pnpm dev` (3105), `build`, `start` (3105), `lint`, `typecheck`, `test`, `test:e2e`, `seed`, `reset-password <email>`. `pnpm install && pnpm dev` must work with no `.env`: migrations run when the database is first opened, not at import (so `next build` never touches it).

### Env (`.env.example`, all optional)
| Name | Default | Use |
|---|---|---|
| `DATA_DIR` | `./data` | database, photos, generated secret. Gitignored |
| `APP_URL` | `http://localhost:3105` | base of approval links |
| `APP_SECRET` | made once, saved as `DATA_DIR/app-secret`, mode 0600 | derives link tokens. Changing it stops old links being re-shared |
| `TRUST_PROXY` | `0` | `1` = believe `X-Forwarded-For` for rate limits |

## 2. Structure
```
src/lib/money/      parse, format, line and tax maths      (pure, shared by browser and server)
src/lib/ledger.ts   job totals                              (pure)
src/lib/gate.ts     STOP / GO / own risk                    (pure)
src/lib/record/     content builder, canonical JSON, hashes (server)
src/lib/offline/    IndexedDB store, outbox, sync loop      (browser)
src/server/         db, auth, repositories, photos, links, sync handlers
src/app/            (marketing) /, (auth) /login /register, /app/..., /a/[token], /api/...
public/sw.js
drizzle/            generated migrations + hand-written triggers
```
Every repository function takes `businessId` from the session, never from the request. A record owned by someone else returns 404, not 403.

## 3. The capture surface: one page
`/app` is **one client-rendered page** holding home, capture, price, client view and signature. Views change through `?v=` and `history.pushState`, not Next navigation. Its HTML contains no user data, so the service worker can cache it safely, and once loaded every screen of the fast path works offline. Ordinary online pages: `/app/jobs/[id]` (ledger), `/app/extras/[id]` (history), `/app/extras/[id]/record`, `/app/jobs/[id]/summary`, `/app/settings`.

**Home**: current job name (tap to switch), sync line, `Photograph extra` (72 px, bottom), then this job's extras with plates. "Needs you" count at top.
**Price** (opens right after the photo): photo strip; grid of saved items; `Custom price`; collapsed "More" for reason, extra lines, markup, tax, credit, days; sticky bottom bar with the total and two buttons, `Get signature` and `Send link`.
**Client view**: see section 6.

Rules:
- `Photograph extra` is a label for `<input type="file" accept="image/*" capture="environment">`. **Write the empty draft to IndexedDB before the camera opens**; phones may reload the page while the camera is in front.
- Price fields use `inputmode="decimal"`. No modal dialogs on the fast path.
- `Send link` needs signal. On tap: sync the draft and photos, create the link, call `navigator.share`. Browsers may refuse if this takes too long after the tap (`NotAllowedError`): then show "Link ready" with a `Share` button and `Copy link`. Start uploading photos as soon as they are taken so the wait is short. A cancelled share sheet (`AbortError`) is not an error.
- Show progress on that button; offline it reads "Needs signal to send. You can still get a signature on this phone."

## 4. Data model
Ids are UUIDs. Times are ISO UTC text, except dates like `plannedFinish` (`YYYY-MM-DD`). All money is integer minor units.

- **businesses**: name, phone?, currency, taxMode (`none|exclusive|inclusive`), taxName, taxRateMilliPct, defaultMarkupMilliPct, linkDays (3|14|30), isDemo
- **users**: businessId, email (unique, lower-case), passwordHash (Node `scrypt`, per-user salt)
- **sessions**: tokenHash, userId, expiresAt. Cookie `httpOnly`, `SameSite=Lax`, `Secure` when `APP_URL` is https
- **jobs**: businessId, name, clientName?, address?, currency (copied from the business at creation), originalMinor, plannedFinish?, archivedAt?, lastUsedAt, nextExtraNo
- **saved_items**: businessId, name, unit, unitPriceMinor, currency, kind (`labour|item`), markupMilliPct, taxable, useCount, archivedAt?
- **extras**: jobId, number (per job, given by the server), currentApprovedVersionId?, billedMinor (default 0), billedAt?, riskStartedAt?, riskDecidedBy?, rev
- **extra_versions**: extraId, number (unique per extra), status (`draft|sent|approved|declined|superseded`), description, reason, addedDays, currency, taxMode, taxName, taxRateMilliPct, linesJson (client-visible), internalJson (unit cost, markup: never sent to the client), netMinor, taxMinor, totalMinor, contentJson?, contentHash?, lockedAt?
- **photos**: businessId, extraId, sourceSha256, storedSha256, width, height, bytes
- **version_photos**: versionId, photoId, position
- **approval_links**: versionId, nonce, tokenHash (unique), expiresAt, revokedAt?, firstSeenAt?, viewUntil?
- **decisions**: versionId (unique), decision (`approved|declined`), declineReason?, signerName, signatureKind (`drawn|typed`)?, signatureJson?, method (`link|contractor_phone`), statement, shownJobTotalMinor, deviceAt, receivedAt, recordHash
- **questions**: linkId, versionId, body, askedAt, answer?, answeredAt?
- **extra_events**: extraId, seq, type, payloadJson, at, prevHash, hash. Append only
- **sync_ops**: opId, businessId, type, resultJson, at
- **rate_limits**: key, windowStart, count

SQLite: WAL, `foreign_keys=ON`, `busy_timeout=5000`, writes in `BEGIN IMMEDIATE`. No cascade deletes into signed data.

**Triggers** (each has a test that tries raw SQL):
- `extra_versions`: once `lockedAt` is set, no content or price column changes and no delete. Only `status` may change.
- `version_photos`: no insert, update or delete for a locked version. `photos`: no hash change or delete while used by a locked version.
- `decisions`, `extra_events`: no update, no delete.

## 5. Money rules
Quantities are integers in thousandths (`qtyMilli`; 1.5 → 1500). Percentages are integers in thousandths of a percent (`20% → 20000`, `8.875% → 8875`). Do multiplication in `BigInt`; return safe integers or throw. **Round half away from zero**, only at the points below. Never use floating point.

```
lineAmount = round(qtyMilli × unitMinor × (100000 + markupMilliPct) / 100000000)
base       = sum of lineAmount where taxable
none:      tax = 0;                                   net = sum;        total = sum
exclusive: tax = round(base × rate / 100000);         net = sum;        total = sum + tax
inclusive: tax = base − round(base × 100000 / (100000 + rate)); net = sum − tax; total = sum
```
Decimals per currency come from `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits` (JPY 0, EUR 2, KWD 3). Parse typed text without `parseFloat`; accept `,` or `.` as the decimal mark; reject too many decimals and unclear input like `1,234.5,6`. Limits: 20 lines, quantity up to 100,000, each amount and total up to 10^12 minor units, tax 0-100%, markup 0-500%, added days −365 to 365.

The client sees description, quantity, unit and line amount. **Unit cost and markup never leave the contractor's session**: not in the page, API reply, print record or hash content.

### Worked examples: price (all are test cases)
| # | Setup | Lines | Amounts | Net | Tax | Total |
|---|---|---|---|---|---|---|
| A | GBP, exclusive 20% | 1.5 h × 45.00; 2 × 12.35 with 15% markup | 6750, 2841 | 9591 | 1918 | **11509** |
| B | EUR, inclusive 21% | 3 × 40.00 | 12000 | 9917 | 2083 | **12000** |
| C | USD, exclusive 8.875%, labour untaxed | 2 h × 75.00 (no tax); 10.5 × 4.99 | 15000, 5240 | 20240 | 465 | **20705** |
| D | JPY, exclusive 10% | 3 × 1234 | 3702 | 3702 | 370 | **4072** |
| E | GBP, exclusive 20%, credit | 1 × −80.00 | −8000 | −8000 | −1600 | **−9600** |
| F | rounding | 0.5 × 0.01; 0.5 × −0.01 | 1; −1 | | | |
| G | EUR, exclusive 19% | 33.33 + 33.33 + 33.34 | 3333, 3333, 3334 | 10000 | 1900 | **11900** |
| H | any, no tax | 1 × 25.00 | 2500 | 2500 | 0 | **2500** |
| I | GBP, exclusive 20% | 1 × 125.00 | 12500 | 12500 | 2500 | **15000** |
| J | GBP, inclusive 20%, with credit | 2.5 × 19.99; 1 × −10.00 | 4998, −1000 | 3332 | 666 | **3998** |

### Job totals
```
approved(extra) = total of currentApprovedVersion, else 0
approvedExtras  = Σ approved            newTotal = originalMinor + approvedExtras
waiting         = Σ (latest.total − approved) where latest status is sent
atRisk          = Σ (latest.total − approved) where own risk is recorded and latest is not approved
billed          = Σ billedMinor         unbilled = approvedExtras − billed   (negative = "credit to give")
daysAdded       = Σ addedDays of current approved versions;  newFinish = plannedFinish + daysAdded (calendar days)
```
`waiting` and `atRisk` are information only. They are never added to `newTotal`, and one extra may appear in both.

### Worked example: one job, step by step (test as one sequence)
GBP, original 12,000.00, planned finish 2027-03-10.

| Step | newTotal | waiting | atRisk | billed | unbilled | finish |
|---|---|---|---|---|---|---|
| 1 Job created | 1200000 | 0 | 0 | 0 | 0 | 03-10 |
| 2 Extra 1 v1 sent (example A, +1 day) | 1200000 | 11509 | 0 | 0 | 0 | 03-10 |
| 3 v1 approved | 1211509 | 0 | 0 | 0 | 11509 | 03-11 |
| 4 Extra 1 marked billed | 1211509 | 0 | 0 | 11509 | 0 | 03-11 |
| 5 Extra 1 v2 sent (example I, +2 days) | 1211509 | 3491 | 0 | 11509 | 0 | 03-11 |
| 6 v2 approved | 1215000 | 0 | 0 | 11509 | 3491 | 03-12 |
| 7 Extra 2 (24000) sent, then declined | 1215000 | 0 | 0 | 11509 | 3491 | 03-12 |
| 8 Extra 3 credit (example E) approved | 1205400 | 0 | 0 | 11509 | −6109 | 03-12 |
| 9 Extra 4 (50000) draft, started at own risk | 1205400 | 0 | 50000 | 11509 | −6109 | 03-12 |
| 10 Extra 4 sent and approved | 1255400 | 0 | 0 | 11509 | 43891 | 03-12 |

Also test: if v2 in step 5 is declined instead, every number returns to step 4.

## 6. Signing

### Life of a version
`draft → sent → approved | declined`; an undecided or declined version becomes `superseded` when a newer one is made. An approved version stays `approved` as history.
- **Locked** when its first link is made or a decision is stored, whichever is first.
- Editing a locked version makes the next version as a draft and, in the same transaction, revokes all links of the old one. The current approved version keeps counting until the new one is approved.
- Cancelling a signed extra is a new version with no lines, total 0, 0 days, description "Cancelled: …". It needs a signature too.

### Private links
- Token = `base64url(HMAC-SHA256(APP_SECRET, "approval-link:v1:" + linkId + ":" + nonce))`: 43 characters, 256 bits; `nonce` is 16 random bytes. The database keeps only `SHA-256(token)`. The server can rebuild the token so the owner can share again without storing it. If the rebuilt hash does not match (secret changed), make a new link.
- URL `/a/<token>`. Check the shape first, then look up by hash. Unknown → plain 404. Expired or turned off → "This link no longer works. Ask <business> for a new one", with no job data.
- Expires after `linkDays`. After a decision it is read-only until `viewUntil` = decision + 90 days, unless turned off.
- Headers on `/a/*`: `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`. Preview tags say only "Approval request from <business>".
- **Opening the page changes nothing.** WhatsApp and iMessage fetch links to build previews. `firstSeenAt` is set by a POST the page sends after being visible for 2 seconds.
- Never log full token URLs.

### What the client sees, in order
Business name and phone → "Extra work for your approval" → photos (tap to enlarge) → description and reason → lines, tax, **total** → added days → current and new job total → `Approve <amount>` / `Decline` / `Ask a question` → small print: "ExtraNod keeps a clear signed record. Rules on signatures and contracts vary by place, so check what applies to you." For version 2+, show "Replaces version 1, <old total>" and what changed. Credits read "Reduces your total by …".

### Deciding by link
POST carries the `contentHash` and `shownJobTotalMinor` that were on screen. In one `BEGIN IMMEDIATE` transaction check: link live, version `sent`, hash equal, job total equal. If the total moved, reply 409 "The job total has changed. Please check it and approve again". Two people deciding at once: the first wins, the second sees the stored result. A repeat of the same decision returns the stored result.

### Deciding on the contractor's phone
The signature is one self-contained outbox item: opId, extraId, versionId (made on the device), full content, photo ids in order, displayed totals, decision, name, signature, `deviceAt`. The server recalculates the price from the content, using the currency and tax settings carried in the item (range-checked; currency must equal the job's), and refuses if totals differ from those displayed.
- Same version already locked with identical content → decide that version.
- Already decided → keep the first decision, store the second as an event, report "already answered". Never drop a signature silently.
- Content differs from what the server holds → store as the next version number, revoke older links, mark older undecided versions `superseded`, add an `offline_overlap` event and show a notice on the extra.
- The client view hides all contractor navigation; `Hand back to <business>` ends it and clears the client view from history.

### Signature data
`drawn`: strokes as JSON, integer x/y 0-1000 on a 5:2 pad; at most 200 strokes and 5,000 points; at least 10 points and 5% of the pad's width. Rendered as SVG paths built from validated integers. `typed`: the name plus a ticked box "This is my signature". Name 2-100 characters. Clearing and turning the phone must not lose the rest of the form.

### Fingerprint
Canonical JSON: keys sorted by code unit, no spaces, strings NFC, integers only, UTF-8; SHA-256 hex.
- `contentHash` over: schema 1, versionId, extra and version number, business name, job name, client name, description, reason, currency, tax settings, client-visible lines, net, tax, total, addedDays, and photos as `[{position, storedSha256}]`.
- `signatureHash` = SHA-256 of canonical signature data (or null).
- `recordHash` over: contentHash, decision, declineReason, signerName, signatureHash, method, statement, shownJobTotalMinor, deviceAt, receivedAt.
- Approve statement: "I have seen the details, price and added days above, and I approve this extra work at this price."
- Each `extra_events` row hashes its own content plus `prevHash`.
- `Check record` re-hashes stored content, signature, photo files on disk and the event chain, and names the part that fails.

**Honest limit, shown in the README and on the check screen:** this is tamper-*evident*, not tamper-proof. Someone who controls the server could rewrite everything consistently. The safeguard is that both sides can keep a copy showing the full fingerprint, so the record page prints it in full. `deviceAt` comes from the phone's clock and is labelled so.

## 7. Photos
**Phone:** decode, correct rotation, resize to 2048 px longest side, JPEG quality 0.8, keep as `ArrayBuffer` in IndexedDB (not `Blob`; old iPhones lose them). Safari can decode the phone's own HEIC; if a browser cannot, say "This photo type can't be read here. Take it with the camera button instead."

**Server** `PUT /api/photos/:id?extraId=` with the raw image as body:
1. Session, ownership, at most 6 per extra, 2,000 per business.
2. Read the stream and stop above **8 MB**; do not trust `Content-Length`.
3. Ask `sharp` for the real format: allow `jpeg`, `png`, `webp` only. Ignore file name and `Content-Type`. SVG, GIF, HEIC, AVIF, PDF → 415. Animated files → 415. `limitInputPixels` 40 million, `failOn: 'error'`.
4. `.autoOrient()`, resize to 2048 px and a 480 px thumbnail, re-encode JPEG. **All metadata including GPS is dropped.** Never keep the original.
5. Write to a temporary name then rename: `DATA_DIR/photos/<businessId>/<photoId>.jpg`. Ids are validated UUIDs. Store the SHA-256 of the saved file.
6. Same id and same upload hash → return the first result. Same id, different bytes → 409.

**Serving:** never from `public/`. `/api/photos/:id` needs the owner's session; `/a/<token>/photos/<n>` needs a live link and serves only that version's photos. Headers: `image/jpeg`, `nosniff`, `Cache-Control: private, no-store`. Remove unattached photos older than 7 days when the database opens.

## 8. Offline and sync
IndexedDB `extranod-<userId>`: `drafts`, `photos`, `outbox`, `cache` (jobs, saved items, settings, extras). Screens read the local store first, then refresh.

**Outbox order per extra:** `save_draft` → photo uploads → `decide`. Extras are independent, so one failure does not block others. Waiting `save_draft` items for an extra collapse into the newest; the server ignores a `rev` it has already passed. `decide` items never collapse and are removed only after the server confirms.

**No duplicates:** ids are created on the phone once and stored before sending. `POST /api/sync` takes one item with `opId`; the server checks `sync_ops`, does the work and stores the result in the same transaction. A repeat returns the stored result. An `opId` belonging to another business → 404.

**When it sends:** after adding an item, on `online`, on page visible, on app open, and by retry with growing delay (2 s to 5 min, random jitter). Do not trust `navigator.onLine`; a failed request means offline. iPhones have no Background Sync, so nothing uploads while the app is closed: **say so in the interface.** Use Web Locks for one sender per browser, with an IndexedDB lease as fallback. Timeouts: 30 s, photos 90 s.

**Failures:** network, 429, 5xx → retry. 401 → pause and ask to sign in as the same user. Other 4xx → "Needs attention" with a plain reason. A signed item cannot be discarded, only retried or saved as a file.

**Service worker** (`public/sw.js`, registered in production builds only so it does not fight hot reload): cache-first for `/_next/static/*`; `/app` network-first with a 3 s limit then the cached page; everything else untouched. Never cache `/api/*`, `/a/*` or photos. Delete old caches on activate. Web manifest with icons so it can be added to the home screen.

**Storage loss:** call `navigator.storage.persist()`. Safari can clear a site's storage after 7 days without use unless it is on the home screen, and the home-screen app has separate storage from Safari. Suggest adding it after the first saved extra, only when nothing is waiting to upload.

## 9. Routes
| Route | Notes |
|---|---|
| `POST /api/auth/register`, `/login`, `/logout` | |
| `GET /api/bootstrap` | settings, active jobs, saved items, extras for the local cache, "Needs you" count |
| `PATCH /api/business` | |
| `POST /api/jobs`, `PATCH /api/jobs/:id` | original price is locked once any extra is approved |
| `POST/PATCH /api/saved-items[/:id]` | |
| `POST /api/sync` | `save_draft`, `decide` |
| `PUT/GET /api/photos/:id` | |
| `POST /api/versions/:id/link`, `DELETE /api/links/:id` | create or re-share, turn off |
| `POST /api/extras/:id/revise`, `/risk`, `/billed` | |
| `POST /api/questions/:id/answer` | |
| `GET /api/extras/:id/check` | fingerprint check |
| `/a/:token` + `POST /a/:token/seen`, `/decide`, `/question` | client side |
| `GET /api/health` | |

All input goes through Zod. All writes require a same-origin `Origin` header. Errors are `{error:{code,message}}` with a sentence a tradesperson understands.

**Limits:** login 5 per 15 min per email; register 10 per hour, `/a/*` page views 60 per min per IP; decisions and questions 10 per min per link, 20 questions per link. Without `TRUST_PROXY=1` the IP is unknown: use one shared bucket at ten times the IP limit.
**Headers:** CSP `default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` (inline scripts are allowed because the cached page cannot carry a per-request nonce; dev also needs `'unsafe-eval'`), `nosniff`, `Permissions-Policy` limiting camera to self.

## 10. Design direction
Site signage and a docket book, not office software.
- **Colour:** concrete `#E9ECEE` page, white cards, ink `#14181C`, chalk-line blue `#1746B8` for links and focus, tape-measure yellow `#FFC61A` with ink text for the main action. **Green `#0B6B35` and red `#B3201A` are reserved for the work gate**; no other part uses them, so errors are ink on white with a thick left bar and an icon. Light theme only: it reads best in sun.
- **Type:** Barlow Semi Condensed 600/700 for headings, prices and plates; Atkinson Hyperlegible Next for text. Both from `@fontsource`, served locally. Prices line up (check tabular figures; if missing, right-align fixed-width digits).
- **Signature element:** the gate plate, a full-width sign with a heavy word, icon (octagon / tick) and one line of detail. Own risk adds diagonal hatching.
- **Record page:** looks like a carbon-copy docket: number `Extra 3, version 2` top right, ruled lines, a perforated edge on screen that is absent in print.
- **Layout:** actions at the bottom, one main action per screen, square-ish 6 px corners, no gradients, no stock photos.
- **Motion:** only the plate turning from STOP to GO (200 ms), off for reduced motion.
- **Words:** short site English. "Waiting for Anna", not "Pending approval". Never "legally binding".

## 11. Feature checklist
Each ends with typecheck, lint, unit tests green, then commit and push.

- [x] **F1 Base app.** Scaffold, pinned versions, `allowBuilds`, design tokens, fonts, database opening with migrations, security headers, `/api/health`, test setup. *Done when* a fresh clone runs with `pnpm install && pnpm dev` and `pnpm build` passes.
- [x] **F2 Money, ledger and gate rules.** Pure functions and formatting. *Done when* every table in section 5 is a passing test, plus typed-number parsing and all gate states.
- [x] **F3 Accounts and business settings.** Register, login, logout, 90-day renewing session, currency/tax/markup setup, rate limits, `reset-password`. *Done when* another business's ids return 404 and sessions are revoked on password reset.
- [x] **F4 Jobs.** Create, edit, switch, archive; empty state leads straight to the first job.
- [x] **F5 Capture on the phone.** `/app` page, camera, resize, IndexedDB drafts, "Choose job later". *Done when* a reload at any point keeps photo and text.
- [x] **F6 Photo pipeline.** Section 7. *Done when* tests cover GPS removal, rotation, disguised SVG, GIF, HEIC, 8 MB + 1 byte, oversized pixels, a repeat upload, someone else's photo.
- [x] **F7 Quick pricing.** Saved items, custom price, lines, markup, tax, credit, days, sticky total. *Done when* unit cost and markup are absent from every client-visible payload.
- [x] **F8 Sync and offline.** Outbox, `/api/sync`, service worker, status line, expired-login pause, logout warning. *Done when* browser tests pass for: capture offline then reconnect; reply lost after the server saved; two tabs; reload mid-upload. Each ends with exactly one extra and the right photos.
- [x] **F9 Sign on this phone + locked record.** Client view, drawn/typed signature, decline, fingerprints, triggers. *Done when* the fast path test passes at **6 touches or fewer** and custom at 9 or fewer, offline signing syncs once, and raw SQL cannot alter a signed row.
- [x] **F10 Private link.** Create, share/copy, expire, turn off, client page, approve, decline with reason, question and answer, "seen", "Needs you" count. *Done when* tests cover expired, revoked, guessed, reused and simultaneous use, a preview fetch leaves no trace, and the link path is **5 touches or fewer**.
- [x] **F11 New versions and work gate.** Revise, revoke old links, old-versus-new for the client, plates everywhere, own-risk record.
- [x] **F12 Job ledger.** Totals, days, waiting, at risk, billed/unbilled, history per extra. *Done when* the ten-step example passes through the API, not only the pure functions.
- [x] **F13 Record and summary.** Print pages for A4 and Letter, client's own copy, `Check record`. *Done when* changing a photo file on disk is detected and a Bangla and a Greek name print correctly.
- [x] **F14 Landing page, demo data, README.** Honest landing page with real screens, `pnpm seed`, home-screen manifest check, README with setup, limits and phone testing. *Done when* the finish checks below pass.

## 12. Demo data
`pnpm seed` makes "Demo: Harbour Tiling" with `isDemo` (banner on every screen, "DEMO" on printed records), two jobs, and extras in every state: draft, waiting, approved, declined, v2 waiting on an approved v1, own risk, billed. Photos are simple generated drawings marked "DEMO PHOTO". It prints the login, does nothing if run twice, and refuses when `NODE_ENV=production` or `APP_URL` is not localhost.

## 13. Finish checks
1. Clean clone in a temporary folder: install, build, all tests, start on 3105.
2. In a phone-sized browser: register → job → extra → sign on the phone → total changes; then a second extra by link in a separate private window.
3. Same with the network off for the middle part.
4. Time the fast path by hand three times; report the median and that it was done in a desktop browser.
5. `grep -rniE "legally (binding|valid)|court-proof" src README.md` finds nothing.
6. `git ls-files` shows no `data/`, `.env`, database or photos.

## 14. Watch out
- **Testing on a real phone:** over `http://<computer-ip>:3105` browsers switch off service workers, `crypto.randomUUID`, Web Locks, sharing and clipboard. Make ids with a helper built on `crypto.getRandomValues`, and give each of the others a fallback. Offline opening needs HTTPS or localhost.
- Links made with the default `APP_URL` open only on the same computer. Show that note beside `Send link` when `APP_URL` is localhost.
- Playwright also uses 3105 with its own `DATA_DIR`, against a production build. Stop your own dev server first, by its process id.
- Next 16: `params`, `cookies()` and `headers()` are async; middleware is now `proxy.ts`. Avoid it here, because it can cap upload size.
- Do not add steps to the fast path to make another feature easier. If a touch target is missed, fix the flow, not the test.

## Changes from plan
- **No `sync_ops` table.** Every kind of sync call is safe to repeat because of the ids made on the phone: an extra and version id, a photo id with its hash, a version's single decision. The stored state gives the repeat its answer, so a second record of each call adds nothing.
- **Outbox.** Drafts and photos carry their own "not sent yet" mark (`rev` against `syncedRev`, photo state) instead of being copied into a queue. What is left to send is worked out from what is stored, so the two can't disagree. The separate outbox holds only what has no other home: deletions and signatures.
- **Draft photos.** A draft lists the photo ids it wants (`photo_ids_json`). `version_photos` is written once, at the moment a version is locked, and only when every photo has arrived.
- **Offline page.** Pages under `/app/` other than the main one show a small "This page needs signal" page that leads back to the capture screen.
- **F9, locked record.** The locked text also holds the business phone, whether the version cancels the extra, and what it replaces, because the client reads all three before signing. Two answers to one version (signed offline on one phone, already answered elsewhere) keep the first; the second is kept as an event in the history, never dropped.
- **F9, new version after an approval** clears "started at own risk". The history still shows that it was set.
- **F9, a cancelled extra** shows **STOP, cancelled** once the client agrees. "GO, approved" would tell a crew to do work that was called off.
- **F10, the contractor's page for one extra** (`/app/extras/[id]`) is built here, not at F12, because a link needs a place to be shared, watched and turned off. It takes the place of a separate "sent" screen. Its route `POST /api/extras/:id/opened` takes an answer off the "Needs you" list.
- **F10, copy links.** After an answer the link becomes the client's read-only copy for 90 days and keeps working when a later version is started. A link turned off when an edit began stays off if the edit is thrown away; the contractor makes a new one.
- **F10, the contractor's own login can't answer by link.** They can open the link to see what the client sees, but it doesn't count as seen and the answer buttons are left out.
- **F10, `Send link`** needs signal only for the link itself. The draft is saved on the phone either way.
- **F11, changing and cancelling happen on the phone,** so there is no `POST /revise` route. The phone opens a copy of the last version; until something in it changes, nothing is sent and the client's link keeps working. The first real change makes the server retire the open version, turn off its link and start the next one.
- **F11, asking again needs a change.** A new version that is the same as the last one isn't sent, unless the client declined it.
- **F11, starting at own risk** is recorded once per version round and keeps that draft from being deleted. It ends when the client signs.
- **F11, two phones editing one draft.** If both change it before syncing, the later one is told so and keeps its own text until its owner changes something again; nothing is overwritten silently.
- **F12, billing** sends the signed price that was on screen, so a price that has changed since is refused and not billed blind. Undo takes off only the last mark; the history keeps both. The new job total also shows on the capture screen, under the job's name.
- **F14, demo business** is marked in the database (`is_demo`). A strip on every screen says so, and its records print "DEMO, not a real record".
- **F14, sessions for pages** live in `src/server/page.ts`, apart from `auth.ts`, so that `pnpm seed` and `pnpm reset-password` run outside Next.
- **F14, landing page** opens with a signature box you can try. It uses the app's own signature pad and STOP and GO sign, and sends nothing.
- **Finish check 4, timing the fast path.** Counted and enforced by a test: 6 touches. Not timed by a person. A script on a desktop browser goes through it in about 0.75 seconds, which only shows that the app doesn't keep anyone waiting. How long it takes a real person on a real phone is still to be measured.
