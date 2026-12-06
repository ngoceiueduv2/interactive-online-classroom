import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  buildSpatialLearningHistory,
  computeVoronoiHitRect,
  evaluateBehavioralSentinel,
  evaluateSpoilerShield,
  type SpatialPageFields,
  type TutorControl,
} from "../../src/engine/spatialTutorEngine.ts";

const here = dirname(fileURLToPath(import.meta.url));
const unit1AFields = JSON.parse(
  readFileSync(
    resolve(here, "../../spatial-pages/unit-1A.fields.json"),
    "utf-8",
  ),
) as Record<string, SpatialPageFields>;

void test("5-Zone Anti-Spoiler Shield blocks unsubmitted options/derivatives and unlocks post-check", () => {
  const optionCtrl: TutorControl = {
    controlId: "p010-w-opt1b-locked",
    kind: "word",
    label: "Option 1b",
    regions: [{ x: 0.25, y: 0.18, width: 0.3, height: 0.015 }],
    relatedFieldIds: ["p010-a-01"],
    protectionZone: "CHOICE_OPTION",
    tier: "ai1",
  };

  const wordBankCtrl: TutorControl = {
    controlId: "p012-w-bank-assist",
    kind: "word",
    label: "assist",
    regions: [{ x: 0.24, y: 0.82, width: 0.06, height: 0.012 }],
    relatedFieldIds: ["p012-c-01", "p012-c-02", "p012-c-03"],
    protectionZone: "WORD_BANK",
    tier: "scripted",
  };

  const before = evaluateSpoilerShield(optionCtrl, new Set());
  assert.equal(before.blockedChoiceOrStem, true);
  assert.ok(before.shieldBannerVi?.includes("Zone 1"));

  const after = evaluateSpoilerShield(optionCtrl, new Set(["p010-a-01"]));
  assert.equal(after.blockedChoiceOrStem, false);
  assert.equal(after.isSubmitted, true);
  assert.equal(after.shieldBannerVi, null);

  const partial = evaluateSpoilerShield(
    wordBankCtrl,
    new Set(["p012-c-01", "p012-c-02"]),
  );
  assert.equal(partial.maskWordFamilyDerivatives, true);

  const complete = evaluateSpoilerShield(
    wordBankCtrl,
    new Set(["p012-c-01", "p012-c-02", "p012-c-03"]),
  );
  assert.equal(complete.maskWordFamilyDerivatives, false);
});

void test("Voronoi-clamped hit padding expands targets without crossing adjacent line midpoints", () => {
  const line1 = { x: 0.12, y: 0.2, width: 0.35, height: 0.01 };
  const line2 = { x: 0.12, y: 0.212, width: 0.35, height: 0.01 };
  const hit1 = computeVoronoiHitRect(line1, [line1, line2], 0.004, 0.002);
  const hit2 = computeVoronoiHitRect(line2, [line1, line2], 0.004, 0.002);

  assert.ok(hit1.y + hit1.height <= hit2.y + 1e-9);
});

void test("Calibrated Behavioral Sentinel separates Incomplete, Paper-First Fast, Check-Spam, and Earnest Struggle", () => {
  const fields = [
    "p010-a-01",
    "p010-a-02",
    "p010-a-03",
    "p010-a-04",
    "p010-a-05",
  ];

  const incomplete = evaluateBehavioralSentinel({
    band: "TEEN_KET_RE1",
    exerciseFieldIds: fields,
    drafts: { "p010-a-01": "b", "p010-a-02": "b" },
    dwellSec: 25,
    secSinceLastWrongCheck: null,
    tentativeAccuracy: 0.4,
  });
  assert.equal(incomplete.kind, "INCOMPLETE_CHECK_INTERCEPT");
  assert.equal(incomplete.blockGrading, true);
  assert.equal(incomplete.missingFieldIds.length, 3);

  const paperFast = evaluateBehavioralSentinel({
    band: "TEEN_KET_RE1",
    exerciseFieldIds: fields,
    drafts: {
      "p010-a-01": "b",
      "p010-a-02": "b",
      "p010-a-03": "c",
      "p010-a-04": "a",
      "p010-a-05": "b",
    },
    dwellSec: 6,
    secSinceLastWrongCheck: null,
    tentativeAccuracy: 1.0,
  });
  assert.equal(paperFast.kind, "PAPER_FIRST_PRAISE");
  assert.equal(paperFast.blockGrading, false);
  assert.equal(paperFast.cooldownSec, 0);

  const checkSpam = evaluateBehavioralSentinel({
    band: "TEEN_KET_RE1",
    exerciseFieldIds: fields,
    drafts: {
      "p010-a-01": "a",
      "p010-a-02": "a",
      "p010-a-03": "c",
      "p010-a-04": "a",
      "p010-a-05": "b",
    },
    dwellSec: 20,
    secSinceLastWrongCheck: 3,
    tentativeAccuracy: 0.6,
  });
  assert.equal(checkSpam.kind, "CHECK_SPAM_COOLDOWN");
  assert.equal(checkSpam.blockGrading, true);
  assert.ok(checkSpam.cooldownSec >= 6);

  const struggle = evaluateBehavioralSentinel({
    band: "TEEN_KET_RE1",
    exerciseFieldIds: fields,
    drafts: {
      "p010-a-01": "a",
      "p010-a-02": "c",
      "p010-a-03": "c",
      "p010-a-04": "b",
      "p010-a-05": "b",
    },
    dwellSec: 45,
    secSinceLastWrongCheck: null,
    tentativeAccuracy: 0.4,
    firstWrongCoachControlId: "p010-coach-q1",
  });
  assert.equal(struggle.kind, "EARNEST_STRUGGLE_RESCUE");
  assert.equal(struggle.recommendedControlId, "p010-coach-q1");
});

void test("4-State Learning History separates drafted-unchecked from truly blank and groups trap clusters", () => {
  const summary = buildSpatialLearningHistory({
    pagesFields: unit1AFields,
    drafts: {
      "p010-a-01": "a",
      "p010-a-03": "c",
      "p010-b-01": "a, c",
    },
    grades: {
      "p010-a-01": {
        fieldId: "p010-a-01",
        correct: false,
        firstTryCorrect: false,
        usedHintBeforeCheck: false,
        studentValue: "a",
        trapType: "NEGATIVE_STEM_TRUE_DETAIL",
        skillTag: "GIST",
        noteVi: "Trap",
      },
      "p010-a-03": {
        fieldId: "p010-a-03",
        correct: true,
        firstTryCorrect: true,
        usedHintBeforeCheck: false,
        studentValue: "c",
        trapType: "CORRECT",
        skillTag: "DETAIL_PARAPHRASE",
        noteVi: "OK",
      },
    },
    fieldToCoachControl: {
      "p010-a-01": { pageId: "p010", controlId: "p010-coach-q1" },
    },
  });

  assert.equal(summary.masteredIndependent.length, 1);
  assert.ok(summary.draftedUnchecked.some((d) => d.fieldId === "p010-b-01"));
  assert.equal(summary.trapClusters[0].clusterKey, "NEGATIVE_STEM_TRUE_DETAIL");
  assert.equal(summary.topActions[0].controlId, "p010-coach-q1");
});
