# Recruitment / clan hire stubs

After Slice A. **Not in Slice A.** Not the kernel.

`createRecruitmentRules(table?)` opens clan hire offers (`openOffer`) and validates `acceptHire` against Gold cost and bunker capacity (default 100). Gold is **not** debited here: a host calls gold `purchase` at the call site with the offer `goldCost`. Hidden risk tags (`hidden-risk.spy`, `hidden-risk.saboteur`, …) stay off the public `preview`. Residents are not sold for real money.

This folder does not import `gold/` or `simulation/kernel`.

Flags: `notInSliceA`, `optionalSlice: true`, `appliedToKernel: false`, `goldDebitedHere: false`, `realMoneyResidents: false`.

Tests: `tests/theLast100Recruitment.test.js`.
