# Teaching rules

Game-specific Slice A rules. Not the kernel and not a world step.

`createTeachingRules(skills)` lets an expert raise a learner **one proficiency band** in a shared skill or teaching tag (`teach.electrical`, …). Teacher must meet `teacherMinBand` (expert) with `canTeach`. Learner must be strictly below the teacher. Tutorial gate `teach-novice` unlocks `system.teaching`.

Practical work is an honest stub: it sets a discovery flag and does **not** raise proficiency (no XP economy in this module).

Hosts pass `content/skills.json` (already parsed). This folder does not import `simulation/kernel`.

Tests: `tests/theLast100Teaching.test.js`.
