# Agent queue

[tasks.json](tasks.json) is the canonical work backlog. It starts with the technical bootstrap and then orders the first classroom for use without a book. G2 and G3 add the PDF learning workflows. Use status values planned, in_progress, blocked and completed. Mark a task completed after its verification evidence and merge. GitHub issue IDs stay stable across the gate changes.

## GitHub issue index

| Task | Gate | Issue | Dependencies |
|---|---|---|---|
| ILW-001 | G0 | [#1](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/1) | — |
| ILW-006 | G1 | [#7](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/7) | `ILW-001` |
| ILW-009 | G1 | [#10](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/10) | `ILW-006` |
| ILW-010 | G1 | [#11](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/11) | `ILW-009` |
| ILW-015 | G1 | — | `ILW-009`, `ILW-010` |
| ILW-016 | G1 | — | `ILW-006` |
| ILW-017 | G1 | — | `ILW-006` |
| ILW-011 | G1 | [#12](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/12) | `ILW-006` |
| ILW-018 | G1 | — | `ILW-017` |
| ILW-019 | G1 | — | `ILW-006`, `ILW-016`, `ILW-017` |
| ILW-020 | G1 | — | `ILW-019` |
| ILW-002 | G2 | [#2](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/2) | `ILW-001` |
| ILW-003 | G2 | [#3](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/3) | `ILW-002`, `ILW-006` |
| ILW-004 | G2 | [#5](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/5) | `ILW-002`, `ILW-010` |
| ILW-005 | G2 | [#6](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/6) | `ILW-003`, `ILW-004` |
| ILW-007 | G3 | [#8](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/8) | `ILW-005`, `ILW-006` |
| ILW-008 | G3 | [#9](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/9) | `ILW-006`, `ILW-007`, `ILW-017` |
| ILW-012 | G5 | [#13](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/13) | `ILW-008`, `ILW-011`, `ILW-015`, `ILW-016`, `ILW-017`, `ILW-018`, `ILW-020` |
| ILW-013 | Post-MVP | [#14](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/14) | `ILW-012` |
| ILW-014 | Post-MVP | [#15](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/15) | `ILW-012` |
