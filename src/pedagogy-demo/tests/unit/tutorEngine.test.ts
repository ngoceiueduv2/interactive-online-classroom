import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import type { PedagogyPack } from "../../src/engine/contracts.ts";
import {
  applyFrictionImpulse,
  createFrictionBudget,
} from "../../src/engine/frictionBudget.ts";
import {
  computeSpacedIntervalDays,
  confirmReceptiveRecallInMemory,
  createPersonaSnapshot,
  promoteActiveProductionInMemory,
  recordParallelRemediationAttemptInMemory,
  regressMasteryOnForgetInMemory,
  toggleTeacherPinInMemory,
} from "../../src/engine/learnerMemoryStore.ts";
import { runPedagogicalCriticGate } from "../../src/engine/pedagogyCritic.ts";
import {
  evaluateFreeTextWordGuess,
  evaluateTransferSentence,
  generateParallelPracticeItem,
} from "../../src/engine/semanticAiBridge.ts";
import {
  buildPreSessionWarmup,
  evaluateComprehensionSelection,
  evaluateQuickOptionGuess,
  resolveLexicalClick,
  selectGoldenReviewItems,
} from "../../src/engine/tutorEngine.ts";

const here = dirname(fileURLToPath(import.meta.url));
const packsDir = resolve(here, "../../pedagogy-packs");

function loadPack(code: string): PedagogyPack {
  const raw = readFileSync(
    resolve(packsDir, `unit-${code}.v1.pedagogy.json`),
    "utf-8",
  );
  return JSON.parse(raw) as PedagogyPack;
}

const pack1A = loadPack("1A");
const pack1B = loadPack("1B");
const pack4A = loadPack("4A");

void test("Critic Gate P1..P8 passes 100% on authored packs 1A, 1B, 4A and blocks quotes, spoilers, and unsafe regex/labels", () => {
  assert.equal(runPedagogicalCriticGate(pack1A).length, 0);
  assert.equal(runPedagogicalCriticGate(pack1B).length, 0);
  assert.equal(runPedagogicalCriticGate(pack4A).length, 0);

  const badQuotePack = structuredClone(pack1A);
  badQuotePack.lexicalBlueprint[0].clueQuoteExact = "nonexistent quote in text";
  const quoteIssues = runPedagogicalCriticGate(badQuotePack);
  assert.ok(quoteIssues.some((i) => i.rule === "SUBSTRING_EXACT_MATCH"));

  const spoilerPack = structuredClone(pack1A);
  spoilerPack.questionDiagnostics[0].socraticStep1Vi =
    "Gợi ý bước 1: Chọn B luôn em nhé!";
  const spoilerIssues = runPedagogicalCriticGate(spoilerPack);
  assert.ok(spoilerIssues.some((i) => i.rule === "SPOILER_LEAK"));

  const unsafeP8Pack = structuredClone(pack1A);
  unsafeP8Pack.lexicalBlueprint[0].tutorNotes = {
    l1InterferenceRules: [
      {
        pattern: "(a+)+",
        diagnosticVi: "ReDoS test",
        correctionExampleEn: "Dolphins are smart.",
      },
    ],
  };
  if (unsafeP8Pack.endOfLessonGoldenCandidates[0].microDrill) {
    unsafeP8Pack.endOfLessonGoldenCandidates[0].microDrill.options[0].label =
      "assist [Lộ nhãn đúng]";
  }
  const p8Issues = runPedagogicalCriticGate(unsafeP8Pack);
  assert.ok(
    p8Issues.filter((i) => i.rule === "REGEX_AND_DRILL_SAFETY").length >= 2,
  );
});

void test("Cognitive Friction Budget enforces paragraph deep-stop cap & 45s cooldown and re-opens after 45s", () => {
  const t0 = 1_000_000;
  const budget0 = createFrictionBudget("1A");
  const snap0 = createPersonaSnapshot("new-1a", t0);

  const methodItem = pack1A.lexicalBlueprint.find((x) => x.lemma === "method")!;
  const assistItem = pack1A.lexicalBlueprint.find((x) => x.lemma === "assist")!;
  const specialItem = pack1A.lexicalBlueprint.find(
    (x) => x.lemma === "special",
  )!;

  const res1 = resolveLexicalClick(pack1A, methodItem, budget0, snap0, t0);
  assert.equal(res1.gear, "GEAR_2_GUIDED_DISCOVERY");
  assert.equal(
    res1.highlightedClueQuote,
    "They both make plans for getting things they want",
  );

  // 2nd click in same Paragraph D (< 190 words -> cap 1) -> Downshifted to GEAR_1_INSTANT_FLOW
  const res2 = resolveLexicalClick(
    pack1A,
    assistItem,
    res1.nextBudget,
    res1.nextSnapshot,
    t0 + 8_000,
  );
  assert.equal(res2.gear, "GEAR_1_INSTANT_FLOW");
  assert.equal(res2.downshiftReason, "PARAGRAPH_CAP_REACHED");

  // Click in Paragraph B after only 15s -> Downshifted due to 45s cooldown
  const res3 = resolveLexicalClick(
    pack1A,
    specialItem,
    res2.nextBudget,
    res2.nextSnapshot,
    t0 + 15_000,
  );
  assert.equal(res3.gear, "GEAR_1_INSTANT_FLOW");
  assert.equal(res3.downshiftReason, "COOLDOWN_ACTIVE");

  // Click in Paragraph B after 46s -> Allowed GEAR_2_GUIDED_DISCOVERY!
  const communicateItem = pack1A.lexicalBlueprint.find(
    (x) => x.lemma === "communicate",
  )!;
  const res4 = resolveLexicalClick(
    pack1A,
    communicateItem,
    res3.nextBudget,
    res3.nextSnapshot,
    t0 + 46_000,
  );
  assert.equal(res4.gear, "GEAR_2_GUIDED_DISCOVERY");
});

void test("Escape-before-unlock preserves GEAR_2, unlocked re-click triggers GEAR_3B, Cross-Unit triggers GEAR_3A, and Locked Blank Guard works", () => {
  const t0 = 2_000_000;
  const budget0 = createFrictionBudget("1A");
  const snap0 = createPersonaSnapshot("new-1a", t0);
  const intelligentItem = pack1A.lexicalBlueprint.find(
    (x) => x.lemma === "intelligent",
  )!;

  // 1. Open GEAR_2 in Paragraph A, close immediately without answering -> meaningViewedInSession is false
  const firstClick = resolveLexicalClick(
    pack1A,
    intelligentItem,
    budget0,
    snap0,
    t0,
  );
  assert.equal(firstClick.gear, "GEAR_2_GUIDED_DISCOVERY");
  const retryAfterEscape = resolveLexicalClick(
    pack1A,
    intelligentItem,
    createFrictionBudget("1A"),
    firstClick.nextSnapshot,
    t0 + 50_000,
  );
  assert.equal(retryAfterEscape.gear, "GEAR_2_GUIDED_DISCOVERY");

  // 2. Answer to unlock meaning -> subsequent re-click in Paragraph C activates GEAR_3B_MNEMONIC_LOCK!
  const correctIdx = intelligentItem.quickGuessOptions!.findIndex(
    (o) => o.isCorrect,
  );
  const unlocked = evaluateQuickOptionGuess(
    intelligentItem,
    correctIdx,
    1800,
    false,
    retryAfterEscape.nextSnapshot,
    t0 + 52_000,
  );
  assert.equal(unlocked.unlockedMeaning, true);

  const secondClick = resolveLexicalClick(
    pack1A,
    intelligentItem,
    retryAfterEscape.nextBudget,
    unlocked.nextSnapshot,
    t0 + 95_000,
    { clickedParagraphId: "C" },
  );
  assert.equal(secondClick.gear, "GEAR_3B_MNEMONIC_LOCK");
  assert.equal(secondClick.pinnedToGoldenReview, true);

  // 3. Cross-unit encounter in Unit 4A -> GEAR_3A_EPISODIC_RECALL
  const snap4A = createPersonaSnapshot("journey-4a", t0);
  const intelligentIn4A = pack4A.lexicalBlueprint.find(
    (x) => x.lemma === "intelligent",
  )!;
  const crossUnitClick = resolveLexicalClick(
    pack4A,
    intelligentIn4A,
    createFrictionBudget("4A"),
    snap4A,
    t0,
  );
  assert.equal(crossUnitClick.gear, "GEAR_3A_EPISODIC_RECALL");
  assert.equal(crossUnitClick.priorEncounter?.unitCode, "1A");

  // 4. GUARD_LOCKED_BLANK blocks targetLemma of unsubmitted Vocab Practice when enforceBlankGuard=true
  const advantageItem = pack1A.lexicalBlueprint.find(
    (x) => x.lemma === "advantage",
  )!;
  const guarded = resolveLexicalClick(
    pack1A,
    advantageItem,
    createFrictionBudget("1A"),
    snap0,
    t0,
    { enforceBlankGuard: true, submittedVocabPracticeIds: [] },
  );
  assert.equal(guarded.gear, "GUARD_LOCKED_BLANK");
});

void test("Outcome-Asymmetric Seriousness Gate rewards fast strong readers (>=650ms) while nudging rushed wrong clicks", async () => {
  const t0 = 3_000_000;
  const snap0 = createPersonaSnapshot("new-1a", t0);
  const assistItem = pack1A.lexicalBlueprint.find((x) => x.lemma === "assist")!;
  const opened = resolveLexicalClick(
    pack1A,
    assistItem,
    createFrictionBudget("1A"),
    snap0,
    t0,
  );
  const rightIdx = assistItem.quickGuessOptions!.findIndex((o) => o.isCorrect);
  const wrongIdx = assistItem.quickGuessOptions!.findIndex((o) => !o.isCorrect);

  // 1. Sub-reflex click (< 650ms) even if right -> SERIOUSNESS_NUDGE
  const subReflex = evaluateQuickOptionGuess(
    assistItem,
    rightIdx,
    420,
    false,
    opened.nextSnapshot,
    t0,
  );
  assert.equal(subReflex.kind, "SERIOUSNESS_NUDGE");
  assert.equal(subReflex.unlockedMeaning, false);

  // 2. Fast strong reader (950ms >= 650ms) picking CORRECT -> immediate CORRECT_DISCOVERY with damped hit!
  const fastCorrect = evaluateQuickOptionGuess(
    assistItem,
    rightIdx,
    950,
    false,
    opened.nextSnapshot,
    t0,
  );
  assert.equal(fastCorrect.kind, "CORRECT_DISCOVERY");
  assert.equal(fastCorrect.unlockedMeaning, true);
  assert.equal(fastCorrect.confidenceDamped, true);
  assert.equal(fastCorrect.nextSnapshot.lexicalMemory.assist.discoveryHits, 0);

  // 3. Fast WRONG click (950ms < delibMinMs) -> SERIOUSNESS_NUDGE!
  const fastWrong = evaluateQuickOptionGuess(
    assistItem,
    wrongIdx,
    950,
    false,
    opened.nextSnapshot,
    t0,
  );
  assert.equal(fastWrong.kind, "SERIOUSNESS_NUDGE");

  // 4. Thoughtful WRONG click (2400ms) -> HYPERCORRECTION_UNLOCK!
  const thoughtfulWrong = evaluateQuickOptionGuess(
    assistItem,
    wrongIdx,
    2400,
    false,
    opened.nextSnapshot,
    t0,
  );
  assert.equal(thoughtfulWrong.kind, "HYPERCORRECTION_UNLOCK");
  assert.equal(thoughtfulWrong.unlockedMeaning, true);

  // 5. Negation reversal in free-text guess ("không giúp đỡ") -> deterministic BRIDGE_FROM_MISCONCEPTION
  const negated = await evaluateFreeTextWordGuess(
    assistItem,
    "không giúp đỡ",
    2500,
    false,
  );
  assert.equal(negated.decisionMode, "SCRIPT_DETERMINISTIC");
  assert.equal(negated.verdict, "BRIDGE_FROM_MISCONCEPTION");
});

void test("Auditor Deterministic L1 Rules, Telex Detector, and AI-2 Parallel Drill with Psychometric Separation", async () => {
  const contactItem = pack4A.lexicalBlueprint.find(
    (x) => x.lemma === "contact",
  )!;
  const contactGolden = pack4A.endOfLessonGoldenCandidates.find(
    (x) => x.lemmaOrSkill === "contact",
  )!;
  const powerfulItem = pack4A.lexicalBlueprint.find(
    (x) => x.lemma === "powerful",
  )!;
  const powerfulGolden = pack4A.endOfLessonGoldenCandidates.find(
    (x) => x.lemmaOrSkill === "powerful",
  )!;

  // 1. Vietnamese Telex accidental diacritics -> gentle non-punitive IME warning (0 AI)
  const imeRes = await evaluateTransferSentence(
    "contact",
    contactGolden.transferMiniPromptVi,
    "I usually contact my têacher by email.",
    { lexicalItem: contactItem, goldenCandidate: contactGolden },
  );
  assert.equal(imeRes.accepted, false);
  assert.equal(imeRes.isImeWarning, true);
  assert.equal(imeRes.decisionMode, "SCRIPT_DETERMINISTIC");

  // 2. Classic L1 trap '*contact with my teacher' -> caught BEFORE positive patterns in 1ms (0 AI)!
  const l1Contact = await evaluateTransferSentence(
    "contact",
    contactGolden.transferMiniPromptVi,
    "I usually contact with my teacher by email.",
    { lexicalItem: contactItem, goldenCandidate: contactGolden },
  );
  assert.equal(l1Contact.accepted, false);
  assert.equal(l1Contact.matchedL1Rule, true);
  assert.equal(l1Contact.decisionMode, "SCRIPT_DETERMINISTIC");

  // 3. Misspelling '*powerfull' -> caught by L1 rule BEFORE generic missing-word check!
  const l1Powerful = await evaluateTransferSentence(
    "powerful",
    powerfulGolden.transferMiniPromptVi,
    "Modern rockets have powerfull engines.",
    { lexicalItem: powerfulItem, goldenCandidate: powerfulGolden },
  );
  assert.equal(l1Powerful.accepted, false);
  assert.equal(l1Powerful.matchedL1Rule, true);

  // 4. Clean vetted collocation -> verified Mastery 3 deterministically (0 AI)!
  const cleanContact = await evaluateTransferSentence(
    "contact",
    contactGolden.transferMiniPromptVi,
    "I usually contact my teacher by email",
    { lexicalItem: contactItem, goldenCandidate: contactGolden },
  );
  assert.equal(cleanContact.accepted, true);
  assert.equal(cleanContact.productionStatus, "verified");
  assert.equal(cleanContact.decisionMode, "SCRIPT_DETERMINISTIC");

  // 5. AI-2 Parallel Practice generation + cache + psychometric separation from correctFirstTry
  const q3 = pack4A.questionDiagnostics.find(
    (q) => q.questionId === "4A-RC-Q3",
  )!;
  const parallel1 = await generateParallelPracticeItem(pack4A, {
    mode: "RC_PARALLEL",
    targetId: q3.questionId,
    trapOrSenseKey: "WRONG_PARAGRAPH_MIX",
    question: q3,
  });
  assert.equal(parallel1.decisionMode, "AI_GENERATE_NOVEL_CONTENT");
  assert.equal(parallel1.options.length, 3);
  assert.equal(parallel1.options.filter((o) => o.isCorrect).length, 1);

  const parallel2 = await generateParallelPracticeItem(pack4A, {
    mode: "RC_PARALLEL",
    targetId: q3.questionId,
    trapOrSenseKey: "WRONG_PARAGRAPH_MIX",
    question: q3,
  });
  assert.equal(parallel2.cached, true);

  let snap = createPersonaSnapshot("new-1a");
  snap = evaluateComprehensionSelection(q3, "B", snap).nextSnapshot;
  assert.equal(snap.skillProfile.DETAIL_PARAPHRASE?.correctFirstTry, 0);
  snap = recordParallelRemediationAttemptInMemory(
    snap,
    "DETAIL_PARAPHRASE",
    true,
  );
  assert.equal(snap.skillProfile.DETAIL_PARAPHRASE?.remediationHits, 1);
  assert.equal(snap.skillProfile.DETAIL_PARAPHRASE?.correctFirstTry, 0);
});

void test("Golden Review 4-Band U(x) assigns 1 Active Sentence + 2 Micro-Drills, FSRS locks regression to 1/session, and Teacher Pin boosts Warmup", () => {
  const t0 = 5_000_000;
  let snap = createPersonaSnapshot("new-1a", t0);
  let budget = createFrictionBudget("1A");

  // Click all 13 words in 1A, unlock 'assist' and re-click it -> Band 1
  for (const item of pack1A.lexicalBlueprint) {
    const res = resolveLexicalClick(pack1A, item, budget, snap, t0);
    budget = res.nextBudget;
    snap = res.nextSnapshot;
  }
  const assistItem = pack1A.lexicalBlueprint.find((x) => x.lemma === "assist")!;
  const assistUnlocked = evaluateQuickOptionGuess(
    assistItem,
    assistItem.quickGuessOptions!.findIndex((o) => o.isCorrect),
    2000,
    false,
    snap,
    t0 + 2_000,
  );
  snap = resolveLexicalClick(
    pack1A,
    assistItem,
    budget,
    assistUnlocked.nextSnapshot,
    t0 + 5_000,
  ).nextSnapshot;

  const golden = selectGoldenReviewItems(pack1A, snap, { INFERENCE: 1 });
  assert.equal(golden.length, 3);
  assert.equal(golden[0].candidate.lemmaOrSkill, "assist");
  assert.equal(golden[0].assignedTaskType, "ACTIVE_SENTENCE");
  assert.equal(golden[1].candidate.lemmaOrSkill, "INFERENCE");
  assert.equal(golden[1].assignedTaskType, "MICRO_DRILL");
  assert.equal(golden[2].assignedTaskType, "MICRO_DRILL");

  // 1-per-session regression lock + FSRS streak scaling up to 90d
  let mSnap = promoteActiveProductionInMemory(
    createPersonaSnapshot("new-1a", t0),
    "survive",
    "Camels survive in deserts.",
    t0,
  );
  assert.equal(mSnap.lexicalMemory.survive.masteryLevel, 3);
  assert.equal(mSnap.lexicalMemory.survive.reviewStreak ?? 0, 0);
  mSnap = regressMasteryOnForgetInMemory(mSnap, "survive", t0 + 1000, "4A");
  mSnap = regressMasteryOnForgetInMemory(mSnap, "survive", t0 + 2000, "4A");
  assert.equal(mSnap.lexicalMemory.survive.masteryLevel, 2);

  // Cross-session due warmup recall promotes streak and extends interval beyond 30d up to 90d
  mSnap = confirmReceptiveRecallInMemory(
    mSnap,
    "survive",
    t0 + 86_400_000,
    true,
  );
  mSnap = confirmReceptiveRecallInMemory(
    mSnap,
    "survive",
    t0 + 10 * 86_400_000,
    true,
  );
  assert.equal(mSnap.lexicalMemory.survive.masteryLevel, 3);
  assert.ok(
    computeSpacedIntervalDays(3, 2, 2, 0, 3) > 45 &&
      computeSpacedIntervalDays(3, 2, 2, 0, 4) <= 90,
  );

  // Teacher 1-1 live pin surfaces immediately at top of 45s Warmup
  let pinSnap = createPersonaSnapshot("continuing-1b", t0);
  pinSnap = toggleTeacherPinInMemory(
    pinSnap,
    "method",
    "phương pháp",
    "1A",
    t0,
  );
  const warmup = buildPreSessionWarmup(pinSnap, t0);
  assert.equal(warmup[0].lemma, "method");
  assert.equal(warmup[0].teacherPinned, true);
});

void test("Calibrated F(t) burst overload downshift triggers GEAR_1 when rapid lookups saturate Working Memory", () => {
  const t0 = 6_000_000;
  let burstBudget = createFrictionBudget("4A");
  const snap4A = createPersonaSnapshot("journey-4a", t0);
  // Rapidly click 5 GEAR_1 lookups 1s apart (5 * 0.28 = ~1.36 >= 1.35!)
  for (let i = 0; i < 5; i++) {
    burstBudget = applyFrictionImpulse(
      burstBudget,
      "GEAR_1_INSTANT_FLOW",
      "A",
      t0 + i * 500,
    );
  }
  const circleInB = pack4A.lexicalBlueprint.find((x) => x.lemma === "circle")!;
  const overloadedClick = resolveLexicalClick(
    pack4A,
    circleInB,
    burstBudget,
    snap4A,
    t0 + 2_500,
  );
  assert.equal(overloadedClick.gear, "GEAR_1_INSTANT_FLOW");
  assert.equal(overloadedClick.downshiftReason, "WORKING_MEMORY_OVERLOAD");
});
