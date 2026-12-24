# Demo scenarios (also the integration tests)

Each person writes the exact steps for the scenarios they own. Run all five after every integration.

| # | Scenario | Owner | Expected result |
|---|----------|-------|-----------------|
| 1 | Normal batch: create, upload certificate, certify, ship to distributor, then to pharmacy, normal temperatures | Person 1 | Verdict `AUTHENTIC` |
| 2 | Cold-chain breach: a 11.2 C reading arrives for a 2 to 8 C drug | Person 2 | Alert, batch `COMPROMISED`, shipping refused, verdict `COMPROMISED` |
| 3 | Counterfeit: scan a QR code with a batchId that was never registered | Person 3 | Verdict `NOT_FOUND` |
| 4 | Tampered document: a file is changed after upload | Person 3 | Document check fails, verdict `SUSPICIOUS` |
| 5 | Illegal action: pharmacy tries to certify, distributor tries to receive a batch addressed to the pharmacy | Person 1 | Both rejected with 403 |

## Scenario template

**Goal:**
**Users:**
**Preconditions:** (run `make demo` / seed)
**Steps:**
1.
**Expected result:**
**How to reset:**

## Scenario 1: normal batch (Person 1)

**Goal:** follow a batch from the factory to the pharmacy.
**Users:** `manufacturer1`, `regulator1`, `distributor1`, `pharmacy1`, `sensor1`
**Preconditions:** the stack is running, documents can be uploaded (Person 3), the batch ID is not used yet.
**Steps:**
1. `manufacturer1` creates `BATCH-2026-0001` (`contracts/sample-data/batch.json`) and uploads a certificate.
2. `regulator1` certifies the batch.
3. `manufacturer1` ships it to `DistributorMSP`; run `node simulate.js` in `sensor-simulator/`; `distributor1` receives it.
4. `distributor1` ships it to `PharmacyMSP`; `pharmacy1` receives it, then verifies it.

**Expected result:** status `IN_STOCK`, owner `PharmacyMSP`, no alert, verdict `AUTHENTIC`.
**How to reset:** `make demo`, or use another batch ID.

## Scenario 2: cold-chain breach (Person 2)

**Goal:** show that one reading outside 2 to 8 C blocks a batch automatically.
**Users:** `sensor1`, `distributor1`, `pharmacy1`
**Preconditions:** the stack is running and `BATCH-2026-0001` is certified and held by the distributor (`IN_STOCK`).
Without the documents part, the scenario also works on a batch that was only created: the owner is then `manufacturer1`.
**Steps:**
1. Run `node simulate.js --profile excursion --interval 1` in `sensor-simulator/`.
2. As `distributor1`, open the alerts and the history of the batch.
3. As `distributor1`, try to ship the batch to the pharmacy.
4. As `pharmacy1`, verify the batch.

**Expected result:** the 11.2 C reading creates a `TEMPERATURE_EXCURSION` alert and the batch becomes `COMPROMISED`;
shipping is refused with 409 `ERR_INVALID_STATE`; the verdict is `COMPROMISED`.
**How to reset:** `make demo`, or restart the API in `FABRIC_MODE=fake` (steps 1 and 2 only).

## Scenario 5: illegal actions (Person 1)

**Goal:** show that the blockchain refuses an action from the wrong organization.
**Users:** `pharmacy1`, `distributor1`
**Preconditions:** one batch in `CREATED`; another one shipped by the distributor to `PharmacyMSP` (`IN_TRANSIT`).
**Steps:**
1. As `pharmacy1`, certify the first batch.
2. As `distributor1`, receive the second batch.

**Expected result:** both are refused with 403 `ERR_FORBIDDEN` and the batches do not change.
**How to reset:** nothing to reset.
