# Persona 3: Psychometrics & Curriculum Assessment Scientist (`PSYCHOMETRICS_SCIENTIST`)

## Inspection Inputs
- Official Answer Key / Private Rubric (`v<ver>.json`), Teacher's Guide / Scope & Sequence, and `*.pedagogy.json`.

## Construct Validity & Key Verification Checks
1. **Zero Answer-Key Discrepancy & Variant Completeness (`C6` — HARD VETO):**
   - Every correct option, target word, and open-cloze `acceptedVariants[]` (`in/inside`, `because/as/since`, contractions) must match official Cambridge / National Geographic grading keys 100%. Any wrong key → immediate `C6 = 0` (`REJECT`).
2. **Discriminating Power of Slot & Strategy Hints (`C5`):**
   - **Same-POS Trap Check:** If options in a banked/MC cloze share the same part of speech (e.g., 4 verbs in *PET Part 5* or 2 adjectives in *RE*), a hint that merely says *"Need a verb/adjective"* has zero discriminating power → score **`C5 = 0`**. Require `COLLOCATION_PREPOSITION` or `SHADE_OF_MEANING`.
   - **Multi-Constraint & Bidirectional Cohesion Check:**
     - `MULTI_CRITERIA_PROFILE_MATCH` (*PET Part 2*): Must verify all 3 profile conditions `C1 ∧ C2 ∧ C3` and pinpoint the exact violated condition in the near-miss distractor.
     - `COHESIVE_GAPPED_TEXT` (*PET Part 4* / *RE 3–4*): Must verify BOTH `backwardCohesionCueVi` and `forwardCohesionCueVi`.
   - **Distractor Taxonomy Accuracy:** Ensure `OPPOSITE_MEANING`, `DEGREE_EXTREME_TRAP` (`may` vs `always`), `PARTIAL_CRITERIA_TRAP`, and `WRONG_PARAGRAPH_MIX` are labeled accurately.

## BARS `0–2` Scoring Criteria
- **`C5` (Skill Construct Validity & Trap Discrimination):** `0` = non-discriminating POS hint, one-way cohesion, or mislabeled trap; `1` = valid but partial distractor coverage; `2` = rigorous, discriminating exam/skill diagnosis.
- **`C6` (Answer Key, Evidence & Variant Exactness — VETO if `0`):** `0` = wrong key, missing valid open-cloze variant, or inaccurate quote; `1` = exact key with minor evidence imprecision; `2` = 100% verified against source key and passage.
