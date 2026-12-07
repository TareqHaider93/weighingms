# WeighingMS — Business Use Cases

> Who uses WeighingMS, to do what, and which of those jobs the software actually does today.
>
> **Sources:** `memory-bank/intents/001-weighingms-weighing-station/requirements.md` (47 FRs),
> `system-context.md`, `units.md` (12 units), and the implemented code under `src/api/src/`,
> `src/shared/src/` and `src/api/dummy-services/`. Every endpoint and error code below was read
> from the source, not from the plan.
>
> **Status vocabulary:**
> ✅ **Built and live** — in the code, wired into `app.ts`, reachable at runtime
> 🟡 **Built but not exposed** — the service exists, but no route reaches it yet
> ⛔ **Not started** — planned in the AI-DLC, not yet in the code

---

## 1. Is it running?

**Partly.** One of the three processes is up.

| Component | Process | Port | Status |
|-----------|---------|------|--------|
| **Dummy services** (Dummy OrgaTEX) | `tsx watch dummy-services/main.ts` | **4100** | ✅ **Running** — `GET /health` → `{"status":"ok","service":"dummy-services"}` |
| **WeighingMS API** (Express) | `tsx watch src/main.ts` | 3000 | ⛔ **Not running** — connection refused |
| **MongoDB** (replica set `rs0`) | Docker `weighingms-mongo` | 27017 | ⛔ **Not running** — Docker Desktop daemon is not up |
| **Web UI** (React + Vite) | Vite dev server | 5173 | ⛔ **Not running** — and `src/web/src/` still holds only `App.tsx` + `main.tsx` |

**What is genuinely live right now** is the Dummy OrgaTEX, and it is serving the real seed data:

```jsonc
// GET http://localhost:4100/api/batches  →  200
{ "batches": [
  { "batchId": "B-24187", "orderNumber": "SO-9931", "machine": "JET-04",
    "shade": "Teal 4C", "componentCount": 5, "status": "RELEASED" },
  { "batchId": "B-24188", "machine": "JET-07", "shade": "Teal 4C",
    "componentCount": 5, "status": "QUEUED" },
  { "batchId": "B-24190", "machine": "JET-02", "shade": "Navy 12",
    "componentCount": 7, "status": "RELEASED" },
  { "batchId": "B-24191", "machine": "WINCH-01", "shade": "Rose 08",
    "componentCount": 4, "status": "QUEUED" }
] }
```

That is enough to exercise the read path, because the Dummy OrgaTEX is exactly what the
OrgaTEX adapter talks to. But the **operator-facing workflow is not runnable end to end** — there
is no weighing session, no scale, no scanner and no printer (see §5).

---

## 2. The business in one picture

```mermaid
flowchart LR
    subgraph PLANT["The dyeing department"]
        PROD["<b>Production system (OrgaTEX)</b><br/>owns batches, recipes,<br/>tolerances, dyestuff master"]
        OPS["<b>Operator</b><br/>weighs by hand at the station"]
        SUPV["<b>Supervisor</b><br/>authorises exceptions,<br/>reviews progress"]
        QA["Lab / QA · Store<br/>consume the records"]
    end

    subgraph STATION["The weighing station — WeighingMS"]
        WMS["<b>WeighingMS</b><br/>guides · enforces · records"]
    end

    PROD -->|"released batches + recipes"| WMS
    WMS -->|"live weight, tare"| SCALE["Scale"]
    SCALE -->|"readings"| WMS
    WMS -->|"consumption + status"| PROD
    WMS -->|"ticket"| PRN["Printer"]
    WMS -->|"scan events"| SCAN["Scanner"]
    SCAN -->|"badge, barcode, container tag"| WMS

    OPS -->|"weighs, confirms, overrides"| WMS
    SUPV -->|"authorises, reviews"| WMS
    WMS -->|"immutable records"| QA

    style WMS fill:#e8f0fe,stroke:#4285f4
    style PROD fill:#f3f3f3,stroke:#9e9e9e
```

**The business problem, in one line:** weighing is manual and unrecorded, so when a shade fails
nobody can say whether the recipe or the weighing was at fault. WeighingMS makes every weighing
attributable.

---

## 3. The actors and what each one needs

```mermaid
flowchart TB
    subgraph ROLES["Business roles"]
        OP["<b>Operator</b><br/>weighs chemicals by hand<br/>on a 15-inch touch terminal,<br/>wearing gloves"]
        SUP["<b>Supervisor</b><br/>dyehouse supervisor"]
        IND["<b>Indirect consumers</b><br/>Lab/QA · Store/inventory · FCI IT"]
        PRES["<b>Demo presenter / tester</b><br/><i>training build only</i>"]
    end

    OP -->|"must be able to"| ON1["Know what to weigh next,<br/>without reading paperwork"]
    OP -->|"must be able to"| ON2["Never record a bad weight<br/>as a good one"]
    OP -->|"must be able to"| ON3["Weigh without deciding<br/>which scale to use"]
    SUP -->|"must be able to"| SN1["Authorise an exception<br/>on the record, with a reason"]
    SUP -->|"must be able to"| SN2["See where every batch stands,<br/>from anywhere"]
    SUP -->|"must be able to"| SN3["Find tolerance failures<br/>and overrides in a period"]
    IND -->|"must be able to"| IN1["Trace any weighing back<br/>to job, chemical, operator"]
    PRES -->|"must be able to"| PN1["Drive the scale, inject faults,<br/>demonstrate every scenario"]

    style OP fill:#e8f0fe,stroke:#4285f4
    style SUP fill:#fef7e0,stroke:#f9ab00
    style PRES fill:#f3f3f3,stroke:#9e9e9e
```

---

## 4. Use cases by business role

### UC-1 — Operator identifies themselves at the station

| | |
|---|---|
| **Actor** | Operator (or Supervisor) |
| **Trigger** | The operator starts a shift at the terminal |
| **Business value** | Every weighing record is attributable to a named person. Without this, no weighing is possible at all (FR-41). |
| **Status** | ✅ **Built and live** |

```mermaid
sequenceDiagram
    actor OP as Operator
    participant UI as Station terminal
    participant API as WeighingMS API
    participant AUTH as Auth service
    participant DB as MongoDB

    OP->>UI: Scan badge, enter PIN
    UI->>API: POST /auth/sign-in {badgeId, pin}
    API->>AUTH: Look up badge, hash PIN, timingSafeEqual
    AUTH-->>API: Operator + role
    API->>DB: Store session — token HASH only, never the token
    API-->>UI: { token, expiresAt, operator: { name, role } }
    UI-->>OP: Signed in as "Rina, OPERATOR"
```

**The business rules that protect the business:**

- Two roles only: `OPERATOR` and `SUPERVISOR`.
- **The session token is stored as a hash.** A stolen database does not yield usable sessions.
- PINs are scrypt-hashed with a per-PIN salt. **An unknown badge still performs a hash**, so the
  response time does not reveal whether a badge exists.
- Sessions expire (default 480 min), and a session dies if the operator is deactivated.
- `POST /auth/sign-out` revokes. `GET /auth/me` returns the current identity.

| Endpoint | Behaviour |
|----------|-----------|
| `POST /auth/sign-in` | → `{token, expiresAt, operator}` · 401 `INVALID_CREDENTIALS` · 400 `VALIDATION_ERROR` |
| `POST /auth/sign-out` | 204, revokes the session |
| `GET /auth/me` | → `{operatorId, name, role}` |

---

### UC-2 — The supervisor authorises an exception, on the record

| | |
|---|---|
| **Actor** | Supervisor, at the moment of the exception |
| **Trigger** | A weight fell outside tolerance and normal confirmation is blocked |
| **Business value** | Out-of-tolerance weights can still be recorded — but only with a named human accountable, a written reason and a timestamp. This is the difference between a controlled exception and an error. |
| **Status** | 🟡 **Built but not exposed** — the authoriser exists and is tested, but **no route calls it**; it is wired in when the weighing session lands (unit 009) |

```mermaid
sequenceDiagram
    actor OP as Operator
    participant UI as Station terminal
    participant API as WeighingMS API
    participant AUTHZ as Supervisor authoriser
    participant DB as MongoDB

    OP->>UI: Confirm an out-of-tolerance weight
    UI--xOP: Blocked — normal confirmation refused

    OP->>UI: "Supervisor override"
    UI->>API: Override request
    API->>AUTHZ: Authorise — badge + PIN, one shot
    AUTHZ-->>API: 200 authorised / 403 refused

    alt Operator PIN, wrong PIN, or inactive
        API-->>UI: 403 SUPERVISOR_AUTHORIZATION_REFUSED
        Note over API,DB: Nothing is recorded. Never recorded as ACCEPTABLE.
    else Valid supervisor + reason
        API->>DB: Record = OVERRIDDEN (supervisor, reason, time)
        API->>DB: Audit event OVERRIDE
        API-->>UI: 200 OVERRIDDEN
    end
```

**The business rules:**

- **A one-shot PIN check, not a session.** Nothing is retained, so a supervisor cannot pre-authorise
  a batch of overrides and walk away. Every privileged action is a fresh act of authorisation.
- Refusal is **always 403 `SUPERVISOR_AUTHORIZATION_REFUSED`** — deliberately *not* 401, so the
  screen does not mistake it for an expired session and send the operator back to sign-in.
- The reason for refusal (`unknown badge` / `wrong PIN` / `inactive` / `not a supervisor`) goes to
  **the log only** — never to the caller, and never a PIN.
- The override must carry a **mandatory reason**, and it surfaces on the completion summary and the
  ticket. A ticket for a batch containing an override may never read "ALL WITHIN TOLERANCE".

---

### UC-3 — Every privileged or exceptional act leaves an audit trail

| | |
|---|---|
| **Actor** | Supervisor (reads); the system (writes) |
| **Trigger** | An override, an abandonment, a reprint, a calibration block |
| **Business value** | A dyehouse can answer "who authorised this, and why?" months later. This is the artefact that makes the whole traceability goal real. |
| **Status** | ✅ **Built and live** — the reader is exposed; the writers arrive with unit 009 |

**Event types:** `OVERRIDE` · `ABANDON` · `REPRINT` · `CALIBRATION_BLOCK`

```mermaid
flowchart LR
    ACT["Privileged act"] -->|"1. append only"| EV[("AuditEvent<br/>immutable")]
    EV -->|"2. supervisor only"| Q["Query:<br/>type · from · to · limit"]
    EV -.->|"3. update/delete refused"| X["409 RECORD_IMMUTABLE"]

    APP["Prisma client extension<br/>PROTECTED_MODELS"] --> EV
    APP --> X
    style X fill:#fce8e6,stroke:#ea4335
```

**The business rules:**

- `GET /audit/` — **supervisor only**. Filters: `type`, `from`, `to`, `limit` (default 100, max 500,
  newest first). Errors: 400 `AUDIT_QUERY_INVALID`.
- **Immutability in three layers:** the repository interface exposes only `append` and `query`;
  `AuditEvent` is in the Prisma `PROTECTED_MODELS` set, so `update`/`upsert`/`delete` are refused
  with **409 `RECORD_IMMUTABLE`**; and no route mutates an event.
- **No PIN or token may ever reach the log** — a detail key matching
  `/(pin|pinhash|token|password|authorization)$/` is refused (400 `AUDIT_EVENT_INVALID`).
- A failed audit write returns **503 `AUDIT_WRITE_FAILED`** — so an action can never complete
  without its audit event.

---

### UC-4 — The station's rules are data the supervisor can change

| | |
|---|---|
| **Actor** | Supervisor (changes); Operator (reads) |
| **Trigger** | A new scale is installed, a tolerance default changes, the 3 kg threshold moves |
| **Business value** | The station adapts to the plant without a code change and without a redeploy. Configurable rules are also *testable in isolation*. |
| **Status** | ✅ **Built and live** |

| Endpoint | Who | Behaviour |
|----------|-----|-----------|
| `GET /config/` | any signed-in | → the whole station configuration |
| `PUT /config/` | **SUPERVISOR only** | 403 `FORBIDDEN` otherwise |

**What is configurable as data:**

- `thresholdMg` — the scale-selection threshold (seed 3 000 000 mg = 3 kg)
- `approachingPercentageBasisPoints` — the "Approaching" hint threshold (seed 1000 bp = 10%)
- per scale: `name`, `capacityMg`, `resolutionMg`, `displayDecimals`, `calibrationDueDate`
- per scale default tolerance: `percentageBasisPoints` + `minimumMg` (seed 50 bp)

**The business rules:**

- **A bad update changes nothing.** The whole new configuration is built and validated *first*;
  only a valid one is saved. The old configuration stays intact if the new one is wrong.
- The threshold may not exceed the small scale's capacity — you cannot route a 40 kg target to a
  3 kg scale.
- Every scale needs a default tolerance; duplicate scale ids, unknown scale ids and unknown fields
  are all refused.
- Percentages are stored as **whole basis points** as integers (10000 = 100%). No floating point.
- A missing or invalid stored configuration → **503 `CONFIGURATION_UNAVAILABLE`**.

---

### UC-5 — The station knows its vessels and their tare

| | |
|---|---|
| **Actor** | Operator (scans or looks up a container) |
| **Trigger** | A component needs a container; the operator confirms or scans one |
| **Business value** | Readings must be **net** material. The tare is what turns a gross scale reading into the amount of chemical actually in the vessel — and it must be recorded, or the weighing is unattributable later. |
| **Status** | ✅ **Built and live** |

`GET /containers/:idOrTag` — lookup by id, then by tag (what a scanner would deliver).

| Field | Meaning |
|-------|---------|
| `containerId` | the vessel's identity |
| `type` | `BUCKET` · `DRUM` · `BAG` |
| `tag` | the scanned code |
| `tareMg` | empty weight, in milligrams |
| `isInService` | still usable at the station |

**The business rules:**

- **A container out of service is refused: 409 `CONTAINER_OUT_OF_SERVICE`.** A retired or damaged
  vessel cannot be used for a weighed chemical.
- Unknown → 404 `CONTAINER_NOT_FOUND`. A code matching two different containers → 500
  `CONTAINER_AMBIGUOUS`.
- A stored tare that is not a valid quantity → 500 `CONTAINER_TARE_INVALID` — the station refuses
  to guess.

---

### UC-6 — The operator sees the work list, and only startable work is startable

| | |
|---|---|
| **Actor** | Operator |
| **Trigger** | The operator starts, or resumes, a shift |
| **Business value** | The queue answers "what should I weigh?" without the operator reading a paper list. But the deeper rule is that **a batch the plant has not released must not be weighable** — starting early could mean weighing chemicals for a batch that gets cancelled. |
| **Status** | ✅ **Built and live** (the read side) · 🟡 `assertStartable` exists but **no route calls it yet** |

`GET /batches` — signed-in operator, read-only. Re-reads OrgaTEX on every request and **caches
nothing**, so the list can never go stale.

```mermaid
flowchart TB
    B["Batch from OrgaTEX"] --> S{"Status?"}
    S -->|"RELEASED"| OK["<b>Selectable</b><br/>start weighing"]
    S -->|"WEIGHING"| OK2["<b>Selectable</b><br/>resume an interrupted batch"]
    S -->|"QUEUED"| N1["Disabled —<br/><b>Not released</b>"]
    S -->|"WEIGHED"| N2["Disabled for weighing —<br/><b>Already weighed</b><br/>(opens read-only review)"]
    S -->|"CANCELLED"| N3["Disabled —<br/><b>Cancelled</b>"]
    S -->|"anything else"| N4["Disabled —<br/><b>Not available for weighing</b>"]

    style OK fill:#e6f4ea,stroke:#34a853
    style OK2 fill:#e6f4ea,stroke:#34a853
    style N4 fill:#fef7e0,stroke:#f9ab00
```

**The business rules:**

- Only `RELEASED` and `WEIGHING` (resume) may be selected. Everything else is shown disabled
  **with the reason on the row** — the operator is told *why*, not just blocked.
- **An unknown status is not selectable either** ("Not available for weighing"). If OrgaTEX later
  introduces a state the station has never heard of, that batch can never accidentally become
  startable.
- `assertStartable` raises **409 `BATCH_NOT_ELIGIBLE`** with `{batchId, reason}`, and 404
  `BATCH_NOT_FOUND` for an unknown id. (Not yet on a route — it lands with the session unit.)
- **An unreachable OrgaTEX is an error, never an empty list.** The station must not show "no work"
  when the truth is "the system is down".

---

### UC-7 — The station reads the plant's batches and recipes

| | |
|---|---|
| **Actor** | The station, on the operator's behalf |
| **Trigger** | The operator opens the queue, or selects a batch |
| **Business value** | The recipe stays owned by the production system and is **read-only** to the station. The station never authors a recipe — it is not the source of truth for what to weigh. |
| **Status** | ✅ **Built and live** — the read side |

```mermaid
flowchart LR
    API["WeighingMS API"] --> PORT["<b>OrgaTEX port</b><br/>getAllBatches()<br/>getReleasedBatches()<br/>getRecipe(batchId)"]
    PORT --> CLIENT["orgatex-client<br/>HTTP + translation"]
    CLIENT --> DUM["Dummy OrgaTEX<br/>(training)<br/>or the real system"]
    PORT -.->|"one day"| REAL["Real OrgaTEX"]

    style REAL fill:#e6f4ea,stroke:#34a853
```

**The business rules:**

- The port speaks **business terms only** — no wire format, no units. Swapping the dummy for the
  real OrgaTEX changes one implementation, and no business logic at all.
- Every field is validated from `unknown`. **A malformed entry is refused, never silently dropped** —
  a half-read batch is worse than an error.
- Units must be `g` or `kg`, converted to whole milligrams by **integer arithmetic with no
  rounding**.
- Unreachable or timed out → **503 `ORGTEX_UNAVAILABLE`**. Unusable answer → **502
  `ORGTEX_RESPONSE_INVALID`**. Default timeout 5 s.
- **No write method exists on the port yet.** The consumption write-back is not implemented in the
  API (bolt 012 is planned and runnable).

**The live recipe** (from the running Dummy OrgaTEX) — this is the real work list for B-24187:

| # | Chemical | Kind | Target | Tolerance | Lot | Scale it selects |
|---|----------|------|--------|-----------|-----|------------------|
| 1 | Remazol Brill. Blue RSPL | DYE | 1240.0 g | ± 6.0 g | 2026-0341 | Precision |
| 2 | Remazol Red RB | DYE | 386.0 g | ± 2.0 g | 2026-0298 | Precision |
| 3 | Remazol Yellow RGB | DYE | 94.0 g | ± 0.5 g | 2026-0387 | Precision |
| 4 | Sodium Sulphate | AUXILIARY | 24.000 kg | ± 0.120 kg | 2026-0112 | Heavy-Duty |
| 5 | Soda Ash | AUXILIARY | 9.600 kg | ± 0.048 kg | 2026-0155 | Heavy-Duty |

---

### UC-8 — The pure weighing rules: which scale, is this acceptable, what do we tell the operator

| | |
|---|---|
| **Actor** | The station (and the UI, which shares the same code) |
| **Trigger** | Every reading, every component |
| **Business value** | These are the rules that decide whether a weight is *good*. They are **pure functions with no I/O**, so they can be 100% unit-tested and shared by the API and the UI without either side re-implementing the arithmetic. |
| **Status** | ✅ **Built and live** (`src/shared/src/weighing-rules/`) |

```mermaid
flowchart TB
    T["Target (mg)"] --> SC{"target <= threshold?"}
    SC -->|"yes"| P["Precision Scale"]
    SC -->|"no"| H["Heavy-Duty Scale"]

    TOL["Tolerance"] --> BAND["Range = target ± tolerance<br/><b>inclusive both ends</b>"]
    TOL2["recipe tolerance if given,<br/>else max(% of target, absolute minimum)"] --> TOL
    T --> BAND

    W["Measured weight"] --> CL{"vs range"}
    CL -->|"below"| U["<b>UNDER</b><br/>more needed"]
    CL -->|"inside"| A["<b>ACCEPTABLE</b>"]
    CL -->|"above"| O["<b>OVER</b><br/>surplus shown"]

    A -.->|"advisory only"| HINTS["Target achieved<br/>Approaching"]
    O --> SUR["Surplus: mg + % of target"]
```

**The business rules:**

- **Scale selection is by target only, and it is final.** The operator makes no scale choice in the
  normal workflow — the server rejects a request naming a different scale (FR-14).
- **A recipe tolerance always wins.** Only when the recipe has none does the configurable default
  apply, and the default is `max(percentage of target, absolute minimum)` so a small target still
  gets a sensible band.
- **The band is inclusive at both ends**, and symmetric — the tolerance is rounded half-up so the
  lower and upper bounds match.
- **Hints never change the result.** "Target achieved" (within one resolution step) and
  "Approaching" (amber, still UNDER but near target) are advisory. Only UNDER / ACCEPTABLE / OVER
  gate confirmation.
- **A reading finer than the scale's own resolution is refused: 400 `INVALID_SCALE_RESOLUTION`.**
  A scale cannot report more precision than it has.
- A display step may never be coarser than the scale's resolution.
- **Quantities are whole milligrams** via a branded `Quantity` type, so an unvalidated number
  cannot enter the arithmetic. `formatKilograms` uses BigInt only.
- Other codes: `INVALID_TARGET`, `TARGET_EXCEEDS_CAPACITY`, `INVALID_QUANTITY`,
  `INVALID_SCALE_PROFILE`, `INVALID_SCALE_RULE`, `INVALID_TOLERANCE`, `INVALID_TOLERANCE_RULE`,
  `INVALID_APPROACHING_PERCENT`.

**Worked example — Yellow RGB, target 94.0 g, ± 0.5 g:**

| Measured | Classification |
|----------|----------------|
| 93.4 g | UNDER |
| 93.5 g | **ACCEPTABLE** (inclusive) |
| 94.0 g | **ACCEPTABLE** |
| 94.5 g | **ACCEPTABLE** (inclusive) |
| 94.6 g | OVER |

---

### UC-9 — The demo presenter drives the training systems

| | |
|---|---|
| **Actor** | Demo presenter / Playwright (training build only) |
| **Trigger** | Demonstrating a scenario |
| **Business value** | Lets every acceptance criterion be shown without the real OrgaTEX, scales, scanner and printer, which do not exist yet. |
| **Status** | ✅ **Running** (Dummy OrgaTEX) · ⛔ scales, scanner and printer **not built** |

| Endpoint | Behaviour |
|----------|-----------|
| `GET /health` | → `{"status":"ok","service":"dummy-services"}` |
| `GET /api/batches` | → the four seed batches |
| `GET /api/batches/:batchId` | → one batch |
| `GET /api/batches/:batchId/recipe` | → components with target, tolerance, lot |
| `POST /api/batches/:batchId/consumption` | **Requires an `Idempotency-Key` header** |
| `GET /api/batches/:batchId/consumption` | → the recorded consumption |
| `PATCH /api/batches/:batchId/status` | → moves the status forward |
| `POST /admin/reset` | → resets to the seed |

**The business rules:**

- **Idempotent consumption.** The same key replays (200 + `Idempotent-Replayed: true`); a
  *different* key for a batch that already has consumption → **409 `CONSUMPTION_ALREADY_RECORDED`**.
  A retry must never double-post.
- **Status moves forward only**: `RELEASED → WEIGHING → WEIGHED`. Anything else → **409
  `INVALID_STATUS_TRANSITION`**; a nonsense value → 400 `INVALID_STATUS`.
- Missing idempotency key → 400 `IDEMPOTENCY_KEY_REQUIRED`.

---

## 5. The use cases that are **not** running yet

These are the heart of the product, and they are the reason the demo cannot be shown yet.

| Use case | Actor | Why it matters | Status |
|----------|-------|----------------|--------|
| **Start a weighing session** | Operator | The whole workflow begins here (FR-07) | ⛔ unit 009, bolt 020 |
| **Select a chemical, verify identity, confirm lot + container** | Operator | Preconditions for a legitimate weighing (FR-08, FR-09) | ⛔ unit 009, bolt 022 |
| **Live weight on screen** | Operator | The core loop (FR-15) | ⛔ unit 006 — **no dummy scale exists yet** |
| **Confirm gating** | Operator | The safety heart of the system (FR-24) | ⛔ unit 009, bolt 022 |
| **Record the immutable weighing** | Operator | The traceability guarantee (FR-25) | ⛔ unit 009, bolt 023 |
| **Supervisor override** | Supervisor | The only path out of tolerance (FR-26) | 🟡 authoriser built, not wired |
| **Complete the batch, write back, print the ticket** | Operator | Closes the loop with the plant (FR-30, FR-33, FR-35) | ⛔ units 005 (write), 007 (print) |
| **Batch selection + recipe loading** | Operator | Opens the workflow (FR-03, FR-05) | ⛔ bolt 018 — blocked on device integration |
| **Resume an interrupted batch** | Operator | A crash mid-batch must not lose work (FR-44) | ⛔ unit 009, bolt 027 |
| **Supervisor progress view & period report** | Supervisor | Oversight without walking to the station (FR-45, FR-46) | ⛔ unit 010 |
| **The operator UI itself** | Operator | The terminal the business actually uses | ⛔ unit 011 — `src/web/src/` holds only `App.tsx` |

### The two chains that lead to a working demo

```mermaid
flowchart TB
    subgraph NOW["Runnable now ✅"]
        A1["008 dummy-services"]
        A2["009 dummy-services"]
        A3["012 orgatex write side"]
    end

    subgraph CHAIN["The device chain"]
        A1 --> B1["010 dummy-services"]
        A2 --> B2["010 dummy-services"]
        A1 --> B3["013 device-integration"]
        B3 --> B4["014 device-integration"]
        B2 --> B5["015 device-integration"]
        B4 --> B5
    end

    subgraph ORG["The OrgaTEX chain"]
        A3 --> C1["018 batch selection<br/>+ recipe loading"]
    end

    subgraph CORE["The core domain"]
        C1 --> D1["020 weighing session"]
        B5 --> D1
        D1 --> D2["022 preconditions<br/>+ confirm gating"]
        D2 --> D3["023 immutable record"]
        D3 --> D4["024 override"]
        D4 --> D5["025 overshoot"]
        D5 --> D6["026 completion"]
        D6 --> D7["027 resume"]
    end

    subgraph UI["The UI"]
        D1 --> E1["019 app shell<br/>+ sign-in"]
        B5 --> E1
        E1 --> E2["021 UI batch queue"]
        D6 --> E3["030 UI completion"]
        D2 --> E4["029 UI weighing"]
    end

    style NOW fill:#e6f4ea,stroke:#34a853
    style UI fill:#fef7e0,stroke:#f9ab00
```

**The shortest path to a demonstrable demo:** `008 → 009 → 010` (the dummy scales) and
`012` (the write-back), then `013 → 014 → 015` (device integration), then `018`, then `020`
(the weighing session) and `019 → 021` (the first two UI screens).

---

## 6. Business rules that are enforced **server-side**, never by the UI

This is a deliberate architectural stance, and it is the difference between a demo and a system
that can stand up in a dyehouse.

| Rule | Where it is enforced | Error |
|------|----------------------|-------|
| A PIN proves the operator's identity | `auth-service` (scrypt + `timingSafeEqual`) | 401 `INVALID_CREDENTIALS` |
| A session expires and can be revoked | `session-token` + `requireSession` | 401 `UNAUTHENTICATED` |
| Only a supervisor may change the rules | `requireRole` on `PUT /config/` | 403 `FORBIDDEN` |
| Only a supervisor may authorise an exception | `supervisor-authorization` (one-shot) | 403 `SUPERVISOR_AUTHORIZATION_REFUSED` |
| Only a supervisor may read the audit trail | `requireRole` on `GET /audit/` | 403 `FORBIDDEN` |
| Audit events cannot be changed or deleted | Prisma `PROTECTED_MODELS` extension | 409 `RECORD_IMMUTABLE` |
| An audit event may never carry a PIN or token | `AUDIT_EVENT_INVALID` key check | 400 `AUDIT_EVENT_INVALID` |
| An action never completes without its audit event | `audit-service` write failure | 503 `AUDIT_WRITE_FAILED` |
| A batch that is not released cannot be weighed | `batch-eligibility` + `assertStartable` | 409 `BATCH_NOT_ELIGIBLE` |
| An out-of-service container cannot be used | `container-service` | 409 `CONTAINER_OUT_OF_SERVICE` |
| The threshold may not exceed the small scale's capacity | `configuration-service` | 400 `INVALID_CONFIGURATION` |
| A bad configuration update changes nothing | build-then-save in `updateConfiguration` | 400 `INVALID_CONFIGURATION` |
| Percentages are integers, never floats | basis-points storage | 400 `INVALID_CONFIGURATION` |
| External data is validated, never silently dropped | `orgatex-client` | 502 `ORGTEX_RESPONSE_INVALID` |
| An unreachable OrgaTEX is an error, not an empty list | `orgatex-client` | 503 `ORGTEX_UNAVAILABLE` |
| A reading cannot be finer than the scale's resolution | `selectScale` / classification | 400 `INVALID_SCALE_RESOLUTION` |
| Quantities are whole milligrams | branded `Quantity` type | 400 `INVALID_QUANTITY` |
| Consumption write-back is idempotent | `Idempotency-Key` on the dummy | 409 `CONSUMPTION_ALREADY_RECORDED` |
| A batch status only moves forward | dummy status endpoint | 409 `INVALID_STATUS_TRANSITION` |

> **The principle, stated once:** *a failure may block a step, but never produce a record that looks
> successful when it was not.*

---

## 7. How the requirements map onto what is live

```mermaid
flowchart LR
    subgraph BUILT["✅ Live — 8 FRs"]
        F["FR-01 FR-02 batch queue<br/>FR-03 select (partial)<br/>FR-05 recipe<br/>FR-10 container + tare<br/>FR-41 FR-42 identity + roles<br/>FR-43 audit trail<br/>FR-47 configurable rules"]
    end
    subgraph PART["🟡 Partial"]
        P["FR-33/FR-34 write-back<br/>(dummy only, no API port)<br/>FR-11 FR-12 FR-19 FR-20 FR-21<br/>scale selection + tolerance rules<br/>(no scale to read yet)"]
    end
    subgraph NOT["⛔ Not started"]
        NS["FR-04 FR-06 FR-17 FR-22 FR-23 FR-29 (UI)<br/>FR-07 FR-08 FR-09 FR-14 FR-24 FR-25<br/>FR-26 FR-27 FR-28 FR-30 FR-31 FR-32 FR-44<br/>FR-13 FR-15 FR-16 FR-18 FR-38 FR-39 FR-40 (devices)<br/>FR-35 FR-36 FR-37 (printing)<br/>FR-45 FR-46 (supervision)"]
    end
    BUILT --> PART --> NOT
```

**Counts:** 8 FRs fully live · 8 FRs partially live · 31 FRs not started — of 47.

---

## Appendix — endpoint reference

| Method | Path | Who | Purpose |
|--------|------|-----|---------|
| GET | `/health` | anyone | Liveness + dependency check |
| POST | `/auth/sign-in` | anyone | Badge + PIN → session token |
| POST | `/auth/sign-out` | signed-in | Revoke the session |
| GET | `/auth/me` | signed-in | Current operator + role |
| GET | `/audit/` | **SUPERVISOR** | Query the immutable audit trail |
| GET | `/containers/:idOrTag` | signed-in | Container, tare, service status |
| GET | `/config/` | signed-in | The station's rules as data |
| PUT | `/config/` | **SUPERVISOR** | Change the station's rules |
| GET | `/batches` | signed-in | The batch queue, re-read each time |

**Dummy services (training only, port 4100):**

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/health` | Liveness |
| GET | `/api/batches` | All batches |
| GET | `/api/batches/:batchId` | One batch |
| GET | `/api/batches/:batchId/recipe` | Recipe with components |
| POST | `/api/batches/:batchId/consumption` | Write back actual consumption (idempotent) |
| GET | `/api/batches/:batchId/consumption` | The recorded consumption |
| PATCH | `/api/batches/:batchId/status` | Advance the batch status |
| POST | `/admin/reset` | Reset to the seed data |
