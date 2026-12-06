# Book Profiles, Task Archetypes & Vietnamese L1 Authoring Reference

## 1. Metalanguage Forbidden Dictionary (`Critic Gate P10`)

- **`T0_SENSORY_CONCRETE` (*Starters*, 6–8yo):**
  - **Forbidden Vietnamese terms:** `chủ ngữ`, `vị ngữ`, `tân ngữ`, `động từ`, `danh từ`, `tính từ`, `trạng từ`, `giới từ`, `mạo từ`, `mệnh đề`, `thì hiện tại`, `thì quá khứ`, `phân từ`, `tiền ngữ`, `ngoại động từ`, `nội động từ`, `paraphrase`, `collocation`.
  - **Style:** Point directly to colors, counts, clothing, actions, and sounds (`"Nhìn bạn đội mũ đỏ cạnh cái bàn nhé!"`).
- **`T1_FUNCTIONAL_LABELS` (*Movers*, 8–10yo):**
  - **Forbidden Vietnamese terms:** `tân ngữ`, `mệnh đề`, `ngoại động từ`, `nội động từ`, `tính từ vị ngữ`, `phân từ`, `đại từ quan hệ`, `tiền ngữ`, `paraphrase`, `collocation`, `ẩn dụ tu từ`.
  - **Allowed functional phrases:** `"từ chỉ hành động"`, `"từ chỉ người/đồ vật"`, `"chuyện đã qua (thêm -ed)"`, `"đang làm ngay lúc này (is/are + -ing)"`.
- **`T2_BASIC_POS_TENSE` (*Flyers*, 9–12yo):**
  - **Forbidden Vietnamese terms:** `ngoại động từ`, `nội động từ`, `tính từ vị ngữ`, `mệnh đề quan hệ rút gọn`, `tiền ngữ`, `ẩn dụ tu từ`, `rào đón nhận thức`.
  - **Allowed:** `danh từ`, `động từ`, `tính từ`, `trạng từ`, `giới từ`, `số ít`, `số nhiều`.

## 2. Book-Family Special Scenarios

### A. Cambridge YLE (*Starters, Movers, Flyers*)
- **AI Policy:** `OFF_STRICT` (`0%` external LLM calls at runtime). Every control on YLE pages must be `tier: "scripted"`.
- **Picture-Heavy Tasks (`VISUAL_HOTSPOT_MATCH`, `PICTURE_SCENE_VERIFICATION`):**
  - Distinguish twin distractors in the illustration (e.g., two boys with blond hair: one carrying a towel vs one sitting under an umbrella).
  - For Listening Part 1/5, anchor `audioClip: { trackId, startSec, endSec }` to the exact dialogue turn where the target person/color is confirmed after the distractor reversal.
- **Dialogue Insertion (`DIALOGUE_ADJACENCY_COMPLETION` in *Movers/Flyers*):**
  - Always check **both** the line before the gap AND the line after the gap (`nextTurnEcho`), because Cambridge Flyers Part 3 often plants an answer that fits the question above but contradicts the reaction below!

### B. Cambridge Main Suite (*KET & PET*)
- **Short Texts (`SHORT_FUNCTIONAL_TEXT_GIST` — Part 1):** Focus hints on sender→receiver roles and modal/time conditions (`must`, `unless`, `no later than`, `free for under-12s`).
- **Multi-Criteria Matching (`MULTI_CRITERIA_PROFILE_MATCH` — PET Part 2):** Break each person's profile into 3 atomic conditions `C1`, `C2`, `C3`. Explain why the distractor text satisfies 2 conditions yet fails the 3rd.
- **Gapped Text (`COHESIVE_GAPPED_TEXT` — PET Part 4):** Require bidirectional cohesion cues (`backwardCohesionCueVi` for pronouns/linkers like `Instead`, `This discovery`, `Such`, AND `forwardCohesionCueVi` for the sentence immediately following the gap).
- **Guided Writing (`AUDIO_VIDEO_PIVOT_AND_WRITING`):** Populate `writingHudSpec` (`minWords: 25` for KET note, `35` for KET story, `100` for PET email/article/story, plus exact `contentPointsVi[]`).

### C. National Geographic *Reading Explorer* (4 Levels)
- **Skimming & Structure:** Mark title, subheadings, captions, and paragraph topic sentences in `skimRegions` on the spatial page file so the 20s Skim Spotlight works deterministically.
- **Academic Inference & Epistemic Stance (*RE 2–4*):** Highlight hedging markers (`may`, `might`, `suggest`, `claim`, `appear to`) when `skillTag === "FACT_VS_THEORY_OPINION"` or `"AUTHOR_ATTITUDE_TONE"`.
- **Word Parts & Collocations (*Vocab Practice*):** Mask `wordFamilyNote` and `lockedDerivativeForms` whenever an exercise on the unit tests suffix derivation (`-ance/-ence`, `-tion`, `-ive`).

## 3. High-Frequency Vietnamese L1 Interference Patterns to Encode

1. **Missing Copula before Adjectives:** `*Dolphins very intelligent` → require `am/is/are` before `(very|quite|so) + Adj`.
2. **Predicative-Only Adjectives before Nouns:** `*alike animals`, `*afraid boy` → `alike` / `asleep` / `afraid` stand after linking verbs.
3. **Redundant Prepositions Calqued from Vietnamese:** `*discuss about`, `*contact with (verb)` (careful: allow noun phrase `make/have contact with`!), `*marry with`, `*enter into the room`.
4. **Dropped Prepositions:** `*communicate each other` (`with`), `*listen music` (`to`), `*depend the weather` (`on`).
5. **Paired Conjunction Double-Marking (`Vì... nên...` / `Mặc dù... nhưng...`):** `*Because..., so...` and `*Although..., but...`.
