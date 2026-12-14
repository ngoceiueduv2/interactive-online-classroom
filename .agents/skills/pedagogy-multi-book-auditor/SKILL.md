---
name: pedagogy-multi-book-auditor
description: >-
  Compile pre-authored spatial Tutor controls ([0,1]^4, 0% runtime OCR) and
  scripted adaptive pedagogy unit packs across the 9-book catalog (Reading
  Explorer 1-4, Cambridge Starters, Movers, Flyers, KET, PET). Use when
  authoring, converting, or revising Tutor pedagogy or spatial control packs for
  any textbook unit.
---

# Multi-Book Pedagogy & Spatial Control Auditor

Author deterministic Tutor scripts, AI guidance notes, and normalized `[0, 1]^4` spatial control overlays for textbook units. **An Auditor agent must never self-approve its own pack**; every authored unit must pass the deterministic gate and the independent 4-persona review skill (`pedagogy-independent-reviewer`).

## Mandatory References

Read these before authoring any unit:
1. [tutor-ui-interaction-spec.md](../../../docs/pedagogy/tutor-ui-interaction-spec.md) — `TutorControl` spatial geometry, `z-index` stack, 5-Zone Anti-Spoiler Shield.
2. [multi-book-auditor-and-reviewer-architecture.md](../../../docs/pedagogy/multi-book-auditor-and-reviewer-architecture.md) — 6 `AudienceProfileBand`s and 12 `taskArchetype`s.
3. [book-profiles-and-archetypes.md](./references/book-profiles-and-archetypes.md) — Detailed authoring rules per book family and Vietnamese L1 error traps.

## 5-Step Authoring Procedure

1. **Select the Exact `AudienceProfileBand` & Lock Policy:**
   - *Starters* → `YL_STARTERS_6_8` (`T0_SENSORY_CONCRETE`, `OFF_STRICT` 0% AI, `<= 16` Vietnamese words/hint).
   - *Movers* → `YL_MOVERS_8_10` (`T1_FUNCTIONAL_LABELS`, `OFF_STRICT` 0% AI, `<= 22` words/hint).
   - *Flyers* → `YL_FLYERS_9_12` (`T2_BASIC_POS_TENSE`, `OFF_STRICT` 0% AI, `<= 30` words/hint).
   - *KET / Reading Explorer 1* → `TEEN_KET_RE1` (`T3_CLAUSE_COLLOCATION`, `ADULT_CONFIG_GUARDED`, `<= 40` words/hint).
   - *PET / Reading Explorer 2* → `TEEN_PET_RE2` (`T4_DISCOURSE_COHESION`, `ADULT_CONFIG_GUARDED`, `<= 48` words/hint).
   - *Reading Explorer 3–4* → `ACADEMIC_RE3_4` (`T5_RHETORICAL_EPISTEMIC`, `ADULT_CONFIG_GUARDED`, `<= 55` words/hint).

2. **Inspect the Real Page Image + Packed Metadata + Offline OCR:**
   - Verify 0-based vs 1-based page numbering (`ocr/page-008.json` = printed page `9` / `p009` in `reading-explorer-1/v7`).
   - Strip OCR artifacts (glued footnote superscripts `signal2` → `signal`, em-dashes `things—such`).
   - Emit multi-line sentences and wrapped phrases as disjoint line-strip arrays `regions: Rect[]` — never emit a single bounding box spanning multiple lines in a 2-column or photo-wrapped layout.
   - Populate `linkedRegions` (`clue`, `antecedent`, `footnote`, `chart-slot`, `cross-page-evidence`) so the web client draws `<svg>` tethers in `O(1)` with `0%` runtime OCR.

3. **Author `publicGuide` vs `privateReveal` Strictly Separated:**
   - Never place answer letters, `senseVi`, `evidenceQuoteExact`, or active `Word Forms` derivatives inside `publicGuide`.
   - Choose the exact `taskArchetype` matching the printed page mechanic:
     - Same-POS word banks (*PET Part 5*, *RE* adjectives) MUST use `slotDiscriminator: "COLLOCATION_PREPOSITION"` or `"SHADE_OF_MEANING"`, never a generic POS hint.
     - *PET Part 2* profile matching MUST list all 3 mandatory criteria (`C1 ∧ C2 ∧ C3`) and identify which criterion eliminates the near-miss trap text.
     - *PET Part 4* & *RE 3–4* gapped text MUST specify BOTH `backwardCohesionCueVi` and `forwardCohesionCueVi`.
     - Open cloze (*Flyers/KET/PET*) MUST list all Cambridge-accepted functional synonyms in `acceptedVariants`.

4. **Author Linear L1 Interference Rules (`Negative-Before-Positive`):**
   - Keep regexes `<= 120` chars with zero nested quantifiers, lookarounds, or backreferences (`NonBacktracking`-compatible).
   - Test each L1 regex against at least 3 valid English sentences (including noun phrases like `make contact with`) to guarantee zero false positives.

5. **Run Deterministic Verification & Hand Off to Clean-Room Reviewers:**
   - Run `.\.venv\Scripts\python.exe .agents/skills/pedagogy-independent-reviewer/scripts/verify_pedagogy_review.py --spatial <spatial.json> --unit <unit.pedagogy.json>`
   - Fix all `P1..P10` errors before invoking `pedagogy-independent-reviewer` in fresh subagent contexts.
