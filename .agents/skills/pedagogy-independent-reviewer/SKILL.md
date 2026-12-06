---
name: pedagogy-independent-reviewer
description: >-
  Run an independent, clean-room 4-persona AI & deterministic quality audit on
  authored Tutor pedagogy and spatial packs (Blind Age-Peer Learner, Experienced
  Vietnamese 1-1 Teacher, Psychometrics Scientist, and Tutor Runtime Critic).
  Use whenever evaluating, auditing, or approving Auditor-produced book packs.
---

# Independent Multi-Persona Pedagogy Reviewer

Evaluate authored `*.spatial.json` and `*.pedagogy.json` packs without self-preference bias. **Never run this review inside the same agent context that authored the pack** — spawn clean-room read-only subagents so reviewers never see the Auditor's private rationalizations.

## Persona Rubrics (`references/`)

Each reviewer subagent loads **only** its assigned persona specification:
1. [persona-blind-learner.md](./references/persona-blind-learner.md) — **Persona 1 (`BLIND_AGE_PEER_LEARNER`):** Receives `publicGuide` ONLY (`privateReveal` stripped). Runs the $S_1 \to S_2 \to S_3$ Passage-Ablated Spoiler & Scaffolding Gain test; scores `C1` & `C2` (`VETO`).
2. [persona-vn-teacher.md](./references/persona-vn-teacher.md) — **Persona 2 (`VN_CLASSROOM_TEACHER`):** Inspects the real scanned page image + `spatial.json` + L1 rules; tests 3 valid English sentences + 2 Vietnamese L1 error sentences per regex; scores `C3` & `C4`.
3. [persona-assessment-scientist.md](./references/persona-assessment-scientist.md) — **Persona 3 (`PSYCHOMETRICS_SCIENTIST`):** Cross-checks Answer Key, `acceptedVariants`, `slotDiscriminator`, bidirectional cohesion, and cognitive load; scores `C5` & `C6` (`VETO`).
4. [persona-tutor-orchestrator.md](./references/persona-tutor-orchestrator.md) — **Persona 4 (`TUTOR_ORCHESTRATOR_CRITIC`):** Stress-tests deterministic script coverage, `tutorNotes` for `AI-1/AI-2`, and the 5-Zone Anti-Spoiler Shield; scores `C7`.

## Execution Protocol

1. **Step 1 — Deterministic Gate (`P1..P10`) & SHA-256 Lock:**
   Run:
   `.\.venv\Scripts\python.exe .agents/skills/pedagogy-independent-reviewer/scripts/verify_pedagogy_review.py --spatial <spatial.json> --unit <unit.pedagogy.json>`
   Stop immediately if any `P1..P10` check fails.

2. **Step 2 — Trojan Honeypot & Clean-Room Subagent Fan-Out:**
   - Inject 1 synthetic Trojan fault into a temporary copy (e.g., forbidden metalanguage term or Step 1 answer spoiler) to verify reviewer alertness (`trojanHoneypot.caught === true`).
   - Strip `privateReveal` before dispatching to Persona 1 (`BLIND_AGE_PEER_LEARNER`).
   - Dispatch Personas 1–4 in parallel read-only subagents. Every persona must record concrete `offendingJsonPath` and `evidenceVi` **before** assigning BARS `0–2` scores.

3. **Step 3 — Quorum & Cryptographic Verification:**
   - Assemble `<unit>.review.json` matching [pedagogy-review-report.schema.json](../../../contracts/schemas/pedagogy-review-report.schema.json) with exact `unitSha256`.
   - Validate quorum mathematically:
     `.\.venv\Scripts\python.exe .agents/skills/pedagogy-independent-reviewer/scripts/verify_pedagogy_review.py --spatial <spatial.json> --unit <unit.pedagogy.json> --review <unit.review.json>`
   - **Verdict rules:**
     - `PASS`: `P1..P10` OK, Trojan caught, all veto criteria `C1, C2, C6 >= 1` on every item, every item sum `>= 11/14`, and normalized `packQualityScore >= 0.85`.
     - `REVISE`: `<= 35%` items failed, `revisionRound < 2`, no wrong Answer Key. Freeze all passing items (`immutable`) and return **only** `scopedPatchTargets` to the Auditor.
     - `REJECT`: Wrong Answer Key, `> 35%` items failed, or `revisionRound == 2` still failing → escalate to human lead teacher / Owner.
