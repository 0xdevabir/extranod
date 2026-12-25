# ExtraNod: product requirements

**One line:** photograph the extra, price it, get the client's signature before anyone picks up a tool.

**Users**
- **Contractor**: owner of a 1-10 person renovation, electrical, plumbing, tiling, painting or landscaping business working directly for homeowners. On site, one hand free, dusty screen, sunlight, patchy signal.
- **Client**: the homeowner. No account, may never have heard of ExtraNod, opens a link or is handed the contractor's phone.

**The product risk this plan is built around:** a tradesperson will not use it mid-job. If a choice trades completeness for speed on the capture screen, pick speed.

## Core workflow
Photograph the extra → price it from a saved item → client sees photo, price and added days → client signs → job total updates → contractor marks it billed later.

## Speed targets (acceptance criteria)
A *touch* is any tap on a control, including the phone camera's own shutter and "use photo" buttons and the phone's share sheet. Typing and the drawn signature stroke are counted separately and always reported.

| Path | Start → end | Touches | Time |
|---|---|---|---|
| **Fast path**: saved price, sign on this phone | app open on the current job → signature accepted | **6 or fewer** (4 in ExtraNod + 2 in the camera) plus the signature | **45 s or less** |
| **Custom price**, sign on this phone | same | **9 or fewer** plus typing and the signature | **75 s or less** |
| **Send by link**, saved price | app open → phone share sheet is open | **5 or fewer** (3 in ExtraNod + 2 in the camera) | **30 s or less** |

Fast path, touch by touch: `Photograph extra` → shutter → use photo → saved item → `Get signature` → *client signs* → `Approve EUR 115.09`.

- Touch counts are asserted by an automated test (camera touches are added as a constant 2, since a test cannot press the phone's shutter).
- Time is a design target. The developer times it by hand with a stopwatch in a phone-sized browser and reports the measured number; it is not proven until real tradespeople try it. Do not publish it as a user result.
- Nothing may add a step to the fast path: no required reason, no confirm dialog, no login prompt when a session exists, no required customer details.

## User stories and acceptance criteria

### US1 Set up once
As a contractor I set my business up in under two minutes.
- Register with business name, email, password (10+ characters). Then one screen: currency, tax name, tax rate, how prices are entered (no tax / tax added on top / prices already include tax), default materials markup, optional phone number shown to clients.
- Sessions last 90 days and renew with use, so site use almost never meets a login page.
- Wrong password and unknown email give the same message. Repeated failures are slowed down (see PLAN).
- Changing currency affects new jobs only. Changing tax affects new extras only.

### US2 Jobs
- A job needs only a name and the original agreed price. Client name, address and planned finish date are optional.
- The price field is labelled "Price the client agreed to pay, including any tax".
- The app opens on the most recently used active job; switching job is one tap plus one choice.
- Jobs can be archived, not deleted, once they contain a signed extra.

### US3 Capture
- `Photograph extra` is the largest control on the home screen, within thumb reach, and opens the rear camera directly.
- 1 to 6 photos per extra; choosing from the library is also possible. An extra can be saved without a photo, but the contractor is told "Photos settle arguments. Add one if you can."
- Reason defaults to "Client asked for it"; others: "Hidden problem found", "Design change".
- Everything typed or photographed is stored on the phone within 1 second and survives closing the tab, a reload, or a flat battery.
- With no jobs loaded and no signal, the extra is still captured as "Choose job later".

### US4 Price
- Saved items show as large buttons, most used first. One tap fills description, unit, price and quantity 1.
- Custom: description plus one price. "Save as quick price" keeps it for next time.
- Optional: more lines, quantity to 3 decimals, markup per line, taxable yes/no, credits (negative price), added calendar days.
- Total including tax is always visible. The client never sees markup or unit cost; the contractor's screen marks both "Only you see this".

### US5 Bad signal
- Turn on airplane mode mid-capture: the draft, all photos, price and an on-the-spot signature are kept and shown as "On this phone, waiting for signal".
- When signal returns and the app is open (or next opened), items upload by themselves in order. No button press.
- Lost replies, double taps, reloads and two open tabs never create a second extra, photo or signature.
- If the login has expired, the queue pauses with "Sign in to finish saving N items" and nothing is lost.
- Logging out with unsaved items warns and names the count.
- The app opens without signal after it has been opened once with signal (production build).

### US6 Sign on this phone
- `Get signature` switches to a client view: business name, photos, description, reason, price with tax, added days, new job total. No contractor data or navigation.
- The client's name is filled from the job and can be changed. They draw a signature, or choose "Type my name instead".
- The approve button repeats the amount: `Approve EUR 115.09`. Decline is equally easy to find; its reason is optional on this phone.
- An empty or tiny scribble is rejected with a clear message.
- Works offline. Until the server confirms, the contractor sees "Signed on this phone, not saved yet. Keep this phone and don't clear the browser."

### US7 Sign by private link
- `Send link` opens the phone's own share sheet with a short message and the link. Where sharing is unsupported: `Copy link`. No SMS or email service is involved.
- Links are unguessable, last 14 days by default (3, 14 or 30), and can be turned off at once. Used or old links never show another extra.
- The client can **approve** (name + signature), **decline** (reason required, 3-500 characters) or **ask a question**. The contractor answers once per question and the answer appears on the same link.
- Message apps that preview links must not count as "seen" and must not show the price, photo or client name in the preview.
- After deciding, the client sees their copy of the record, can print or save it, and can open it from the same link for 90 days.
- The contractor sees: sent, seen at, answered. No push or email alerts exist, so the home screen shows a "Needs you" count that refreshes on opening and every 30 seconds while open.

### US8 Clear signed record
- Once a link is made or a signature is given, that version is locked. Editing creates version 2, turns off version 1's links, and needs a new signature.
- A signed record holds: extra and version number, exact text shown, photos, price, tax, days, name, signature, method (by private link / on the contractor's phone), time on the device, time received by the server, and a fingerprint (hash).
- `Check record` recomputes the fingerprint, including photo files, and reports match or mismatch.
- If version 2 is waiting or declined, signed version 1 still counts in the job total.
- **Wording rule:** never call a signature "legally binding", "legally valid", "court-proof" or similar anywhere. Use: "ExtraNod keeps a clear signed record. Rules on signatures and contracts vary by place, so check what applies to you."

### US9 Work gate
- Every extra shows a full-width plate: red **STOP, not approved** or green **GO, approved**, always with a word and an icon, never colour alone.
- With a signed version 1 and an unsigned version 2: green **GO for version 1 only**, with a note that the change is not approved.
- `Start without approval` asks who decided and records name and time. The plate then reads **STARTED AT OWN RISK, not approved**, still red. It never becomes green without a signature.

### US10 Job ledger
- Shows original price, approved extras, **new job total**, waiting for an answer, at own risk, billed, not yet billed, days added, new finish date.
- The numbers must match every worked example in PLAN section 5.
- `Mark as billed` per extra. If a billed extra is later changed and re-signed, only the difference shows as not yet billed.

### US11 Print or save
- One signed record per page, plus an end-of-job summary listing every extra (approved, declined, waiting, at own risk) and totals.
- Prints cleanly on A4 and US Letter from the phone's or browser's own print/save-as-PDF. Names in any alphabet print correctly.

### US12 First look
- Landing page explains the product with real screens from the app using demo data labelled "Demo".
- States honestly: free while early, no payments taken; planned price $19 a month for unlimited jobs. No testimonials, customer counts, logos or savings claims.

## Quality bar
- Usable at 320 px width; touch targets 56 px or more on contractor screens and 48 px elsewhere; body text 17 px or more; contrast 7:1 for text on contractor screens (sunlight).
- Empty, loading, error and offline states on every screen.
- Keyboard and screen-reader usable; the typed-name option means nobody has to draw.
- No request to a third party at runtime: no analytics, no hosted fonts, no trackers.

## Out of scope
Estimating, scheduling, accounting links, invoicing, payments and plan billing, crew logins, push/SMS/email sending, password reset by email, contract templates by region, legal advice, several tax rates on one extra, currency conversion, client accounts, languages other than English.

Because there is no email service, a forgotten password can only be reset by the person running the server: `pnpm reset-password <email>`.

## Assumptions
1. Homeowner trades lose money on extras at a rate like surveyed commercial subcontractors. Unproven.
2. One login per business is enough to start. The crew sees the plate on the owner's phone.
3. Many clients will accept signing on the contractor's phone. The record always names that method, because it is weaker evidence than the client's own device.
4. Added days are calendar days.
5. One tax rate per extra covers most homeowner work.
6. We do not store the client's IP address or location. It is personal data and proves little.
