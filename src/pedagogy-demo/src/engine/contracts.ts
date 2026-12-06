export type GearBlueprintTier =
  "GEAR_1_INSTANT_FLOW" | "GEAR_2_GUIDED_DISCOVERY";

export type RuntimeGear =
  | "GEAR_1_INSTANT_FLOW"
  | "GEAR_2_GUIDED_DISCOVERY"
  | "GEAR_3A_EPISODIC_RECALL"
  | "GEAR_3B_MNEMONIC_LOCK"
  | "GUARD_LOCKED_BLANK";

export type ReadingSkillType =
  | "GIST"
  | "DETAIL_PARAPHRASE"
  | "REFERENCE_PRONOUN"
  | "VOCAB_IN_CONTEXT"
  | "INFERENCE"
  | "PURPOSE";

export type ChoiceTrapType =
  | "CORRECT"
  | "LEXICAL_TRAP_EXACT_WORDS"
  | "OPPOSITE_MEANING"
  | "TOO_BROAD_OR_NARROW"
  | "NOT_MENTIONED"
  | "WRONG_PARAGRAPH_MIX"
  | "NEGATIVE_STEM_TRUE_DETAIL"
  | "ANTECEDENT_ROLE_CONFUSION";

export type TutorDecisionMode =
  | "SCRIPT_DETERMINISTIC"
  | "AI_COMPREHEND_NOVEL_INPUT"
  | "AI_GENERATE_NOVEL_CONTENT";

export type MasteryLevel = 0 | 1 | 2 | 3;

export interface QuickGuessOption {
  label: string;
  isCorrect: boolean;
  bridgeFeedbackVi?: string;
}

export interface PolarityOption {
  label: string;
  isCorrect: boolean;
}

export interface PriorEncounter {
  unitCode: string;
  episodicStoryCueVi: string;
  gentleRescueHintVi: string;
}

export interface L1InterferenceRule {
  pattern: string;
  diagnosticVi: string;
  correctionExampleEn: string;
}

export interface LexicalTutorNotes {
  pedagogyNoteVi?: string;
  parallelExampleSeed?: string;
  l1InterferenceRules?: L1InterferenceRule[];
  knownMisconceptions?: {
    triggerKeyword: string;
    bridgeVi: string;
  }[];
}

export interface LexicalBlueprintItem {
  lemma: string;
  surfaceForm: string;
  inflections?: string[];
  paragraph: string;
  cefr?: string;
  gearTier: GearBlueprintTier;
  isTargetVocab: boolean;
  reasonForInstantFlow?: string;
  clueQuoteExact?: string;
  discoveryQuestionVi?: string;
  acceptedFreeGuessKeywords?: string[];
  quickGuessOptions?: QuickGuessOption[];
  seriousnessFallbackHintVi?: string;
  simpleEnglish: string;
  imageryCueVi: string;
  senseVi: string;
  wordFamilyNote?: string;
  mnemonicReclickVi?: string;
  reclickPolarityQuestionVi?: string;
  reclickPolarityOptions?: PolarityOption[];
  priorEncounters?: PriorEncounter[];
  tutorNotes?: LexicalTutorNotes;
}

export interface ChoiceTrapDetail {
  trapType: ChoiceTrapType;
  coachingVi?: string;
  explanationVi?: string;
}

export interface AiRemediationSpec {
  targetTrapType: Exclude<ChoiceTrapType, "CORRECT">;
  parallelTopicSeed: string;
  optionCount: 2 | 3;
  lexicalCeiling: "A1" | "A2" | "B1";
  forbiddenSourceTokens: string[];
  requireEvidenceQuote: boolean;
}

export interface QuestionTutorNotes {
  bookSkillLinkVi: string;
  step2DeterministicRescueVi: string;
  aiRemediationSpec: AiRemediationSpec;
}

export interface QuestionDiagnostic {
  questionId: string;
  pageNumber: number;
  promptEn: string;
  options: Record<string, string>;
  skillType: ReadingSkillType;
  evidenceParagraph: string;
  evidenceQuoteExact: string;
  paraphraseMapping: {
    inQuestion: string;
    inPassage: string;
  };
  socraticStep1Vi: string;
  tutorNotes?: QuestionTutorNotes;
  choiceTraps: Record<string, ChoiceTrapDetail>;
}

export interface VocabPracticeTutorNotes {
  bookSectionLinkVi: string;
  l1OrTrapHintVi: string;
  parallelExampleSeed: string;
}

export interface VocabPracticeGuide {
  itemId: string;
  pageNumber?: number;
  taskTypeLabel?: string;
  sentenceWithBlankEn: string;
  wordBank: string[];
  targetLemma: string;
  grammarSlotHintVi: string;
  meaningBridgeVi: string;
  explanationAfterCheckVi?: string;
  tutorNotes?: VocabPracticeTutorNotes;
}

export interface CrossUnitLink {
  triggerTarget: string;
  linkedPriorUnit: string | null;
  skillTag: ReadingSkillType;
  trapTrigger?: ChoiceTrapType;
  proactiveTipVi: string;
}

export interface MicroDrillOption {
  id: string;
  label: string;
  isCorrect: boolean;
  feedbackVi: string;
}

export interface MicroDrillActivity {
  promptVi: string;
  excerptEn?: string;
  options: MicroDrillOption[];
}

export interface GoldenCandidate {
  lemmaOrSkill: string;
  kind?: "vocab" | "skill";
  futureUnitsCount?: number;
  transferMiniPromptVi: string;
  sentenceFrameHintEn?: string;
  sampleModelAnswerEn?: string;
  acceptedWordForms?: string[];
  acceptedCollocationPatterns?: string[];
  microDrill?: MicroDrillActivity;
}

export interface ParagraphCheckpoint {
  afterParagraph: string;
  maxDurationSec: number;
  imaginationPromptVi: string;
  expectedCoreIdea: string;
  quickMentalSnapshots?: {
    label: string;
    isCore: boolean;
    feedbackVi: string;
  }[];
}

export interface VideoExcerptActivity {
  quoteEn: string;
  focusWords: string[];
  checkQuestionVi: string;
  options: MicroDrillOption[];
}

export interface UnitTutorDirectives {
  bookSkillFocus: string;
  passageStructureNote: string;
  aiSystemGuardNote: string;
  deterministicRulesSummaryVi: string[];
}

export interface PedagogyPack {
  schemaVersion: "1.0.0";
  bookId: string;
  unitCode: string;
  unitTitle: string;
  cefrTarget: string;
  unitTutorDirectives?: UnitTutorDirectives;
  sourceMedia?: {
    bookPages: number[];
    openingPhotoPage?: number;
    audioFile: string;
    videoFile?: string | null;
    videoTitle?: string | null;
    videoExcerpt?: VideoExcerptActivity | null;
  };
  passage: {
    title: string;
    subtitle?: string;
    paragraphs: {
      id: string;
      heading?: string;
      pageNumber?: number;
      text: string;
    }[];
    footnotes?: {
      term: string;
      glossEn: string;
    }[];
  };
  passageMentalHooks: {
    openingImagePrompt: {
      pageNumber: number;
      imageCaptionEn?: string;
      observationCueVi: string;
      predictionQuestionVi: string;
      quickHypotheses: string[];
      followUpValidationVi?: string;
    };
    paragraphCheckpoints: ParagraphCheckpoint[];
  };
  lexicalBlueprint: LexicalBlueprintItem[];
  questionDiagnostics: QuestionDiagnostic[];
  vocabPracticeGuides: VocabPracticeGuide[];
  crossUnitLinks: CrossUnitLink[];
  endOfLessonGoldenCandidates: GoldenCandidate[];
}

export interface CumulativeUnitEntry {
  unitCode: string;
  unitNumber: number;
  unitTheme: string;
  openerPage?: number;
  readingTitle: string;
  readingSkill: string;
  bookPages: number[];
  passagePages?: number[];
  audioFile: string;
  videoTitle: string | null;
  videoFile: string | null;
  videoPages: number[];
  targetVocabulary: {
    lemma: string;
    cefr: string;
    futureUnits: string[];
    futureCount: number;
  }[];
  episodicRecallTriggers: {
    lemma: string;
    firstTaughtIn: string;
  }[];
}

export interface BookCumulativeIndex {
  schemaVersion: string;
  bookId: string;
  bookTitle: string;
  isbn: string;
  totalPages: number;
  totalReadings: number;
  totalTargetWords: number;
  units: CumulativeUnitEntry[];
}

export interface StudentLexicalMemoryRow {
  studentId: string;
  lemma: string;
  senseVi: string;
  firstSeenUnit: string;
  lastSeenUnit: string;
  totalClicks: number;
  sessionClicks: number;
  discoveryAttempts: number;
  discoveryHits: number;
  masteryLevel: MasteryLevel;
  reviewStreak?: number;
  sessionRegressed?: boolean;
  meaningViewedInSession?: boolean;
  teacherPinned?: boolean;
  lastRescueUnit?: string;
  nextReviewAt: string;
  lastSampleSentenceEn?: string;
  lastProductionStatus?: "verified" | "pending_teacher";
}

export interface StudentSkillProfileRow {
  studentId: string;
  skillType: ReadingSkillType;
  attempts: number;
  correctFirstTry: number;
  trapHits: number;
  remediationAttempts?: number;
  remediationHits?: number;
  recentTrapTypes: ChoiceTrapType[];
}

export interface QuestionFirstAttemptRecord {
  questionId: string;
  firstOutcome: "correct" | "incorrect" | "aided";
  firstChoice?: string;
  firstTrapType?: ChoiceTrapType;
}

export interface TelemetryCounters {
  auditorLookups: number;
  tutorEngineDecisions: number;
  deterministicL1Catches: number;
  semanticAiCalls: number;
  ai1ComprehensionCalls: number;
  ai2GenerationCalls: number;
  downshiftedByFrictionBudget: number;
  lastLatencyMs: number;
  lastTierUsed: "AUDITOR_TUTOR" | "SEMANTIC_AI";
  lastDecisionMode: TutorDecisionMode;
}

export interface SpatialTeacherPinRecord {
  id: string;
  pageId: string;
  label: string;
  studentNote?: string;
}

export interface LearnerSnapshot {
  studentId: string;
  personaId: "new-1a" | "continuing-1b" | "journey-4a";
  personaLabelVi: string;
  lexicalMemory: Record<string, StudentLexicalMemoryRow>;
  skillProfile: Partial<Record<ReadingSkillType, StudentSkillProfileRow>>;
  attemptedQuestionIds?: string[];
  aidedQuestionIds?: string[];
  questionFirstAttempts?: Record<string, QuestionFirstAttemptRecord>;
  spatialTeacherPins?: SpatialTeacherPinRecord[];
  telemetry: TelemetryCounters;
}
