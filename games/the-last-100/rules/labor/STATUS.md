# Labor rules

Game-specific Slice A rules. Not the kernel, not Godot, not a world step.

`createLaborRules({ labor, jobs })` auto-fills vacancies from available unlocked residents (skill match preferred), allows manual assign to a job or room regardless of profession, and job-locks a post so the resident cannot leave autonomously. Player unlock then reassign is required to move a locked resident.

Hosts pass `content/labor.json` plus `content/skills.json` jobs (already parsed). This folder does not import `simulation/kernel`.

Tests: `tests/theLast100Labor.test.js`.
