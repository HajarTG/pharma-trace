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
