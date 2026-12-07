# WeighingMS — Application Requirements in Diagrams

> Visual companion to `memory-bank/intents/001-weighingms-weighing-station/requirements.md` and
> `system-context.md`. Every diagram below is derived from the approved Inception artifacts;
> nothing here is invented.
>
> **What WeighingMS is:** an *assisted dyestuff / chemical weighing station* for the dyeing department
> of an RMG factory. It is **not** an automated dispensing system — the operator still dispenses by
> hand. The system retrieves a released batch from the production system, guides the operator
> component by component against live scale readings, enforces tolerance, records every confirmed
> weighing, writes consumption back, and prints a ticket.

---

## 1. The problem being solved

```mermaid
flowchart LR
    subgraph TODAY["Today (paper-based)"]
        T1["Weighing is manual<br/>and unrecorded"]
        T2["A shade failure cannot be<br/>attributed to a bad recipe<br/>or a bad weighing"]
        T1 --> T2
    end

    subgraph WEIGHINGMS["With WeighingMS"]
        W1["Every weighing is<br/>recorded, traceable and attributed"]
        W2["Out-of-tolerance weights<br/>cannot be recorded as successful"]
        W3["Scale choice is automatic,<br/>never the operator's"]
        W1 --> W4["Shade failures become<br/>attributable"]
        W2 --> W4
        W3 --> W4
    end

    TODAY -->|"the product"| WEIGHINGMS
```

**Business goals** (from the approved requirements):

| Goal | Success metric | Priority |
|------|----------------|----------|
| Guide the operator through every chemical in a batch | A batch completes end to end through the UI against the Dummy APIs | Must |
| Prevent out-of-tolerance weights being recorded as successful | Confirm impossible outside range without an authorized exception | Must |
| Choose the scale automatically | No manual scale decision in the normal workflow | Must |
| Make every confirmed weighing traceable | Each record has job, chemical, target, actual, scale, result, timestamp, operator, lot | Must |
| Write consumption back to the production system | Completed batch posts consumption to the Dummy OrgaTEX | Must |
| Provide a weighing ticket | Ticket produced through the Dummy Printer on completion | Must |
| Keep integration boundaries replaceable | Real systems replace the dummies with no business-logic change | Must |
| Make progress and exceptions visible | Progress, current item and failure states are visible | Should |

---

## 2. System context — real vs. training

The most important framing decision in this project: **the real OrgaTEX, scales, scanner and printer
do not exist yet.** Each is replaced by a Dummy service. The browser only ever talks to the
WeighingMS API; the API only ever reaches externals through an **adapter interface**.

### 2.1 Real systems (conceptual — what the product becomes in production)

```mermaid
flowchart LR
    OP([Operator])
    SUP([Supervisor])

    subgraph Station["Weighing station"]
        WMS["WeighingMS<br/>UI + API + database"]
    end

    ORG[("OrgaTEX<br/>batches, recipes,<br/>consumption")]
    PS["Precision Scale"]
    HS["Heavy-Duty Scale"]
    SC["Barcode scanner"]
    PR["Ticket printer"]

    OP -->|"weighs, confirms"| WMS
    SUP -->|"override, reports"| WMS
    ORG -->|"batch queue, recipe"| WMS
    WMS -->|"actual consumption, status"| ORG
    PS -->|"weight readings"| WMS
    HS -->|"weight readings"| WMS
    WMS -->|"tare command"| PS
    WMS -->|"tare command"| HS
    SC -->|"scan events"| WMS
    WMS -->|"ticket"| PR
```

### 2.2 This build (training — what actually exists today)

```mermaid
flowchart LR
    OP([Operator])
    SUP([Supervisor])
    TST([Demo presenter / Playwright])

    subgraph Browser["Touch terminal (browser)"]
        UI["WeighingMS UI<br/>React + Vite"]
    end

    subgraph App["WeighingMS API (Express)"]
        BL["Business logic<br/>domain + application"]
        AD["Adapters<br/>OrgaTEX / Scale / Scanner / Printer"]
        BL --> AD
    end

    DB[("MongoDB<br/>replica set")]

    subgraph Dummy["Dummy services process (training only)"]
        D1["Dummy OrgaTEX"]
        D2["Dummy Scale x2<br/>+ simulator"]
        D3["Dummy Scanner"]
        D4["Dummy Printer"]
        SIM["Simulator panel<br/>+ fault injection"]
    end

    OP --> UI
    SUP --> UI
    UI -->|"WeighingMS API (HTTP)"| BL
    BL --> DB
    AD -->|"OrgaTEX training contract"| D1
    AD -->|"Scale training contract"| D2
    AD -->|"Scanner training contract"| D3
    AD -->|"Printer training contract"| D4
    TST --> SIM
    SIM -.drives.-> D2
    SIM -.injects faults.-> D1
    SIM -.injects faults.-> D3
    SIM -.injects faults.-> D4
```

> **The dashed arrows exist only in the training build.** The adapters are the only place that knows
> whether the target is a dummy or a real system. This is what makes *NFR-12* ("mock services
> separate from business logic; replaceable by real integrations") true by construction.

---

## 3. Actors and what they may do

```mermaid
flowchart TB
    subgraph HUMAN["Human actors"]
        OP["Operator<br/><i>primary</i>"]
        SUP["Supervisor"]
        IND["Lab/QA, Store, FCI IT<br/><i>indirect</i>"]
        TST["Demo presenter / tester<br/><i>training only</i>"]
    end

    OP -->|"badge + PIN"| U1["Batch queue<br/>Weighing screen<br/>Completion + ticket"]
    SUP -->|"fresh PIN + reason"| U2["Override entry<br/>Supervisor progress view<br/>Period report"]
    IND -->|"consume records"| U3["Stored weighing records<br/>Stock figures<br/>Deployment"]
    TST -->|"drives scale, injects faults"| U4["Simulator panel<br/>+ simulator API"]

    U1 --> R["WeighingMS"]
    U2 --> R
    U3 -.->|"reads the same records"| R
    U4 --> S["Dummy services process"]

    style OP fill:#e8f0fe,stroke:#4285f4
    style SUP fill:#fef7e0,stroke:#f9ab00
```

**Role split (FR-41, FR-42):** an OPERATOR session cannot open supervisor views and cannot
authorise an override. Privileged actions require a supervisor PIN entered *at the time of the
action*, not a session that happens to be elevated.

---

## 4. The three screens and the workflow between them

The mockup (`docs/customize-weighing-station.html`) defines three screens. The requirements
expand them into the full flow below.

```mermaid
flowchart TB
    SIGNIN["Sign in<br/><i>badge scan + PIN</i><br/>FR-41"] --> QUEUE

    QUEUE["<b>1 · Select batch</b><br/>FR-01 FR-02 FR-03<br/>FR-05 FR-06"]
    ELIG{"Batch status<br/>RELEASED or WEIGHING?"}
    QUEUE --> ELIG
    ELIG -->|"no"| DIS["Row disabled<br/>+ reason shown<br/><i>Not released</i>"]
    DIS --> QUEUE
    ELIG -->|"yes"| RECIPE["Load recipe<br/>FR-05"]

    RECIPE --> WEIGH

    subgraph WEIGH["<b>2 · Weigh</b> — one active component at a time"]
        direction TB
        S1["Select chemical<br/>FR-07<br/><i>free order, next suggested</i>"]
        S2["Verify dyestuff identity<br/>FR-08<br/><i>scan barcode, must match</i>"]
        S3["Confirm lot + container<br/>FR-09 FR-10<br/><i>system proposes, operator confirms</i>"]
        S4["Scale selected automatically<br/>FR-11 FR-14"]
        S5["Live weight on screen<br/>FR-15 FR-16 FR-17"]
        S6["Classify<br/>FR-19 FR-20 FR-21<br/>UNDER / ACCEPTABLE / OVER"]
        S1 --> S2 --> S3 --> S4 --> S5 --> S6
    end

    S6 --> CLASS{"Result?"}
    CLASS -->|"UNDER"| MORE["Add more chemical<br/>FR-22"]
    MORE --> S5
    CLASS -->|"ACCEPTABLE + all gates"| CONF["<b>Confirm</b><br/>FR-24"]
    CLASS -->|"OVER"| OVER["Surplus shown<br/>FR-28<br/><i>confirm blocked</i>"]

    OVER --> RETARE["Re-tare FR-18<br/>or Quit FR-27<br/>or Supervisor override FR-26"]
    RETARE --> S5

    CONF --> GATE{"Server re-checks<br/>all 6 gates"}
    GATE -->|"fail"| BLOCK["Rejected<br/>WEIGHT_OUT_OF_TOLERANCE"]
    BLOCK --> S5
    GATE -->|"pass"| REC["Immutable weighing record<br/>FR-25"]

    REC --> MORE2{"More components?"}
    MORE2 -->|"yes"| S1
    MORE2 -->|"no"| DONE

    DONE["<b>3 · Confirm &amp; print</b><br/>FR-30 FR-31 FR-35"] --> WB["Write back to OrgaTEX<br/>FR-33"]
    WB --> PRINTT["Print ticket<br/>FR-35"]
    PRINTT --> FIN["Batch status = WEIGHED<br/>FR-30"]

    SUPV["Supervisor override<br/>FR-26"] --> REC
    SUPV -.->|"OPERATOR PIN rejected<br/>empty reason rejected<br/>audit event OVERRIDE"| AUD[("Audit trail<br/>FR-43")]

    REVIEW["Review a WEIGHED batch<br/>read-only<br/>FR-32"] -.-> DONE
```

### 4.1 The confirm gate — six conditions, all required

FR-24 is the safety heart of the system. All six must hold, **and the server re-checks every one of
them** (the UI is never trusted).

```mermaid
flowchart LR
    G1["1. Result = ACCEPTABLE"] --> ALL{"All six<br/>hold?"}
    G2["2. Reading stable"] --> ALL
    G3["3. Identity verified"] --> ALL
    G4["4. Lot confirmed"] --> ALL
    G5["5. Container confirmed"] --> ALL
    G6["6. Scale connected<br/>and in calibration"] --> ALL

    ALL -->|"yes"| OK["Confirm enabled<br/>→ immutable record"]
    ALL -->|"any no"| NO["Confirm disabled<br/>server rejects too"]
```

### 4.2 Supervisor override — the only way out of tolerance

```mermaid
sequenceDiagram
    actor OP as Operator
    actor SUP as Supervisor
    participant UI as WeighingMS UI
    participant API as WeighingMS API
    participant AUTH as Auth service (002)
    participant DB as MongoDB

    OP->>UI: Confirm an UNDER/OVER weight
    UI--xOP: Confirm disabled — out of tolerance

    OP->>UI: Request supervisor override
    UI->>API: POST override (componentId, reason)
    API->>AUTH: Verify supervisor PIN (fresh)
    AUTH-->>API: 200 valid supervisor / 401 invalid

    alt Operator PIN or empty reason
        API-->>UI: 401 / 422 — nothing recorded
        Note over API,DB: No record written. Never recorded as ACCEPTABLE.
    else Valid supervisor + reason
        API->>DB: Write weighing record, result = OVERRIDDEN
        API->>DB: Write audit event OVERRIDE
        API-->>UI: 200 OVERRIDDEN record
        UI-->>OP: Component shows OVERRIDDEN
    end
```

---

## 5. Component state machine

Per FR-07, FR-25, FR-27 and unit 009's domain model. A component moves through these states and
the transitions are the business rules.

```mermaid
stateDiagram-v2
    [*] --> PENDING : recipe loaded

    PENDING --> ACTIVE : operator selects chemical<br/>(free order; next suggested)
    ACTIVE --> PENDING : Quit FR-27<br/>(no record, ABANDON audit event)
    ACTIVE --> PENDING : select another component<br/>(measurement reset)

    ACTIVE --> WEIGHED : Confirm FR-24 + FR-25<br/>(all gates pass)
    ACTIVE --> OVERRIDDEN : Supervisor override FR-26<br/>(supervisor PIN + reason)

    note right of WEIGHED
        Immutable record.
        No update, no delete.
        A correction is a NEW
        record referencing the original.
        A second confirm creates
        no second record.
    end note

    note right of OVERRIDDEN
        Result is OVERRIDDEN,
        not ACCEPTABLE.
        Carries supervisor, reason,
        authorisedAt.
        Appears in the summary
        and on the ticket.
        The ticket must not read
        "ALL WITHIN TOLERANCE".
    end note

    WEIGHED --> [*]
    OVERRIDDEN --> [*]

    note left of ACTIVE
        Preconditions to reach
        a confirmable state:
        identity VERIFIED,
        lot CONFIRMED,
        container CONFIRMED,
        scale auto-selected
        and in calibration.
    end note
```

**Batch completion (FR-30):** the session is COMPLETED only when *every* component is WEIGHED or
OVERRIDDEN. A batch with any PENDING or ACTIVE component cannot complete — enforced in the UI
*and* in the API.

---

## 6. The weighing rules — pure logic, no I/O

Unit 001 is the shared kernel: pure functions, no I/O, 100% coverage. Every diagram in this
section is arithmetic in **integer milligrams** (NFR-03: zero floating-point quantity operations).

### 6.1 Scale selection (FR-11, D-2)

```mermaid
flowchart LR
    T["Target (mg)"] --> C{"target <= 3000 mg<br/>(3.000 kg)?"}
    C -->|"yes"| P["Precision Scale<br/>3 kg · 0.1 g resolution<br/>4 decimals"]
    C -->|"no"| H["Heavy-Duty Scale<br/>32 kg · 1 g resolution<br/>3 decimals"]
    P --> ND["<i>No manual scale choice exists in the normal workflow.<br/>The server rejects a request that supplies a different scale. (FR-14)</i>"]
    H --> ND
```

> **Decision D-2:** selection uses the **net target only**. Scale capacity is assumed to apply to
> net material, i.e. the container tare is *not* counted (assumption A-4, recorded as a limitation).

### 6.2 Acceptable range and classification (FR-19, FR-20)

```mermaid
flowchart TB
    TARGET["Target"] --> RANGE
    TOL["Tolerance<br/><b>recipe-supplied</b> if present,<br/>else configurable default<br/>per scale (pct + abs. minimum)"] --> RANGE

    RANGE["Range = target ± tolerance<br/><b>inclusive at both ends</b>"] --> CL

    CL{"measured < min?"} -->|"yes"| UNDER["<b>UNDER</b><br/>more chemical required<br/>FR-22"]
    CL -->|"no"| CL2{"measured > max?"}
    CL2 -->|"yes"| OVER["<b>OVER</b><br/>excessive — surplus shown<br/>FR-22 FR-28"]
    CL2 -->|"no"| ACC["<b>ACCEPTABLE</b><br/>requirement satisfied<br/>confirm prompt FR-22"]
```

**Worked example (FR-20):** Yellow RGB, target 94.0 g, ±0.5 g → range 93.5 – 94.5 g.

| Measured | Classification |
|----------|----------------|
| 93.4 g | UNDER |
| 93.5 g | ACCEPTABLE (inclusive) |
| 94.0 g | ACCEPTABLE |
| 94.5 g | ACCEPTABLE (inclusive) |
| 94.6 g | OVER |

**Second example:** 1.000 kg ± 0.010 kg → range 0.990 – 1.010 kg; 0.980 UNDER, 0.995 ACCEPTABLE,
1.000 ACCEPTABLE, 1.008 ACCEPTABLE, 1.020 OVER.

### 6.3 The two visual hints (FR-21) — decoration, never a gate

```mermaid
flowchart LR
    W["Measured weight"] --> H1{"within one scale<br/>resolution step of target?"}
    H1 -->|"yes"| TA["<b>Target achieved</b>"]
    W --> H2{"UNDER and<br/>weight >= target × (1 − p)<br/>p = configurable, default 10%?"}
    H2 -->|"yes"| AP["<b>Approaching</b> (amber)"]
    TA --> NOTE["<i>Only the three results (UNDER / ACCEPTABLE / OVER)<br/>gate confirmation. Hints never change the result.</i>"]
    AP --> NOTE
```

### 6.4 Overshoot (FR-28) — the open policy

```mermaid
flowchart TB
    OVER["Result = OVER"] --> S["Show surplus:<br/>kg and % of target<br/><i>Yellow RGB at 96.4 g → +2.4 g (+2.55%)</i>"]
    S --> BLK["Normal confirmation BLOCKED"]
    BLK --> OPT{"Recovery options"}
    OPT --> A["Re-tare FR-18"]
    OPT --> B["Quit / re-weigh FR-27"]
    OPT --> C["Supervisor override FR-26"]
    A --> NOTE
    B --> NOTE
    C --> NOTE
    NOTE["<b>No automatic recalculation of the remaining components.</b><br/>No remaining component's target changes automatically.<br/><br/><b>D-13 / UQ-1: the recovery policy is NOT decided.</b><br/>It is deferred to workbook Step 24 —<br/>compensate proportionally, or discard and re-weigh?"]
```

### 6.5 The rule inputs are data, not code (FR-47)

```mermaid
flowchart LR
    CFG[("Configuration<br/>scale threshold 3 kg<br/>scale definitions:<br/>name, capacity,<br/>resolution, calibration due<br/>default tolerance per scale<br/>approaching %")] --> RULES["<b>001 weighing-rules</b><br/>pure functions"]
    RULES --> OUT["scale selection<br/>range<br/>classification<br/>hints"]
    CFG -.->|"changeable with no code change<br/>and no redeployment"| RULES
    style CFG fill:#e6f4ea,stroke:#34a853
```

> **Acceptance (FR-47):** changing the threshold to 4 kg in configuration makes a 3.500 kg target
> use the Precision Scale on the next evaluation, with no code change and no redeploy.

---

## 7. Data ownership — who is the master of what

```mermaid
flowchart TB
    subgraph ORG_OWN["Owned by OrgaTEX (read-only here)"]
        BATCH["Batch header + status"]
        RECIPE["Recipe, components,<br/>recipe tolerances"]
        DYEM["Dyestuff master<br/>+ proposed lot"]
        CONSUM["Actual consumption"]
    end

    subgraph WMS_OWN["Owned by WeighingMS"]
        CONTAINER["Container master + tare"]
        SCALECFG["Scale configuration<br/>+ calibration"]
        THRESH["Threshold,<br/>default tolerances"]
        USERS["Operators, supervisors,<br/>credentials"]
        RECORDS["Weighing records<br/>overrides, audit events,<br/>sessions"]
        TICKET["Ticket content"]
    end

    style ORG_OWN fill:#e8f0fe,stroke:#4285f4
    style WMS_OWN fill:#e6f4ea,stroke:#34a853
```

**Two rules that make this work:**

1. **Recipes are owned by the production system and are read-only to the station** (business
   constraint C-01, C-04). WeighingMS never authors or edits a recipe.
2. **WeighingMS writes only status back to OrgaTEX** (`WEIGHING` when weighing starts, `WEIGHED`
   on completion) plus the actual consumption.

---

## 8. Integration boundaries — one adapter per external system

Business logic and UI **never** call a dummy or a real system directly. Each adapter is written in
terms of business meaning, not wire format, and translates into integer milligrams.

```mermaid
flowchart TB
    subgraph CONSUMERS["Consumers"]
        UI["UI (011)"]
        DOMAIN["Business logic<br/>(001 · 002 · 003 · 008 · 009 · 010)"]
    end

    subgraph API["WeighingMS API"]
        DOMAIN --> PORTS
        PORTS["<b>Adapter ports</b><br/>OrgaTEX port · Scale port<br/>Scanner port · Printer port"]
        PORTS --> IMPLS["<b>Training implementations</b>"]
    end

    IMPL1["orgatex-client<br/>HTTP + translation"] --> D1["Dummy OrgaTEX"]
    IMPL2["scale adapter"] --> D2["Dummy Scale ×2"]
    IMPL3["scanner adapter"] --> D3["Dummy Scanner"]
    IMPL4["printer adapter"] --> D4["Dummy Printer"]

    DOMAIN -.->|"never"| D1
    DOMAIN -.->|"never"| D2
    UI -.->|"never"| D1

    style DOMAIN fill:#e8f0fe,stroke:#4285f4
```

| Adapter | Responsibility | Training contract |
|---------|----------------|-------------------|
| OrgaTEX | Batches, recipe, consumption posting, status update | `GET /api/batches`, `GET /api/batches/:batchId`, `GET /api/batches/:batchId/recipe`, `POST /api/batches/:batchId/consumption` (idempotent). Status update + proposed lot are *Proposed*. |
| Scale | List scales, status, weight stream, tare | `GET /api/scales`, `GET /api/scales/:scaleId/status`, `GET /api/scales/:scaleId/weight`, `POST /api/scales/:scaleId/tare` |
| Scanner | Deliver the four scan types | *Proposed* — the workbook lists no scanner endpoints |
| Printer | Print a ticket | `POST /api/tickets` |
| Simulator + fault injection | Drive scale scenarios; make a dummy unavailable; set calibration past due | *Proposed*, training only |

> **Note on paths:** the workbook's `/api/...` paths describe the **Dummy services**, which listen on
> their own port. The WeighingMS API uses its own port, so the two sets of paths do not collide.

---

## 9. Failure boundaries — what happens when something breaks

The governing principle: **a failure may block a step, but never produces a record that looks
successful when it was not.**

```mermaid
flowchart TB
    F["<b>Failing dependency</b>"] --> D["<b>Detected by</b>"]
    D --> B["<b>System behaviour</b>"]
    B --> R["<b>Requirement</b>"]

    F -->|"Selected scale unreachable<br/>or disconnected"| D1["Reading missing or stale > 2 s,<br/>or status endpoint"] --> B1["Show 'Scale unavailable' instead of a live value;<br/>confirmation blocked on UI and server;<br/>recovers automatically"] --> R1["FR-38"]
    F -->|"Scale calibration due"| D2["Scale status"] --> B2["That scale shows out of calibration;<br/>its components blocked;<br/>the other scale stays usable"] --> R2["FR-13"]
    F -->|"OrgaTEX unreachable<br/>at queue or recipe load"| D3["Adapter error"] --> B3["Error state; no partial or stale list;<br/>weighing cannot start"] --> R3["FR-01 FR-05"]
    F -->|"OrgaTEX unreachable<br/>at completion"| D4["Adapter error"] --> B4["Batch completes locally;<br/>write-back PENDING with idempotent Retry;<br/>ticket still prints"] --> R4["FR-34"]
    F -->|"Printer unavailable"| D5["Adapter error"] --> B5["Batch completion not blocked;<br/>failure shown; print can be retried<br/>and reprinted"] --> R5["FR-36 FR-37"]
    F -->|"Scanner unavailable"| D6["Device status"] --> B6["Status strip shows it;<br/>batches still selectable by touch;<br/>identity behaviour is OPEN (UQ-7)"] --> R6["FR-40 UQ-7"]
    F -->|"Database unavailable"| D7["Persistence error"] --> B7["Confirmation refused with an error;<br/>the UI never reports WEIGHED<br/>without a persisted record"] --> R7["NFR-06"]
    F -->|"Browser closed<br/>mid-batch"| D8["Batch status = WEIGHING"] --> B8["Batch resumes;<br/>confirmed components kept;<br/>no duplicate"] --> R8["FR-44"]
    F -->|"Wrong credentials or<br/>non-supervisor override"| D9["Auth"] --> B9["Action refused;<br/>nothing recorded as successful"] --> R9["FR-26 FR-41 FR-42"]
```

### 9.1 The OrgaTEX-down path in detail (FR-34, D-8)

```mermaid
sequenceDiagram
    actor OP as Operator
    participant UI as UI
    participant API as API
    participant ORG as Dummy OrgaTEX
    participant DB as MongoDB

    OP->>UI: Confirm final component
    UI->>API: POST confirm
    API->>DB: Persist weighing record + complete session (transaction)
    Note over API,DB: Persisted BEFORE the UI reports success (NFR-06)
    API->>ORG: POST consumption (idempotent)

    alt OrgaTEX reachable
        ORG-->>API: 200 ok
        API-->>UI: Write-back = CONFIRMED hh:mm:ss
    else OrgaTEX unreachable
        ORG--xAPI: connection error
        API->>DB: Write-back state = PENDING
        API-->>UI: Batch COMPLETED locally, write-back = PENDING + Retry
        OP->>UI: Click Retry (after OrgaTEX returns)
        UI->>API: POST retry
        API->>ORG: POST consumption (same idempotency key)
        ORG-->>API: 200 ok
        API-->>UI: Write-back = CONFIRMED — posted exactly once
    end
```

---

## 10. Non-functional requirements as diagrams

### 10.1 The quantity invariant (NFR-03)

```mermaid
flowchart LR
    ORG["OrgaTEX<br/>'1.2400 kg'"] --> AD1["Adapter translates<br/>to integer mg"]
    AD1 --> MG["<b>1240000 mg</b><br/>integer"]
    MG --> CORE["Domain logic<br/>arithmetic in mg only"]
    CORE --> AD2["Adapter translates<br/>back to kg + scale decimals"]
    AD2 --> UI["UI shows kg<br/>Precision 4 dp · Heavy-Duty 3 dp"]

    CORE -.->|"never"| FP["Floating point<br/>quantity arithmetic"]
    style FP fill:#fce8e6,stroke:#ea4335,stroke-dasharray: 5 5
```

### 10.2 Durability before reporting (NFR-05, NFR-06)

```mermaid
flowchart LR
    C["Confirm"] --> TX["<b>One transaction</b> on the replica set:<br/>weighing record + follow-up entries"]
    TX --> COMMITTED{"Committed?"}
    COMMITTED -->|"yes"| UIOK["UI shows WEIGHED"]
    COMMITTED -->|"no"| ERR["Error — component stays ACTIVE,<br/>no record exists"]
    UIOK --> IMMU["<b>Immutability, two layers:</b><br/>1. the repository interface has no update/delete<br/>2. AuditEvent is in the Prisma PROTECTED_MODELS set"]
    IMMU --> CORR["A correction is a NEW record<br/>referencing the original"]
```

### 10.3 Latency budget (NFR-01, NFR-02)

```mermaid
flowchart LR
    S["Scale reading<br/>(>= 10 readings/s)"] -->|"API"| A["WeighingMS API"] -->|"<= 200 ms total lag"| U["Weight on screen<br/>NFR-01"]
    SEL["Batch selected"] -->|"<= 3 s"| R["Recipe displayed<br/>NFR-02"]
```

### 10.4 NFR coverage by unit

```mermaid
flowchart LR
    N1["NFR-01 weight lag<br/>NFR-02 recipe speed"] --> U6["006 device-integration<br/>008 batch-and-recipe"]
    N2["NFR-03 integer mg<br/>NFR-04 boundary correctness"] --> U1["001 weighing-rules"]
    N3["NFR-05 immutable<br/>NFR-06 durable"] --> U9["009 weighing-session"]
    N4["NFR-07 touch targets<br/>NFR-08 legibility<br/>NFR-13 externalised text"] --> U11["011 UI"]
    N5["NFR-09 security<br/>NFR-10 audit"] --> U2["002 operator-and-audit"]
    N6["NFR-11 configurable<br/>no redeploy"] --> U3["003 station-configuration"]
    N7["NFR-12 replaceable<br/>integrations"] --> U4["004 dummies"]
    N7 --> U5["005 orgatex"]
    N7 --> U6
    N7 --> U7["007 ticket-and-printing"]
    N8["NFR-14 test-first + E2E"] --> ALL["every unit<br/>tooling by 012"]
    N9["NFR-15 observability"] --> ALL2["every unit<br/>logger by 012"]
```

---

## 11. Architecture — 12 units

The 47 functional requirements are decomposed into **12 units**. Units are *capabilities (bounded
contexts), not screens*.

```mermaid
flowchart TB
    subgraph FOUND["Foundation"]
        U12["<b>012 project-foundation</b><br/>pnpm workspace, strict TS,<br/>ESLint, Prettier, Vitest,<br/>MongoDB replica set, Prisma,<br/>AppError + error handler + logging"]
    end

    subgraph T0["Tier 0"]
        U1["<b>001 weighing-rules</b> <i>DDD · shared kernel</i><br/>quantities, scale selection,<br/>tolerance, classification, hints"]
        U2["<b>002 operator-and-audit</b> <i>Simple</i><br/>badge + PIN, sessions, roles,<br/>supervisor authz, audit trail"]
    end

    subgraph T1["Tier 1"]
        U3["<b>003 station-configuration</b> <i>Simple</i><br/>scale definitions, threshold,<br/>default tolerances, container master"]
        U4["<b>004 dummy-services</b> <i>Simple · training only</i><br/>Dummy OrgaTEX, Scale ×2,<br/>Scanner, Printer,<br/>simulator + fault injection"]
    end

    subgraph T2["Tier 2 — integrations, each behind one adapter"]
        U5["<b>005 orgatex-integration</b><br/>read + idempotent write-back,<br/>PENDING retry"]
        U6["<b>006 device-integration</b><br/>live weight, stable flag, tare,<br/>calibration, 4 scan types,<br/>device status"]
        U7["<b>007 ticket-and-printing</b><br/>ticket builder, printer adapter,<br/>retry, REPRINT"]
    end

    subgraph T3["Tier 3"]
        U8["<b>008 batch-and-recipe</b><br/>batch queue, eligibility rule,<br/>selection, recipe load"]
    end

    subgraph T4["Tier 4"]
        U9["<b>009 weighing-session</b> <i>DDD · core domain</i><br/>session aggregate + state machine,<br/>confirm gating, immutable record,<br/>override, completion, resume"]
    end

    subgraph T5["Tier 5"]
        U10["<b>010 supervision-and-reports</b><br/>read-only progress + period report"]
    end

    subgraph UIL["Frontend"]
        U11["<b>011 weighing-station UI</b><br/>React + Vite SPA:<br/>batch queue, recipe rail,<br/>weighing, completion + ticket,<br/>sign-in, override, banners,<br/>supervisor views"]
    end

    U12 --> U1 & U2
    U1 --> U3 & U4
    U4 --> U5 & U6 & U7
    U1 --> U5 & U8
    U5 --> U8
    U1 & U2 & U3 & U5 & U6 & U7 & U8 --> U9
    U9 --> U10
    U1 & U2 & U3 & U6 & U7 & U8 & U9 & U10 --> U11
```

**FR → unit ownership (all 47 accounted for, none duplicated):**

| Unit | FRs | Type |
|------|-----|------|
| 001 weighing-rules | 11, 12, 19, 20, 21 | DDD |
| 002 operator-and-audit | 41, 42, 43 | Simple |
| 003 station-configuration | 10, 47 | Simple |
| 004 dummy-services | DUM-1..6 | Simple |
| 005 orgatex-integration | 33, 34 | Simple |
| 006 device-integration | 13, 15, 16, 18, 38, 39, 40 | Simple |
| 007 ticket-and-printing | 35, 36, 37 | Simple |
| 008 batch-and-recipe | 1, 2, 3, 5 | Simple |
| 009 weighing-session | 7, 8, 9, 14, 24, 25, 26, 27, 28, 30, 31, 32, 44 | DDD |
| 010 supervision-and-reports | 45, 46 | Simple |
| 011 weighing-station UI | 4, 6, 17, 22, 23, 29 | Simple |
| 012 project-foundation | NFR-05/06/09/14/15 | Simple |

---

## 12. Traceability — FR → unit → bolt → status

```mermaid
flowchart LR
    REQ["47 FR + 15 NFR + DUM-1..6"] --> UNITS["12 units"]
    UNITS --> STORIES["71 stories"]
    STORIES --> BOLTS["34 bolts<br/><i>each: branch + worktree + 1 PR</i>"]
    BOLTS --> CODE["src/shared · src/api · src/web"]

    subgraph DONE["Complete — 10 of 34 (all merged)"]
        B0["034 project-foundation<br/><i>PR #7</i>"]
        B1["001 weighing-rules<br/><i>DDD · PR #9</i>"]
        B2["002 weighing-rules<br/><i>DDD · PR #10</i>"]
        B3["003 operator-and-audit<br/><i>PR #8</i>"]
        B4["004 operator-and-audit<br/><i>PR #14</i>"]
        B5["005 station-configuration<br/><i>PR #11</i>"]
        B6["006 station-configuration<br/><i>PR #12</i>"]
        B7["007 dummy-services<br/><i>PR #13</i>"]
        B8["011 orgatex-integration<br/><i>PR #15</i>"]
        B9["017 batch-and-recipe<br/><i>PR #16</i>"]
    end

    subgraph READY["Runnable now (requires_bolts all satisfied)"]
        R1["008 dummy-services"]
        R2["009 dummy-services"]
        R3["012 orgatex write side"]
    end

    style DONE fill:#e6f4ea,stroke:#34a853
    style READY fill:#fef7e0,stroke:#f9ab00
```

**Bolt dependency graph — generated directly from the `requires_bolts` frontmatter of every
`memory-bank/bolts/*/bolt.md`. This is the authoritative machine-readable graph; an edge
`A --> B` means *B cannot start until A is complete*.**

```mermaid
flowchart LR
    N001["001 weighing-rules"]
    N002["002 weighing-rules"]
    N003["003 operator-and-audit"]
    N004["004 operator-and-audit"]
    N007["007 dummy-services"]
    N011["011 orgatex-integration"]
    N017["017 batch-and-recipe"]
    N034["034 project-foundation"]

    N008["008 dummy-services"]
    N009["009 dummy-services"]
    N012["012 orgatex write side"]

    N010["010 dummy-services"]
    N013["013 device-integration"]
    N014["014 device-integration"]
    N015["015 device-integration"]
    N016["016 ticket-and-printing"]
    N018["018 batch selection"]
    N019["019 UI app shell"]
    N020["020 weighing session"]
    N021["021 UI batch queue"]
    N022["022 weighing session"]
    N023["023 weighing session"]
    N024["024 override"]
    N025["025 overshoot"]
    N026["026 completion"]
    N027["027 resume"]
    N028["028 UI"]
    N029["029 UI"]
    N030["030 UI"]
    N031["031 UI"]
    N032["032 supervision"]
    N033["033 UI"]

    N034 --> N001
    N001 --> N002
    N003 --> N004
    N001 --> N011
    N007 --> N011
    N001 --> N017
    N011 --> N017

    N007 --> N008
    N007 --> N009
    N011 --> N012

    N007 --> N010
    N008 --> N010
    N009 --> N010
    N008 --> N013
    N013 --> N014
    N009 --> N015
    N010 --> N015
    N001 --> N016
    N004 --> N016
    N009 --> N016
    N015 --> N018
    N017 --> N018
    N003 --> N019
    N015 --> N019

    N001 --> N020
    N003 --> N020
    N012 --> N020
    N018 --> N020

    N017 --> N021
    N018 --> N021
    N019 --> N021
    N020 --> N021

    N001 --> N022
    N002 --> N022
    N006 --> N022
    N014 --> N022
    N015 --> N022
    N020 --> N022

    N004 --> N023
    N020 --> N023
    N022 --> N023
    N004 --> N024
    N022 --> N024
    N002 --> N025
    N022 --> N025
    N012 --> N026
    N016 --> N026
    N023 --> N026
    N020 --> N027
    N023 --> N027

    N001 --> N028
    N002 --> N028
    N013 --> N028
    N014 --> N028
    N020 --> N028
    N013 --> N029
    N022 --> N029
    N023 --> N029
    N024 --> N029
    N025 --> N029
    N028 --> N029
    N012 --> N030
    N016 --> N030
    N021 --> N030
    N026 --> N030
    N012 --> N031
    N014 --> N031
    N016 --> N031
    N021 --> N031
    N003 --> N032
    N004 --> N032
    N024 --> N032
    N026 --> N032
    N032 --> N033

    style N008 fill:#fef7e0,stroke:#f9ab00
    style N009 fill:#fef7e0,stroke:#f9ab00
    style N012 fill:#fef7e0,stroke:#f9ab00
    style N001 fill:#e6f4ea,stroke:#34a853
    style N002 fill:#e6f4ea,stroke:#34a853
    style N003 fill:#e6f4ea,stroke:#34a853
    style N004 fill:#e6f4ea,stroke:#34a853
    style N007 fill:#e6f4ea,stroke:#34a853
    style N011 fill:#e6f4ea,stroke:#34a853
    style N017 fill:#e6f4ea,stroke:#34a853
    style N034 fill:#e6f4ea,stroke:#34a853
```

> **Ready to start now (amber): 008, 009 and 012.** Every other planned bolt still has at least one
> unsatisfied `requires_bolts` entry.
>
> **The UI cannot start yet.** All seven UI bolts (019, 021, 028, 029, 030, 031, 033) are blocked.
> The nearest entry point, 019, needs 015-device-integration, which needs the dummy-services bolts
> 008–010. The reason: the UI is the outermost layer — every screen reads from API endpoints the
> later bolts produce. Starting UI first would mean building against a guessed API contract.
>
> Note that **018 (batch selection and recipe loading) needs both 015 and 017** — it is not reachable
> from the OrgaTEX chain alone.

---

## 13. Two ways the requirement set can change the plan

The requirements are not frozen; the flow has explicit re-entry points.

```mermaid
flowchart TB
    R["Requirements approved<br/>47 FR · 15 NFR"] --> U["Units approved<br/>12 units"]
    U --> S["Stories created<br/>71 stories"]
    S --> B["Bolts planned<br/>34 bolts"]

    B --> X{"A new requirement<br/>or a re-plan?"}
    X -->|"no"| CONSTR["Construction"]
    X -->|"yes"| REPLAN["<b>bolt-replan</b> (construction)<br/>rework the bolt plan"]
    REPLAN --> U2["Update units.md<br/>FR→unit mapping"]
    U2 --> S2["Add / amend stories"]
    S2 --> B2["Re-plan bolts"]

    CONSTR --> GATE{"All bolts of<br/>a unit complete?"}
    GATE -->|"no"| CONSTR
    GATE -->|"yes"| OPS["<b>Operations</b><br/>build · deploy · verify · monitor"]
```

> **Precedent:** unit 012-project-foundation and bolt 034 were *added by replan* at Construction
> Step 13, when it was found that no bolt created the project scaffolding. Bolt 034 runs **first**,
> because bolts 001 and 003 depend on it.

---

## 14. Open questions that the requirements deliberately did not answer

| ID | Question | Owner | Where it is decided |
|----|----------|-------|--------------------|
| UQ-1 | **Overshoot policy** — compensate proportionally, show excess only, or discard and re-weigh? What if an overdose cannot be compensated? | Product owner | Workbook Step 24 |
| UQ-2 | What can the real OrgaTEX provide and accept? | FCI / SETEX | Open — dummies used |
| UQ-3 | Real scales: make, model, protocol, streaming vs stabilised, auto-selection boundary | FCI | Open |
| UQ-4 | Real tolerance rules: who sets them, per dyestuff or per band? | FCI production | Open |
| UQ-5 | Real label and printer details | FCI | Open — ticket content invented |
| UQ-6 | Real lot capture and container semantics | FCI | Open — D-10 is a training choice |
| UQ-7 | Behaviour when the scanner is unavailable for dyestuff identity: block, or allow supervisor-attested manual confirmation? | Product owner | Open |
| UQ-8 | Operator login rules: shift handover, session timeout, PIN lockout | FCI | Open |
| UQ-9 | Exact status-update endpoint and scanner endpoints for the training contracts | Product owner | Defined at Units |
| UQ-10 | What happens to a partially weighed batch cancelled or abandoned at batch level | Product owner | Open |
| UQ-11 | Who may reprint tickets; retention period (BRD proposes 5 years) | FCI | Open |
| UQ-12 | The rest of the original brief's questions (Q1–Q41) | Unknown | **Unrecoverable — source documents missing** |
| UQ-13 | Interface language | FCI | Open — English assumed |

**Also open, decided at design time rather than requirements time:**

- Transport for live weight (polling / SSE / WebSocket) to meet NFR-01.
- How a real keyboard-wedge scanner reaches the app (browser vs server adapter).
- Exact WeighingMS API routes and the *Proposed* dummy contracts.

---

## 15. Scope boundaries

```mermaid
flowchart LR
    subgraph IN["In scope"]
        I1["Batch queue + selection"]
        I2["Recipe loading + component list"]
        I3["Automatic scale selection"]
        I4["Live weight + tolerance classification"]
        I5["Confirm gating + immutable record"]
        I6["Supervisor override"]
        I7["Completion, summary, write-back, ticket"]
        I8["Audit trail, resume, supervisor reports"]
    end

    subgraph OUT["Out of scope"]
        O1["Machine control"]
        O2["Automated transport"]
        O3["Liquid dosing"]
        O4["Recipe authoring"]
        O5["Replacing OrgaTEX"]
        O6["Colour matching"]
        O7["Procurement"]
        O8["Full offline queue with auto-sync"]
        O9["Multi-language UI"]
        O10["History screen"]
        O11["Audit export"]
    end

    style OUT fill:#fce8e6,stroke:#ea4335
```

**Business constraints:**

- No control of dispensing equipment (BRD C-03) — the operator dispenses by hand.
- Recipes remain owned by the production system and are read-only to the station (C-01, C-04).
- Operators may have limited computer literacy and wear gloves (C-04, C-05) — hence 15 mm touch
  targets and one-touch primary actions.

---

## Appendix — where each diagram's claims come from

| Diagram | Source artifact |
|---------|-----------------|
| §1 Problem, business goals | `requirements.md` — Intent Overview, Business Goals |
| §2 System context | `system-context.md` — Context Diagrams (both), SC-1, SC-2 |
| §3 Actors | `system-context.md` — Actors |
| §4 Workflow, confirm gate, override | `requirements.md` FR-01..FR-37; `units/009.../unit-brief.md` — Key Operations |
| §5 Component state machine | `units/009.../unit-brief.md` — Key Entities; FR-07, FR-25, FR-27 |
| §6 Weighing rules | `requirements.md` FR-11, FR-19, FR-20, FR-21, FR-28, FR-47; decisions D-1..D-4, D-13 |
| §7 Data ownership | `system-context.md` — Data Ownership |
| §8 Integration boundaries | `system-context.md` — Integration Boundaries, Adapter rules |
| §9 Failure boundaries | `system-context.md` — Failure Boundaries |
| §10 NFRs | `requirements.md` — Non-Functional Requirements |
| §11 Architecture | `units.md` — Units Overview, Dependency Graph, FR mapping |
| §12 Traceability | `memory-bank/bolts/*/bolt.md`, `memory-bank/story-index.md` |
| §13 Re-plan loop | `units.md` — decision U-3; `.specsmd/aidlc/skills/construction/bolt-replan.md` |
| §14 Open questions | `requirements.md` — Unresolved Questions |
| §15 Scope | `requirements.md` — Constraints, Out of Scope |
