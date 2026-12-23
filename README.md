# Cycle check-in: one schema from phone to FHIR

A daily cycle check-in where a phone app, a web form, an API and a FHIR export all follow **one typed schema**. A question the participant skipped stays skipped all the way to the export.

Concept demo. Generated data only. Not a medical device. Not affiliated with any company.

[Overview with clips of the app](https://cycle-checkin-concept.vercel.app) | [Working demo](https://cycle-checkin-demo.vercel.app) | [How answers are coded](https://cycle-checkin-demo.vercel.app/mapping)

| Phone app (`mobile/`) | Web demo and API (this folder) |
| --- | --- |
| ![Three phone screens: today's check-in, a four-week history with missing days drawn as dashed rings, and what leaves the phone](docs/mobile.png) | ![The web check-in form beside the FHIR export it produces](docs/web.png) |
| Saves on the phone first and sends when there is a connection | Shows the FHIR export next to the form while you type |

Both apps validate with the same file, `src/lib/schema/check-in.ts`. The phone app holds a copy of it, and a test fails if the two differ.

## What it shows

1. **One contract.** `src/lib/schema/check-in.ts` validates the check-in in the browser, again at the API, and again when rows are read back from the database. The JSON Schema at `/api/schema` is generated from it.
2. **Missing is not none.** Every question is required in the payload. `null` means "shown, not answered". It is exported to FHIR as an Observation with `dataAbsentReason`, and cycle maths treats that day as unknown.
3. **Typed FHIR output.** Each check-in becomes FHIR R4 Observations, typed at compile time with `@types/fhir`.
4. **Honest about gaps.** Where the mapping has no standard code, the export uses a local code that is defined in a published FHIR `CodeSystem`. The `/mapping` page lists every field and where it stands.

The full spec is in [SPEC.md](./SPEC.md).

## Run it

Needs Node 22 or newer. No database to install: it runs on [PGlite](https://pglite.dev), Postgres compiled to WASM.

```bash
npm install
npm run dev
```

Open http://localhost:3000. A demo participant with six weeks of generated history is created on first start.

```bash
npm run check   # lint, typecheck, tests
npm run build
```

## Try the API

```bash
# Save today's check-in. 201 the first time, 200 when it replaces the same day.
curl -i -X POST localhost:3000/api/check-ins \
  -H 'content-type: application/json' \
  -d '{
    "schemaVersion": "1.0.0",
    "participantId": "p_demo01",
    "date": "'"$(date +%F)"'",
    "flow": "light",
    "symptoms": [{ "code": "cramps", "severity": "mild" }],
    "pain": 2,
    "energy": null,
    "sleepQuality": 4,
    "mood": null,
    "sleepHours": 7.5
  }'

# The same data as a FHIR R4 Bundle. energy and mood come back with dataAbsentReason.
curl -s 'localhost:3000/api/export/fhir?participantId=p_demo01' | head -60

# Period starts and cycles, with a confidence on each.
curl -s 'localhost:3000/api/cycles?participantId=p_demo01'

# The contract, for consumers that are not TypeScript.
curl -s localhost:3000/api/schema
```

Send something invalid and the answer is `422` in `application/problem+json`, with a JSON Pointer for each field that failed.

| Method and path | Purpose |
| --- | --- |
| `POST /api/check-ins` | Create or replace the check-in for a participant and day |
| `GET /api/check-ins?participantId=&from=&to=` | List check-ins, oldest first |
| `GET /api/cycles?participantId=` | Derived period starts and cycles |
| `GET /api/export/fhir?participantId=&from=&to=` | FHIR R4 Bundle of Observations |
| `GET /api/export/code-system` | FHIR CodeSystem for the local codes |
| `GET /api/schema` | JSON Schema for the check-in |

## Where things are

```
src/lib/schema/check-in.ts     The contract: Zod schema, types, parseCheckIn()
src/lib/fhir/terminology.ts    Every code the export uses, with where it was checked
src/lib/fhir/to-fhir.ts        Check-in to FHIR Observations and Bundle (pure functions)
src/lib/cycles.ts              Period starts and cycles, with confidence
src/lib/store/postgres.ts      SQL: one table, upsert per participant and day
src/lib/store/seed.ts          Generated history for the demo participant
src/app/api/                   Route handlers
src/components/                The check-in form, history strip and output panel
src/app/mapping/               The mapping page, rendered from terminology.ts
```

The mapper and the cycle logic are pure functions with no I/O. The browser imports the same files to render the live FHIR preview and the history strip, so the preview cannot drift from the server.

## Mobile app

`mobile/` is an Expo app (SDK 58) that saves a check-in on the phone first and sends it to the same API when it can.

```bash
npm run dev                 # the API, in this folder
cd mobile && npm install
npm run ios                 # opens the iOS simulator
npm run check               # typecheck and tests
```

- `mobile/core/` is a deliberate copy of `src/lib/schema`, `dates.ts`, `cycles.ts` and `demo.ts`. Change `src/lib` first, then copy. A test fails if the two differ.
- `mobile/src/sync/outbox.ts` is the offline queue. It keeps one entry per day and sends one request at a time, so an old edit cannot replace a newer one.
- Each request carries `Edited-At`, the time of the edit. If a request arrives late, after a newer edit was stored, the API answers `409` and keeps the newer one.
- On a real phone, set `EXPO_PUBLIC_API_URL` to an address the phone can reach.

## Storage

One table, `unique (participant_id, date)`, answers in `jsonb`.

| Setting | Result |
| --- | --- |
| nothing set | PGlite in memory. Data lasts until the process stops |
| `PGLITE_DATA_DIR=.data/pglite` | PGlite persisted to that folder |
| `DATABASE_URL=postgres://...` | That Postgres, through `pg` |

The store tests run against PGlite by default. To run the same tests against a real Postgres:

```bash
TEST_DATABASE_URL=postgres://user@localhost:5432/dbname npx vitest run src/lib/store
```

## Deploying

On a serverless host such as Vercel:

1. Create a Postgres database (Neon, Supabase or similar) and set `DATABASE_URL`. The tables are created on the first request.
2. Set `CRON_SECRET` to a long random value. `vercel.json` calls `/api/reset` once a day, which puts the demo participant back to generated history that ends yesterday.
3. Deploy.

A hosted Postgres is required there. Without one, each serverless instance gets its own empty in-memory database and a saved check-in will seem to disappear.

## What this does not do

- No accounts, authentication, consent capture or rate limiting. The participant ID is not a credential.
- No claim of conformance to a FHIR profile or implementation guide. The export was checked with the HL7 validator 7.0.10 against base FHIR R4 on 23 Dec 2026, using generated data. One kind of error remains:
  - The extra `menstrualFlow` code comes from the draft HL7 Personal Health Record guide. It is in the current draft build, but not in the published package that the validator loads.
- The validator also gives best-practice warnings: no narrative text, and an annotation in the pain unit.
- The SNOMED CT and LOINC codes in `terminology.ts` were looked up on tx.fhir.org on 23 Dec 2026. All exist and are active. That does not show that each code is the best clinical match, so ask a terminology specialist before relying on this mapping.
- The cycle rule is deliberately simple. It will call two bleeding days separated by two clear days a new period.

## Next

See the milestones at the end of [SPEC.md](./SPEC.md): deploy with hosted Postgres, then add a `QuestionnaireResponse` export.
