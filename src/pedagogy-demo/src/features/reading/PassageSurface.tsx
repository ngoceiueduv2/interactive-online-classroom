import { useState, type ReactNode } from "react";
import type {
  LearnerSnapshot,
  LexicalBlueprintItem,
  PedagogyPack,
} from "../../engine/contracts.ts";
import type { WordClickResolution } from "../../engine/tutorEngine.ts";
import { AnchoredLexicalCard } from "./AnchoredLexicalCard.tsx";
import styles from "./PassageSurface.module.css";

interface PassageSurfaceProps {
  pack: PedagogyPack;
  activeResolution: WordClickResolution | null;
  activeAnchorParagraph: string | null;
  evidenceHighlight: { paragraphId: string; quote: string } | null;
  snapshot: LearnerSnapshot;
  expertMode: boolean;
  onWordClick: (
    item: LexicalBlueprintItem,
    clickedParagraphId: string,
    triggerEl: HTMLButtonElement,
  ) => void;
  onSnapshotChange: (next: LearnerSnapshot) => void;
  onCloseCard: () => void;
}

function splitParagraphIntoSentences(text: string): string[] {
  const matches = text.match(/[^.!?]+[.!?]+["”']?\s*|[^.!?]+$/g);
  if (!matches || matches.length === 0) return [text];
  return matches;
}

function renderTokensWithVocab(
  segmentText: string,
  paragraphId: string,
  vocabMap: Map<string, LexicalBlueprintItem>,
  footnoteMap: Map<string, { index: number; glossEn: string }>,
  activeLemma: string | null,
  onWordClick: (
    item: LexicalBlueprintItem,
    clickedParagraphId: string,
    triggerEl: HTMLButtonElement,
  ) => void,
  keyPrefix: string,
): ReactNode[] {
  const parts = segmentText.split(/([A-Za-z'-]+)/g);
  return parts.map((token, idx) => {
    const clean = token.toLowerCase().replace(/^'+|'+$/g, "");
    const matched = vocabMap.get(clean);
    const fnInfo = footnoteMap.get(clean);

    if (!matched) {
      if (fnInfo) {
        return (
          <span key={`${keyPrefix}-${idx}`}>
            {token}
            <sup
              className={styles.footnoteSup}
              title={`Chú thích ${fnInfo.index}: ${fnInfo.glossEn}`}
            >
              {fnInfo.index}
            </sup>
          </span>
        );
      }
      return <span key={`${keyPrefix}-${idx}`}>{token}</span>;
    }

    const isActive = activeLemma === matched.lemma.toLowerCase();
    return (
      <span key={`${keyPrefix}-${idx}`} className={styles.tokenWrap}>
        <button
          type="button"
          className={`${styles.vocabToken} ${matched.isTargetVocab ? styles.vocabTokenTarget : ""} ${isActive ? styles.vocabTokenActive : ""}`}
          onClick={(e) => onWordClick(matched, paragraphId, e.currentTarget)}
          data-testid={`word-${paragraphId}-${matched.lemma}`}
        >
          {token}
        </button>
        {fnInfo ? (
          <sup
            className={styles.footnoteSup}
            title={`Chú thích ${fnInfo.index}: ${fnInfo.glossEn}`}
          >
            {fnInfo.index}
          </sup>
        ) : null}
      </span>
    );
  });
}

function renderChunkWithHighlight(
  text: string,
  paragraphId: string,
  highlightQuote: string | null,
  highlightKind: "clue" | "evidence" | null,
  vocabMap: Map<string, LexicalBlueprintItem>,
  footnoteMap: Map<string, { index: number; glossEn: string }>,
  activeLemma: string | null,
  onWordClick: (
    item: LexicalBlueprintItem,
    clickedParagraphId: string,
    triggerEl: HTMLButtonElement,
  ) => void,
  keyPrefix: string,
): ReactNode {
  if (!highlightQuote || !highlightKind) {
    return renderTokensWithVocab(
      text,
      paragraphId,
      vocabMap,
      footnoteMap,
      activeLemma,
      onWordClick,
      keyPrefix,
    );
  }

  const pos = text.indexOf(highlightQuote);
  if (pos === -1) {
    return renderTokensWithVocab(
      text,
      paragraphId,
      vocabMap,
      footnoteMap,
      activeLemma,
      onWordClick,
      keyPrefix,
    );
  }

  const before = text.slice(0, pos);
  const middle = text.slice(pos, pos + highlightQuote.length);
  const after = text.slice(pos + highlightQuote.length);

  return (
    <>
      {renderTokensWithVocab(
        before,
        paragraphId,
        vocabMap,
        footnoteMap,
        activeLemma,
        onWordClick,
        `${keyPrefix}-pre`,
      )}
      <mark
        className={
          highlightKind === "clue"
            ? styles.clueHighlight
            : styles.evidenceHighlight
        }
        data-testid={
          highlightKind === "clue"
            ? "highlighted-clue-span"
            : "highlighted-evidence-span"
        }
      >
        {renderTokensWithVocab(
          middle,
          paragraphId,
          vocabMap,
          footnoteMap,
          activeLemma,
          onWordClick,
          `${keyPrefix}-mid`,
        )}
      </mark>
      {renderTokensWithVocab(
        after,
        paragraphId,
        vocabMap,
        footnoteMap,
        activeLemma,
        onWordClick,
        `${keyPrefix}-post`,
      )}
    </>
  );
}

export function PassageSurface({
  pack,
  activeResolution,
  activeAnchorParagraph,
  evidenceHighlight,
  snapshot,
  expertMode,
  onWordClick,
  onSnapshotChange,
  onCloseCard,
}: PassageSurfaceProps) {
  const [checkpointFeedback, setCheckpointFeedback] = useState<
    Record<string, string>
  >({});

  const vocabMap = new Map<string, LexicalBlueprintItem>();
  for (const item of pack.lexicalBlueprint) {
    vocabMap.set(item.surfaceForm.toLowerCase(), item);
    vocabMap.set(item.lemma.toLowerCase(), item);
    for (const form of item.inflections ?? []) {
      if (!vocabMap.has(form.toLowerCase())) {
        vocabMap.set(form.toLowerCase(), item);
      }
    }
  }

  const footnoteMap = new Map<string, { index: number; glossEn: string }>();
  for (const [idx, fn] of (pack.passage.footnotes ?? []).entries()) {
    const words = fn.term.toLowerCase().split(/\s+/);
    const headWord = words[words.length - 1];
    footnoteMap.set(headWord, { index: idx + 1, glossEn: fn.glossEn });
  }

  const activeLemma = activeResolution
    ? activeResolution.item.lemma.toLowerCase()
    : null;

  return (
    <article className={styles.passageSheet}>
      <header className={styles.titleRow}>
        <h2 className={styles.passageTitle}>{pack.passage.title}</h2>
        <span className={styles.subtitle}>
          {pack.passage.subtitle ?? `Unit ${pack.unitCode}`} · CEFR{" "}
          {pack.cefrTarget}
        </span>
      </header>

      <p className={styles.hintLegend}>
        💡 <strong>Mẹo đọc liền mạch:</strong> Bấm vào bất kỳ từ có gạch chân
        nào nếu em cần trợ giúp. Thẻ Gia sư sẽ mở ngay sau câu chứa manh mối để
        mắt em không bị rời khỏi dòng đang đọc!
      </p>

      {pack.passage.paragraphs.map((para) => {
        const isCardInPara =
          Boolean(activeResolution) && activeAnchorParagraph === para.id;
        const isClueInPara =
          isCardInPara && Boolean(activeResolution?.highlightedClueQuote);
        const isEvidenceInPara =
          evidenceHighlight && evidenceHighlight.paragraphId === para.id;

        const highlightQuote = isClueInPara
          ? activeResolution!.highlightedClueQuote
          : isEvidenceInPara
            ? evidenceHighlight.quote
            : null;
        const highlightKind = isClueInPara
          ? "clue"
          : isEvidenceInPara
            ? "evidence"
            : null;

        const sentences = splitParagraphIntoSentences(para.text);
        let splitAfterSentenceIdx = sentences.length - 1;

        if (isCardInPara && activeResolution) {
          const sfLow = activeResolution.item.surfaceForm.toLowerCase();
          const lemmaLow = activeResolution.item.lemma.toLowerCase();
          const clue = activeResolution.highlightedClueQuote;

          let wordSentIdx = sentences.findIndex((s) => {
            const low = s.toLowerCase();
            return low.includes(sfLow) || low.includes(lemmaLow);
          });
          if (wordSentIdx < 0) wordSentIdx = 0;

          let clueSentIdx = wordSentIdx;
          if (clue) {
            const foundClueSent = sentences.findIndex((s) => s.includes(clue));
            if (foundClueSent >= 0) {
              clueSentIdx = foundClueSent;
            } else if (para.text.includes(clue)) {
              // Clue spans across two adjacent sentences -> anchor after the sentence where clue ends!
              const clueEndOffset = para.text.indexOf(clue) + clue.length;
              let runningLen = 0;
              for (let sIdx = 0; sIdx < sentences.length; sIdx++) {
                runningLen += sentences[sIdx].length;
                if (runningLen >= clueEndOffset) {
                  clueSentIdx = sIdx;
                  break;
                }
              }
            }
          }
          splitAfterSentenceIdx = Math.max(wordSentIdx, clueSentIdx);
        }

        const upperChunk = isCardInPara
          ? sentences.slice(0, splitAfterSentenceIdx + 1).join("")
          : para.text;
        const lowerChunk = isCardInPara
          ? sentences.slice(splitAfterSentenceIdx + 1).join("")
          : "";

        const checkpoint = pack.passageMentalHooks.paragraphCheckpoints.find(
          (cp) => cp.afterParagraph === para.id,
        );

        return (
          <div
            key={para.id}
            id={`passage-para-${para.id}`}
            className={styles.paragraphBlock}
          >
            {para.heading ? (
              <h3 className={styles.paragraphHeading}>{para.heading}</h3>
            ) : null}

            <p className={styles.paragraphText}>
              <span className={styles.paraBadge}>{para.id}</span>
              {renderChunkWithHighlight(
                upperChunk,
                para.id,
                highlightQuote,
                highlightKind,
                vocabMap,
                footnoteMap,
                activeLemma,
                onWordClick,
                `p-${para.id}-up`,
              )}
            </p>

            {isCardInPara && activeResolution ? (
              <AnchoredLexicalCard
                pack={pack}
                resolution={activeResolution}
                snapshot={snapshot}
                expertMode={expertMode}
                onSnapshotChange={onSnapshotChange}
                onClose={onCloseCard}
              />
            ) : null}

            {lowerChunk.trim().length > 0 ? (
              <p className={styles.paragraphTextContinuation}>
                {renderChunkWithHighlight(
                  lowerChunk,
                  para.id,
                  highlightQuote,
                  highlightKind,
                  vocabMap,
                  footnoteMap,
                  activeLemma,
                  onWordClick,
                  `p-${para.id}-low`,
                )}
              </p>
            ) : null}

            {checkpoint ? (
              <section
                className={styles.checkpointBox}
                aria-label={`Điểm dừng dựng phim sau đoạn ${para.id}`}
                data-testid={`checkpoint-${para.id}`}
              >
                <div className={styles.checkpointHeader}>
                  <span>🎬 DỪNG 5 GIÂY HÌNH DUNG MẠCH CHUYỆN</span>
                  <span>⏱ Tối đa {checkpoint.maxDurationSec} giây</span>
                </div>
                <p className={styles.checkpointPrompt}>
                  {checkpoint.imaginationPromptVi}
                </p>
                {checkpoint.quickMentalSnapshots ? (
                  <div className={styles.snapshotRow}>
                    {checkpoint.quickMentalSnapshots.map((snap) => (
                      <button
                        key={snap.label}
                        type="button"
                        className={styles.snapshotBtn}
                        onClick={() =>
                          setCheckpointFeedback((prev) => ({
                            ...prev,
                            [para.id]: snap.feedbackVi,
                          }))
                        }
                      >
                        {snap.label}
                      </button>
                    ))}
                  </div>
                ) : null}
                {checkpointFeedback[para.id] ? (
                  <p className={styles.checkpointFeedback}>
                    {checkpointFeedback[para.id]}
                  </p>
                ) : null}
              </section>
            ) : null}
          </div>
        );
      })}

      {pack.passage.footnotes && pack.passage.footnotes.length > 0 ? (
        <footer className={styles.footnotes}>
          {pack.passage.footnotes.map((fn, index) => (
            <p key={fn.term} className={styles.footnoteItem}>
              <sup>{index + 1}</sup> <strong>{fn.term}:</strong> {fn.glossEn}
            </p>
          ))}
        </footer>
      ) : null}
    </article>
  );
}
