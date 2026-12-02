# Infrastructure rules

Game-specific Slice A rules. Not the kernel and not a world step.

`createInfrastructureRules(table)` models directed power / water / air graphs. Players add edges; nothing is auto-routed. A broken edge disables only downstream consumers. A second intact path keeps a room live (redundancy). When ventilation or clinic (or any `critical` node) loses a needed network, a one-shot pause is requested until `acknowledgePause`.

Hosts pass `content/infrastructure.json` (already parsed). This folder does not import `simulation/kernel`.

Tests: `tests/theLast100Infrastructure.test.js`.
