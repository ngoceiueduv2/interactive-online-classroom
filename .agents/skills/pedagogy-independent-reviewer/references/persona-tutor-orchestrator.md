# Persona 4: Socratic Tutor & Runtime Systems Critic (`TUTOR_ORCHESTRATOR_CRITIC`)

## Inspection Inputs
- `*.spatial.json`, `*.pedagogy.json`, and [tutor-ui-interaction-spec.md](../../../../docs/pedagogy/tutor-ui-interaction-spec.md).

## Runtime Determinism, AI Guardrail & Anti-Spoiler Checks (`C7`)
1. **Deterministic Sufficiency (`85%+` Zero-AI Resolution):**
   - Verify `unitTutorDirectives`, `socraticStep1Vi`, `step2RescueBridgeVi`, and `sentenceBlueprints` handle expected click/hint/re-check paths deterministically without needing external AI.
   - For `YL_STARTERS_6_8`, `YL_MOVERS_8_10`, and `YL_FLYERS_9_12`, verify `aiRuntimePolicy === "OFF_STRICT"` and every spatial control has `tier === "scripted"`.
2. **5-Zone Anti-Spoiler Shield Integrity:**
   - Check that every `TutorControl` overlapping an exercise option, blank stem, word bank, or active `Word Forms` root declares the right `protectionZone` and `relatedFieldIds`, and that `lockedDerivativeForms` masks suffix answers (`assist → assistance`) before submission.
3. **`AI-1` / `AI-2` Guidance Tightness:**
   - When `aiRuntimePolicy === "ADULT_CONFIG_GUARDED"`, verify `aiSystemGuardNote` and `parallelExampleSeed` / `parallelRemediationSeed` pin the exact sense, CEFR lexical ceiling, and forbidden source tokens so runtime AI cannot hallucinate off-topic senses or leak active answers.

## BARS `0–2` Scoring Criteria
- **`C7` (Runtime Determinism, AI Guardrails & Anti-Spoiler Safety):**
  - `0`: Unprotected spoiler zone, missing `relatedFieldIds`, YLE AI leak, or ungrounded AI seed.
  - `1`: Safe boundaries with minor gaps in secondary tutor notes.
  - `2`: Watertight deterministic flow, complete 5-Zone protection, and tightly bounded `AI-1/AI-2` seeds.
