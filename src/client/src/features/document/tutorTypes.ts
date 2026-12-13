export type TutorEntry = {
  id: string;
  label: string;
  guideVi: string;
  exampleEn: string;
};

export type TutorPage = {
  goalVi: string;
  readingEn: string;
  vocabulary: TutorEntry[];
  grammar: TutorEntry[];
};

export type TutorProvider = {
  mode: "authored" | "browser" | "server";
  models: string[];
};

export type TutorContext = {
  page?: TutorPage | null;
  skills: Record<string, string>;
  provider: TutorProvider;
  reading?: {
    unit: string;
    reading: string;
    sources: { pageId: string; text: string }[];
  } | null;
};

export type StudyAnswer = {
  fieldId: string;
  values: string[];
  criteria?: { label: string; points: number }[] | null;
};

export type StudyReview = { revision: number; answers: StudyAnswer[] };
export type TutorExerciseHelp = {
  skill: string;
  hintVi?: string | null;
  explanationVi?: string | null;
  transfer?: {
    question: string;
    options: string[];
  } | null;
};

export type StudyHistoryRow = {
  skill?: string | null;
  questionId?: string | null;
  pageId: string;
  exerciseId: string;
  checks: number;
  complete: number;
  independentCorrect: number;
  independentTotal: number;
  assistedCorrect: number;
  assistedTotal: number;
  transferCorrect: number;
  transferTotal: number;
};

export type StudyHistory = { period: string; exercises: StudyHistoryRow[] };
export type StudyCard = {
  id: string;
  pageId: string;
  note: string;
  example: string;
  step: number;
  dueAt: string;
};

export type TutorPrompt = { instruction: string; context: string };
export type TutorReply = {
  replyVi: string;
  exampleEn: string;
  nextStepVi: string;
  takeaway: string;
};

export type TutorRequest = {
  prompt?: TutorPrompt | null;
  reply?: TutorReply | null;
};

export type PublicWordSupport = {
  controlId: string;
  surfaceForm: string;
  lemma: string;
  partOfSpeech?: string | null;
  phonetic?: string | null;
  meaningEn: string;
  exampleEn: string;
  hasVietnamese: boolean;
};

export type PageReadingSupport = {
  vietnameseDelaySeconds: number;
  defaultLexicalLevel?: number;
  words: PublicWordSupport[];
};

export type WordVietnameseReveal = {
  controlId: string;
  meaningVi: string;
  noteVi?: string | null;
};

export type ReadingLookupHistoryRow = {
  pageId: string;
  controlId: string;
  kind: "word" | "sentence";
  targetRef: string;
  label: string;
  openCount: number;
  audioReplayCount: number;
  viRevealCount: number;
  lastDwellMs: number;
  lastOpenedAt: string;
};

export type StudyMethods = {
  CanRevealStudyAnswers: [
    args: [pageId: string, exerciseId: string],
    result: boolean,
  ];
  ReadTutorContext: [args: [pageId: string], result: TutorContext];
  ReadTutorExercise: [
    args: [pageId: string, exerciseId: string, review: boolean],
    result: TutorExerciseHelp | null,
  ];
  RevealStudyAnswers: [
    args: [pageId: string, exerciseId: string],
    result: StudyReview | null,
  ];
  CheckTutorTransfer: [
    args: [pageId: string, exerciseId: string, choice: number],
    result: { correct: boolean; whyVi: string } | null,
  ];
  ReadStudyHistory: [args: [month: string | null], result: StudyHistory];
  ReadStudyCards: [args: [], result: StudyCard[]];
  SaveStudyCard: [
    args: [pageId: string, note: string, example: string],
    result: void,
  ];
  RateStudyCard: [args: [id: string, remembered: boolean], result: void];
  PrepareTutor: [
    args: [pageId: string, scenario: string, target: string | null],
    result: TutorRequest,
  ];
  ReadPageReadingSupport: [args: [pageId: string], result: PageReadingSupport];
  RecordReadingLookup: [
    args: [pageId: string, controlId: string, audioReplay: boolean],
    result: void,
  ];
  RevealWordVietnamese: [
    args: [pageId: string, controlId: string, dwellMs: number],
    result: WordVietnameseReveal | null,
  ];
  ReadReadingLookupHistory: [args: [], result: ReadingLookupHistoryRow[]];
};
