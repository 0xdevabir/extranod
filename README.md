# ExtraNod

Photograph the extra, price it, and get the client's signature before anyone picks up a tool.

ExtraNod is for renovation and trade businesses of 1 to 10 people who work directly for homeowners. It is a web app for the phone: you photograph the extra, tap a saved price, and the client signs on your phone or through a private link. Every extra then shows a red STOP or a green GO, and the job total only counts what was signed.

![The price screen with demo data](src/app/shots/price.webp)

## Run it

You need Node 22 or newer and pnpm.

```sh
pnpm install
pnpm dev
```

Open <http://localhost:3105>. No settings are needed. The database is made on first use, in `data/`.

To look around with made-up data:

```sh
pnpm seed
```

Then sign in with `demo@example.com` and `demo-harbour-2027`. This makes one business with two jobs and an extra in every state. Every screen says it is a demo. The command does nothing the second time, and refuses to run with `NODE_ENV=production` or when `APP_URL` is not a localhost address, because the password is public.

## Try it on a phone

A phone can't open `localhost` on your computer, so tell ExtraNod the address the phone will use. Put this in `.env`, with your computer's own address on your network:

```sh
APP_URL=http://192.168.1.20:3105
```

Restart the app and open that address on the phone. Links you send will now start with it too.

Over plain `http`, phone browsers switch some things off:

| | `http://` address on your network | `https://` or localhost |
| --- | --- | --- |
| Photos, prices, signing, links | Yes | Yes |
| Losing signal while the page is open | Yes, sent when signal returns | Yes |
| Opening the app with no signal | No | Yes |
| The phone's own share sheet and one-tap copy | No, the address is shown to copy | Yes |
| Adding it to the home screen as an app | A bookmark only | Yes |

For all of it, put the app behind something that gives it an `https` address, and set `APP_URL` to that.

## Settings

All are optional. See `.env.example`.

| Name | What it does |
| --- | --- |
| `APP_URL` | The address clients open. Links start with it. With `https`, sign-in cookies are sent over `https` only. |
| `DATA_DIR` | Where the database, photos and generated secret are kept. Default `./data`. |
| `APP_SECRET` | Used to build private links. Made for you in `DATA_DIR/app-secret` if empty. |
| `TRUST_PROXY` | Set to `1` only behind a proxy you control that sets `X-Forwarded-For`. |

For real use, run `pnpm build` and `pnpm start`, on one machine with a disk that is kept. **Back up the whole `DATA_DIR` folder**: the database, the photos and `app-secret` belong together. Stop the app before you copy it, so the copy is complete.

There is no email service, so the person running the server resets a forgotten password:

```sh
pnpm reset-password someone@example.com
```

It prints a new password and signs that person out everywhere.

## What a record proves, and what it doesn't

When a client answers, that version is locked. The app won't change it, and the database refuses changes to it. Its fingerprint is a SHA-256 of the text, prices, photos, signature and times. "Check record" works it out again from what is stored.

- It shows tampering; it can't prevent it. Someone in full control of the server could rewrite a record and its fingerprint together. That is why both sides should keep a copy with the full fingerprint.
- "Phone's clock" is whatever the phone said. "Received" is the server's clock.
- A name and a signature show what someone wrote on a screen. ExtraNod does not check who they are.
- A private link works for anyone who has it, until it expires or you turn it off.
- Rules on signatures and contracts vary by place. ExtraNod gives no legal advice.

## Not in this version

Estimates, scheduling, invoices, payments, separate logins for the crew, sending messages for you, more than one tax rate on an extra, and languages other than English. Added days are calendar days. ExtraNod is free while early and takes no payments.

Extras waiting on a phone live in that browser. Clearing the browser's data before they are sent loses them, and the app warns you before you sign out.

## Work on it

```sh
pnpm typecheck
pnpm lint
pnpm test                                  # unit and API tests
pnpm exec playwright install chromium      # once
pnpm test:e2e                              # builds, then runs a phone-sized browser on port 3105
```

Stop `pnpm dev` before the browser tests, because both use port 3105. The browser tests keep their data in `.data-e2e/`.

Built with Next.js, SQLite (better-sqlite3 and Drizzle), sharp and Tailwind. Money is whole cents throughout. The rules live in `src/lib` (prices, job totals, the STOP and GO sign), and the server part in `src/server`. The product and the plan are in [docs/PRD.md](docs/PRD.md) and [docs/PLAN.md](docs/PLAN.md).
