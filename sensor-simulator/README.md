# sensor-simulator/

**Owner: Person 2.** Logs in as `sensor1` and posts readings to `POST /batches/{batchId}/temperature`. The API must be running.

```
node simulate.js                          5 normal readings (4 to 6 C)
node simulate.js --profile excursion      the last reading is 11.2 C (scenario 2)
node simulate.js --batch BATCH-2026-0002 --count 10 --interval 2
```

Settings come from `.env` (`SIM_*`). If `SIM_PASSWORD` is empty, `SEED_PASSWORD_SENSOR1` is used.
