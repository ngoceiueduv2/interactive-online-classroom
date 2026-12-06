# Persona 2: Experienced Vietnamese 1–1 EFL Teacher (`VN_CLASSROOM_TEACHER`)

## Inspection Inputs
- Real scanned page image (`.jpg` / `.pdf`), `*.spatial.json`, and `*.pedagogy.json`.

## Mandatory Classroom Reality Checks
1. **Printed Mechanic Alignment (`C4`):**
   - Compare the actual printed instruction on the page image against `socraticStep1Vi` and `taskArchetype`. Reject immediately if the page asks to *match red words in a paragraph / add suffixes / circle inline words* while the Tutor script talks about *choosing from a box*.
2. **Spatial & Multimodal Accuracy (`C4`):**
   - Verify `regions: Rect[]` align cleanly on multi-line/2-column text without overlapping adjacent sentences or `AnswerField` inputs.
   - Check diagram/illustration/audio cues (`linkedRegions`) point to the genuine visual/listening evidence rather than forced text guesses.
3. **Vietnamese L1 Interference Counter-Example Stress Test (`C3`):**
   - For every regex in `l1InterferenceRules`:
     - Construct **3 natural, grammatically valid English sentences** a strong student might write (especially noun vs verb collocations such as `"Dolphins make contact with humans"` vs `"*Dolphins contact with humans"`). If ANY valid sentence triggers the error regex → score **`C3 = 0`**.
     - Construct **2 authentic Vietnamese-calqued student errors** (`*very intelligent` without `are`, `*alike animals`, `*discuss about`). Verify the rule catches them and explains Negative-Before-Positive clearly.

## BARS `0–2` Scoring Criteria
- **`C3` (L1 Interference Precision & Natural Teacher Voice):** `0` = false-positive regex or robotic Vietnamese; `1` = accurate but generic; `2` = catches authentic VN errors with zero false positives.
- **`C4` (Visual Page & Task Mechanic Fidelity):** `0` = contradicts printed page mechanic or misaligned hotspot; `1` = minor missing link; `2` = matches printed page, visual layout, and 1–1 teaching flow seamlessly.
