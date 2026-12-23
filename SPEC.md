# Cycle check-in: one schema from form to FHIR

Demo spec, v0.1. Synthetic data only. Not a medical device and not affiliated with any company.

## 1. Why this exists

Women's health apps hold years of cycle data that never reaches a medical record or a research dataset in a usable shape. The data is collected with one set of rules in the app, re-validated with another on the server, and exported with a third. Every hand-off is a place where "the participant skipped this question" quietly becomes "no bleeding" or "0".

This demo shows one way to close that gap in code: **a single typed schema is the contract for the form, the API and the standards-shaped export.**

## 2. The claim the demo has to prove

1. One schema definition validates the check-in in the browser and again at the API. No duplicated rules.
2. Every stored check-in can be exported as FHIR R4 `Observation` resources, typed at compile time.
3. A skipped question stays a skipped question all the way to the export (`dataAbsentReason`), and a missing day stays missing in cycle maths.
4. Where the mapping has no standard code for a question, the export uses a local code that is defined and published, not a silent guess.

If a reviewer can see those four things in under two minutes, the demo has done its job.

## 3. Who it is for

| Audience | What they do | What they should notice |
| --- | --- | --- |
| Participant | Completes today's check-in on a phone | One screen, large targets, skipping is a first-class answer |
| Backend engineer | Reads the API and the schema | One contract, problem+json errors, idempotent upsert, real Postgres |
| Research / standards lead | Reads the FHIR output and the mapping table | Which fields have standard codes and which do not |

## 4. Scope

### In

- Daily check-in: bleeding, symptoms with severity, pain, energy, sleep quality, mood, sleep hours
- Shared validation (browser and API) from one Zod schema
- JSON Schema generated from the same definition, for non-TypeScript consumers
- Postgres storage with one check-in per participant per day
- FHIR R4 export as a `collection` Bundle of Observations
- A published FHIR `CodeSystem` for the local codes
- Cycle derivation that tracks how confident each period start is
- Mapping table: every field, its code, and whether that code is standard

### Out (on purpose)

- Accounts, authentication, consent capture, rate limiting
- Free-text fields (a privacy decision, see section 8)
- Any identifying data: no names, emails, dates of birth or location
- Claims of conformance to a FHIR profile or implementation guide
- Life-stage context (contraception, pregnancy, perimenopause status)

## 5. Data contract

`CheckInInput`, schema version `1.0.0`:

| Field | Type | Rule |
| --- | --- | --- |
| `schemaVersion` | `"1.0.0"` | Literal. Lets the server reject or migrate old clients |
| `participantId` | string | Pseudonymous, `p_` plus 4 to 32 lowercase letters or digits |
| `date` | `YYYY-MM-DD` | The participant's local day. Not more than one day ahead of UTC today, not more than 400 days back |
| `flow` | `none`, `spotting`, `light`, `medium`, `heavy`, or `null` | |
| `symptoms` | list of `{ code, severity }`, or `null` | `[]` means "no symptoms". No duplicate codes |
| `pain` | integer 0 to 10, or `null` | |
| `energy`, `sleepQuality`, `mood` | integer 1 to 5, or `null` | |
| `sleepHours` | number 0 to 24 in half-hour steps, or `null` | |

Three rules carry the design:

- **Every key is required.** A client cannot silently omit a question.
- **`null` means "the question was shown and the participant did not answer".** It never means none, zero or unknown-because-of-a-bug.
- **At least one question must be answered.** An all-`null` check-in is rejected.

Unknown keys are rejected, so a typo in a field name fails loudly.

## 6. FHIR mapping

Each answered or skipped question becomes one FHIR R4 `Observation` with `category = survey`, `status = final`, `effectiveDateTime = date` and a pseudonymous `subject.identifier`. The participant is also the `performer`, because every answer is self-reported.

| Field | Observation.code | Value | Standing |
| --- | --- | --- | --- |
| `flow` | SNOMED CT 364308001 (also the HL7 PHR draft code `menstrualFlow`) | Local code | Question coded, answers are local |
| `symptoms` (the question) | Local `symptom-review` | boolean, `hasMember` links | Local |
| each symptom | SNOMED CT finding | SNOMED CT severity (mild, moderate, severe) | Standard |
| `pain` | LOINC 72514-3 | Quantity `{score}` | Standard |
| `sleepHours` | LOINC 93832-4 | Quantity `h` | Standard |
| `energy`, `sleepQuality`, `mood` | Local | integer 1 to 5 | Local |

A skipped question exports as an Observation with no value and `dataAbsentReason = asked-declined`.

The code tables live in one file, `src/lib/fhir/terminology.ts`, with the source each code was checked against. The mapper, the mapping page and the published CodeSystem all read from it.

**Open question for a standards group:** "asked-declined" is the closest fit for a question left blank, but it blurs "chose not to answer" with "did not get to it". A production schema should record which.

## 7. API

| Method and path | Purpose | Success | Errors |
| --- | --- | --- | --- |
| `POST /api/check-ins` | Create or replace the check-in for that participant and day | `201` created, `200` replaced | `400`, `409`, `413`, `415`, `422` |
| `GET /api/check-ins?participantId=&from=&to=` | List check-ins | `200` | `400` |
| `GET /api/cycles?participantId=` | Derived period starts and cycles | `200` | `400` |
| `GET /api/export/fhir?participantId=&from=&to=` | FHIR R4 Bundle | `200`, `application/fhir+json` | `400` as `OperationOutcome` |
| `GET /api/export/code-system` | FHIR CodeSystem for the local codes | `200` | |
| `GET /api/schema` | JSON Schema for `CheckInInput` | `200` | |

Errors use `application/problem+json` (RFC 9457). Validation errors list each failing field with a JSON Pointer:

```json
{
  "type": "https://github.com/Adedamola18/cycle-checkin-fhir/problems/validation",
  "title": "Check-in failed validation",
  "status": 422,
  "errors": [{ "pointer": "/pain", "detail": "Pain is a whole number from 0 to 10." }]
}
```

`POST` is idempotent per participant and day: sending the same day twice replaces the first answer and reports `200`.

A client that queues edits also sends an `Edited-At` header with the UTC time of the edit. If a newer edit for that day is already stored, the answer is `409` and nothing changes. A time in the future counts as now, so a device clock that runs ahead cannot block later edits. Without the header, the edit counts as made on arrival.

## 8. Privacy decisions

- The only identifier is a pseudonymous participant ID. The FHIR export uses a logical `subject.identifier`, never a `Patient` resource.
- No free text anywhere. Every answer is an enum or a bounded number, so the dataset cannot accumulate accidental identifying detail and a public demo cannot be filled with abuse.
- No analytics, no cookies, no third-party requests. Fonts are self-hosted.
- All seeded history is generated, and labelled as such in the interface.

## 9. Storage

Postgres, one table, `unique (participant_id, date)`. Answers are stored as `jsonb` and re-validated against the schema on every read, so a row written by an older schema version is caught instead of served.

- Local and tests: PGlite (Postgres compiled to WASM). No install, no Docker.
- Production: any Postgres via `DATABASE_URL`.

Both paths run the same SQL.

## 10. Cycle derivation

- A bleeding day is `light`, `medium` or `heavy`. Spotting does not start a period.
- A period starts on a bleeding day when neither of the two days before it was a bleeding day.
- If either of those two days has no answer, the start is marked `uncertain`: the period may have begun earlier.
- A cycle runs from one start to the day before the next. Its length is `uncertain` if either start is.
- Each cycle reports how many of its days have a flow answer, so completeness is visible.

Nothing is interpolated. A day with no answer is never treated as "no bleeding".

## 11. Quality bar

- Unit tests for the schema, the mapper, cycle derivation, the store and the API handlers
- TypeScript strict, FHIR output typed with `@types/fhir`
- Form usable by keyboard and screen reader: real radio groups, visible focus, errors tied to fields
- Works at 360 px wide

## 12. Milestones

| Version | Contents | State |
| --- | --- | --- |
| 0.1 | Everything in section 4 "In" | Built |
| 0.2 | Validate the Bundle with the HL7 validator and look up every code on a terminology server (done 23 Dec 2026, see README). Deploy with hosted Postgres | In progress |
| 0.3 | `QuestionnaireResponse` export alongside Observations, offline queue for low-connectivity check-ins (the queue is built, in `mobile/`) | In progress |
| 0.4 | Consent record and data-governance fields on each check-in | Later |
