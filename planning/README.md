# Agent queue

tasks.json is the canonical work backlog. All tasks are planned; no application implementation has yet been completed. A task may start only when every dependsOn is completed with GitHub PR/test evidence. Use status values planned, in_progress, blocked, completed; add evidence links and update reports with completed status. Do not manually reorder IDs or change dependency graph without a documented reason. Optional tasks require owner prioritization after MVP. Agents can submit task-specific PRs; no need to ask the owner routine implementation questions. GitHub issue titles mirror stable task IDs.

## GitHub issue index

| Task | Gate | Issue | Dependencies |
|---|---|---|---|
| ILW-001 | G0 | [#1](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/1) | — |
| ILW-002 | G1 | [#2](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/2) | [ILW-001](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/1) |
| ILW-003 | G1 | [#3](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/3) | [ILW-001](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/1), [ILW-002](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/2) |
| ILW-004 | G1 | [#5](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/5) | [ILW-001](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/1), [ILW-002](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/2) |
| ILW-005 | G1 | [#6](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/6) | [ILW-003](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/3), [ILW-004](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/5) |
| ILW-006 | G2 | [#7](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/7) | [ILW-003](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/3) |
| ILW-007 | G2 | [#8](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/8) | [ILW-005](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/6), [ILW-006](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/7) |
| ILW-008 | G2 | [#9](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/9) | [ILW-006](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/7), [ILW-007](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/8) |
| ILW-009 | G3 | [#10](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/10) | [ILW-006](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/7) |
| ILW-010 | G3 | [#11](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/11) | [ILW-004](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/5), [ILW-009](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/10) |
| ILW-011 | G4 | [#12](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/12) | [ILW-007](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/8), [ILW-008](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/9), [ILW-010](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/11) |
| ILW-012 | G5 | [#13](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/13) | [ILW-008](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/9), [ILW-010](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/11), [ILW-011](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/12) |
| ILW-013 | Post-MVP | [#14](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/14) | [ILW-012](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/13) |
| ILW-014 | Post-MVP | [#15](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/15) | [ILW-012](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/13) |
