import { useEffect, useState } from "react";
import type { TutorControl } from "./spatialReading";
import type { PublicWordSupport, WordVietnameseReveal } from "./tutorTypes";
import styles from "./reading.module.css";

type Props = {
  control: TutorControl;
  support?: PublicWordSupport;
  delaySeconds: number;
  language: "vi" | "en";
  hasParentSentence: boolean;
  onPlayWord: (slow: boolean) => void;
  onPlaySentence: () => void;
  onRevealVietnamese: (dwellMs: number) => Promise<WordVietnameseReveal | null>;
  onClose: () => void;
};

export function WordLookupPopover({
  control,
  support,
  delaySeconds,
  language,
  hasParentSentence,
  onPlayWord,
  onPlaySentence,
  onRevealVietnamese,
  onClose,
}: Props) {
  const [openedAt] = useState(() => Date.now());
  const [elapsedSec, setElapsedSec] = useState(0);
  const [revealing, setRevealing] = useState(false);
  const [vietnamese, setVietnamese] = useState<WordVietnameseReveal | null>(
    null,
  );
  const [revealError, setRevealError] = useState(false);

  // Isolated 1Hz timer inside this leaf component: zero parent/PDF re-renders.
  useEffect(() => {
    if (elapsedSec >= delaySeconds || vietnamese) return;
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - openedAt) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [delaySeconds, elapsedSec, openedAt, vietnamese]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const anchor = control.regions[0];
  const openAbove = anchor.y > 0.62;
  const clampedLeft = Math.min(0.56, Math.max(0.03, anchor.x - 0.04));
  const positionStyle = openAbove
    ? {
        left: `${(clampedLeft * 100).toFixed(2)}%`,
        bottom: `${((1 - anchor.y) * 100 + 1.2).toFixed(2)}%`,
      }
    : {
        left: `${(clampedLeft * 100).toFixed(2)}%`,
        top: `${((anchor.y + anchor.height) * 100 + 1.2).toFixed(2)}%`,
      };

  const remaining = Math.max(0, delaySeconds - elapsedSec);
  const canRevealVi = remaining === 0 && (support?.hasVietnamese ?? false);
  const surface = support?.surfaceForm ?? control.targetRefId ?? control.label;

  async function handleReveal() {
    if (!canRevealVi || revealing || vietnamese) return;
    setRevealing(true);
    setRevealError(false);
    try {
      const dwellMs = Math.max(delaySeconds * 1000, Date.now() - openedAt);
      const result = await onRevealVietnamese(dwellMs);
      if (result) setVietnamese(result);
      else setRevealError(true);
    } catch {
      setRevealError(true);
    } finally {
      setRevealing(false);
    }
  }

  return (
    <aside
      className={styles.popover}
      style={positionStyle}
      role="dialog"
      aria-label={
        language === "vi" ? `Từ vựng: ${surface}` : `Vocabulary: ${surface}`
      }
      data-testid="word-lookup-popover"
      data-word-id={control.controlId}
      onClick={(event) => event.stopPropagation()}
    >
      <div className={styles.popoverHeader}>
        <div className={styles.wordTitleRow}>
          <strong className={styles.wordTitle}>{surface}</strong>
          {control.isPhrase && (
            <span className={styles.phraseBadge}>
              {language === "vi" ? "Cụm từ" : "Phrase"}
            </span>
          )}
          {support?.partOfSpeech && (
            <span className={styles.posTag}>{support.partOfSpeech}</span>
          )}
          {support?.phonetic && (
            <span className={styles.phonetic}>{support.phonetic}</span>
          )}
        </div>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={onClose}
          aria-label={language === "vi" ? "Đóng giải nghĩa" : "Close meaning"}
          data-testid="word-popup-close"
        >
          ✕
        </button>
      </div>

      <div className={styles.audioActions}>
        <button
          type="button"
          onClick={() => onPlayWord(false)}
          data-testid="word-popup-play"
        >
          🔊{" "}
          {control.isPhrase
            ? language === "vi"
              ? "Nghe cụm từ"
              : "Hear phrase"
            : language === "vi"
              ? "Nghe từ"
              : "Pronounce"}
        </button>
        <button
          type="button"
          onClick={() => onPlayWord(true)}
          data-testid="word-popup-play-slow"
        >
          🐢 0.8x
        </button>
        {hasParentSentence && (
          <button
            type="button"
            onClick={onPlaySentence}
            data-testid="word-popup-play-sentence"
          >
            🔈 {language === "vi" ? "Nghe cả câu" : "Hear sentence"}
          </button>
        )}
      </div>

      <div className={styles.meaningBlock}>
        <div>
          <span className={styles.meaningLabel}>
            {language === "vi" ? "Meaning (English)" : "Meaning"}
          </span>
          <p
            className={styles.meaningEn}
            lang="en"
            data-testid="word-meaning-en"
          >
            {support?.meaningEn ||
              (language === "vi"
                ? "Đọc từ này trong ngữ cảnh câu và nghe phát âm mẫu."
                : "Read this word in sentence context and listen to its pronunciation.")}
          </p>
        </div>
        {support?.exampleEn && (
          <div>
            <span className={styles.meaningLabel}>
              {language === "vi" ? "Example" : "Example"}
            </span>
            <p
              className={styles.exampleEn}
              lang="en"
              data-testid="word-example-en"
            >
              “{support.exampleEn}”
            </p>
          </div>
        )}
      </div>

      {support?.hasVietnamese && (
        <div className={styles.viSection}>
          {vietnamese ? (
            <div className={styles.viReveal} data-testid="word-meaning-vi">
              <p className={styles.viMeaning}>{vietnamese.meaningVi}</p>
              {vietnamese.noteVi && (
                <p className={styles.viNote}>{vietnamese.noteVi}</p>
              )}
            </div>
          ) : (
            <>
              <button
                type="button"
                className={styles.viButton}
                disabled={!canRevealVi || revealing}
                data-testid="word-reveal-vi-btn"
                onClick={() => void handleReveal()}
              >
                {revealing
                  ? language === "vi"
                    ? "Đang tải nghĩa tiếng Việt…"
                    : "Loading Vietnamese…"
                  : remaining > 0
                    ? language === "vi"
                      ? `Đọc nghĩa tiếng Anh trước · Mở tiếng Việt sau ${remaining}s`
                      : `Read English first · Vietnamese in ${remaining}s`
                    : language === "vi"
                      ? "Chưa rõ? Bấm xem nghĩa tiếng Việt"
                      : "Still unsure? Show Vietnamese"}
              </button>
              {revealError && (
                <p role="alert" className={styles.errorNote}>
                  {language === "vi"
                    ? "Chưa mở được nghĩa tiếng Việt. Hãy thử lại."
                    : "Could not load Vietnamese meaning. Try again."}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </aside>
  );
}
