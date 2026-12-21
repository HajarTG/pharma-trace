# How we work

## Branches

- `main` is always runnable and demo-ready. **No direct pushes.**
- One branch per topic, named after the owner: `p1/chaincode-lifecycle`, `p2/temperature-rule`, `p3/ipfs-upload`.
- Keep branches short-lived: merge at least every few days, and rebase or merge `main` into your branch before opening a PR.

## Pull requests

- Small PRs. At least **one review from another member**, then **squash merge**.
- Review circle: Person 1 reviews Person 2, Person 2 reviews Person 3, Person 3 reviews Person 1.
- Fill in the PR template. CI-style checklist: tests pass, no secrets, `.env.example` updated.

## Commit messages

`type(scope): message`, for example `feat(chaincode): add RecordTemperature`.

- Types: `feat`, `fix`, `docs`, `test`, `chore`
- Scopes: `chaincode`, `fabric`, `api`, `sensor`, `web`, `contracts`, `report`

## Changing a contract

Rule: **the document changes first, then the code.**

1. Open a PR that edits only `contracts/` (`data-model.md` and/or `openapi.yaml`).
2. Get the approval of the two other members.
3. Merge it, then change the code in your own PR.

Each person edits only the section of their own slice in `openapi.yaml` (marked `OWNER`).

## Integration weeks

The integration lead rotates each week (Person 1, then 2, then 3). The lead merges, fixes interface bugs and runs
the five scenarios of `demo/scenarios.md`.

## Tests

Each person tests their own slice: chaincode unit tests on a mocked stub (`make test-cc`, no network needed),
API tests (`make test-api`), and the demo scenarios they own.

## Secrets

Never commit `.env`, wallets, private keys or Fabric crypto material. If it happens, tell the team, rotate the
secret, and clean the history.
