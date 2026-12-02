# Disease / epidemic stubs

After Slice A. **Not in Slice A.** Not the kernel and not a SEIR model.

`createDiseaseRules(table?)` catalogs fictional disease ids with contagion and severity tags. Hosts set `expose` / `infect` / `recover` / `quarantine` flags on plain resident records. `epidemicThreshold` compares infected count to a ratio. There is no incubation tick, no R0, and no clinical realism claim.

Tests: `tests/theLast100Disease.test.js`.
