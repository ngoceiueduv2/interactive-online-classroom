import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { LessonAudioController } from "./LessonAudioController";
import type { LearningWorkspace } from "./LearningWorkspace";
import type { Role } from "./learningTypes";
import { placement } from "./AnswerFields";
import {
  setServerDefaultLexicalLevel,
  useLexicalSupportLevel,
} from "./lexicalSupportSetting";
import {
  computeVoronoiHitRect,
  type TutorControl,
  type TutorSpatialPage,
} from "./spatialReading";
import type { PageReadingSupport, PublicWordSupport } from "./tutorTypes";
import { WordLookupPopover } from "./WordLookupPopover";
import styles from "./reading.module.css";

type HoverTarget = { kind: "word" | "sentence"; controlId: string } | null;

type Props = {
  spatialPage: TutorSpatialPage | null;
  controller: LessonAudioController;
  workspace: LearningWorkspace;
  pageId: string;
  role: Role;
  selfStudy: boolean;
  canLookup: boolean;
  language: "vi" | "en";
  disabled: boolean;
};

export function ReadingInteractiveLayer({
  spatialPage,
  controller,
  workspace,
  pageId,
  role,
  selfStudy,
  canLookup,
  language,
  disabled,
}: Props) {
  const audio = useSyncExternalStore(controller.subscribe, controller.snapshot);
  const { level: lexicalLevel } = useLexicalSupportLevel();
  const [hovered, setHovered] = useState<HoverTarget>(null);
  const [selectedWord, setSelectedWord] = useState<{
    controlId: string;
    openSeq: number;
  } | null>(null);
  const [support, setSupport] = useState<PageReadingSupport | null>(null);

  const allowWordLookup = selfStudy && role === "student";
  const allowSentenceClick = role === "teacher" || selfStudy;

  // Instant yield when Teacher joins the 1-1 classroom: close word popup immediately.
  useEffect(() => {
    if (!allowWordLookup) {
      setSelectedWord(null);
      setSupport(null);
      setHovered((prev) => (prev?.kind === "word" ? null : prev));
    }
  }, [allowWordLookup]);

  // Reset local selection when switching page.
  useEffect(() => {
    setSelectedWord(null);
    setHovered(null);
  }, [pageId]);

  // Preload English meanings/examples when page opens in solo study so word popup opens in 0 ms.
  useEffect(() => {
    if (!allowWordLookup || !canLookup || !spatialPage) {
      setSupport(null);
      return;
    }
    const hasWords = spatialPage.controls.some((c) => c.kind === "word");
    if (!hasWords) {
      setSupport(null);
      return;
    }
    let active = true;
    void workspace.study("ReadPageReadingSupport", pageId).then(
      (result) => {
        if (active) {
          if (typeof result.defaultLexicalLevel === "number") {
            setServerDefaultLexicalLevel(result.defaultLexicalLevel);
          }
          setSupport(result);
        }
      },
      () => {
        if (active) setSupport(null);
      },
    );
    return () => {
      active = false;
    };
  }, [allowWordLookup, canLookup, pageId, spatialPage, workspace]);

  const supportByControlId = useMemo(() => {
    const map = new Map<string, PublicWordSupport>();
    for (const item of support?.words ?? []) map.set(item.controlId, item);
    return map;
  }, [support]);

  const { sentences, words, sentenceRects, wordRects, controlById } =
    useMemo(() => {
      const all = spatialPage?.controls ?? [];
      const sList = all.filter((c) => c.kind === "sentence");
      const wList = all.filter(
        (c) =>
          c.kind === "word" &&
          lexicalLevel > 0 &&
          (c.lexicalLevel ?? 1) <= lexicalLevel,
      );
      const byId = new Map<string, TutorControl>();
      for (const item of all) byId.set(item.controlId, item);
      return {
        sentences: sList,
        words: wList,
        sentenceRects: sList.flatMap((c) => c.regions),
        wordRects: wList.flatMap((c) => c.regions),
        controlById: byId,
      };
    }, [spatialPage, lexicalLevel]);

  // Close open word popup if student lowers lexical support level below that word's tier.
  useEffect(() => {
    if (
      selectedWord &&
      !words.some((w) => w.controlId === selectedWord.controlId)
    ) {
      setSelectedWord(null);
    }
  }, [selectedWord, words]);

  if (!spatialPage || (sentences.length === 0 && words.length === 0)) {
    return null;
  }

  const activeWordControl =
    allowWordLookup && selectedWord
      ? (controlById.get(selectedWord.controlId) ?? null)
      : null;

  const parentSentenceForWord = activeWordControl?.parentSentenceId
    ? (controlById.get(activeWordControl.parentSentenceId) ?? null)
    : null;

  function handleSentenceClick(ctrl: TutorControl, forceSingle = false) {
    if (disabled || !allowSentenceClick) return;
    setSelectedWord(null);
    void controller.playSentence(ctrl, { forceSingle });
    if (selfStudy && role === "student" && canLookup) {
      void workspace
        .study("RecordReadingLookup", pageId, ctrl.controlId, true)
        .catch(() => undefined);
    }
  }

  function handleWordClick(
    event: React.MouseEvent<HTMLButtonElement>,
    ctrl: TutorControl,
  ) {
    event.stopPropagation();
    if (disabled || !allowWordLookup) return;
    setSelectedWord((prev) => ({
      controlId: ctrl.controlId,
      openSeq: (prev?.openSeq ?? 0) + 1,
    }));
    if (canLookup) {
      void workspace
        .study("RecordReadingLookup", pageId, ctrl.controlId, false)
        .catch(() => undefined);
    }
  }

  return (
    <div
      className={styles.readingLayer}
      data-disabled={disabled}
      data-active-sentence-id={audio.activeSentenceId ?? undefined}
    >
      {/* Layer order 1: Sentence hitboxes (multi-line Voronoi clamped) */}
      {sentences.flatMap((ctrl) => {
        const isSelected =
          !activeWordControl && audio.activeSentenceId === ctrl.controlId;
        const isHovered =
          allowSentenceClick &&
          hovered?.kind === "sentence" &&
          hovered.controlId === ctrl.controlId;
        const isContextForWord =
          activeWordControl?.parentSentenceId === ctrl.controlId;
        return ctrl.regions.map((rawRect, idx) => {
          const hitRect = computeVoronoiHitRect(rawRect, sentenceRects);
          return (
            <button
              key={`${ctrl.controlId}-${idx}`}
              type="button"
              tabIndex={allowSentenceClick && idx === 0 && !disabled ? 0 : -1}
              className={styles.sentenceHit}
              style={placement(hitRect)}
              aria-label={ctrl.label}
              aria-pressed={isSelected}
              data-control-kind="sentence"
              data-control-id={ctrl.controlId}
              data-lead={idx === 0 ? "true" : undefined}
              data-readonly={!allowSentenceClick ? "true" : undefined}
              data-hovered={isHovered ? "true" : undefined}
              data-selected-kind={isSelected ? "sentence" : undefined}
              data-playing={isSelected && audio.playing ? "true" : undefined}
              data-context-word={isContextForWord ? "true" : undefined}
              data-testid={
                idx === 0
                  ? `reading-sentence-${ctrl.controlId}`
                  : `reading-sentence-${ctrl.controlId}-part-${idx}`
              }
              onPointerEnter={() => {
                if (!allowSentenceClick || disabled) return;
                setHovered((prev) =>
                  prev?.kind === "word"
                    ? prev
                    : { kind: "sentence", controlId: ctrl.controlId },
                );
              }}
              onPointerLeave={() =>
                setHovered((prev) =>
                  prev?.kind === "sentence" && prev.controlId === ctrl.controlId
                    ? null
                    : prev,
                )
              }
              onClick={() => handleSentenceClick(ctrl)}
            />
          );
        });
      })}

      {/* Layer order 2: Important word hitboxes — ONLY in Solo Study for Student */}
      {allowWordLookup &&
        words.flatMap((ctrl) => {
          const isSelected = activeWordControl?.controlId === ctrl.controlId;
          const passThrough = audio.clickPriority === "sentence-only";
          const isHovered =
            !passThrough &&
            hovered?.kind === "word" &&
            hovered.controlId === ctrl.controlId;
          return ctrl.regions.map((rawRect, idx) => {
            const hitRect = computeVoronoiHitRect(
              rawRect,
              wordRects,
              0.0014,
              0.0012,
            );
            return (
              <button
                key={`${ctrl.controlId}-${idx}`}
                type="button"
                tabIndex={!passThrough && idx === 0 && !disabled ? 0 : -1}
                className={styles.wordHit}
                style={placement(hitRect)}
                aria-label={ctrl.label}
                aria-pressed={isSelected}
                data-control-kind="word"
                data-control-id={ctrl.controlId}
                data-lexical-level={ctrl.lexicalLevel ?? 1}
                data-phrase={ctrl.isPhrase ? "true" : undefined}
                data-pass-through={passThrough ? "true" : undefined}
                data-hovered={isHovered ? "true" : undefined}
                data-selected-kind={isSelected ? "word" : undefined}
                data-testid={
                  idx === 0
                    ? `reading-word-${ctrl.controlId}`
                    : `reading-word-${ctrl.controlId}-part-${idx}`
                }
                onPointerEnter={(event) => {
                  event.stopPropagation();
                  if (passThrough || disabled) return;
                  setHovered({ kind: "word", controlId: ctrl.controlId });
                }}
                onPointerLeave={(event) => {
                  event.stopPropagation();
                  setHovered((prev) =>
                    prev?.kind === "word" && prev.controlId === ctrl.controlId
                      ? null
                      : prev,
                  );
                }}
                onClick={(event) => handleWordClick(event, ctrl)}
              />
            );
          });
        })}

      {/* Layer z-index 6: Anchored Word Meaning Popover (Solo Study only) */}
      {activeWordControl && selectedWord && (
        <WordLookupPopover
          key={`${activeWordControl.controlId}:${selectedWord.openSeq}`}
          control={activeWordControl}
          support={supportByControlId.get(activeWordControl.controlId)}
          delaySeconds={support?.vietnameseDelaySeconds ?? 15}
          language={language}
          hasParentSentence={Boolean(parentSentenceForWord?.audioClip)}
          onPlayWord={(slow) => {
            void controller.playWord(activeWordControl, slow);
            if (canLookup) {
              void workspace
                .study(
                  "RecordReadingLookup",
                  pageId,
                  activeWordControl.controlId,
                  true,
                )
                .catch(() => undefined);
            }
          }}
          onPlaySentence={() => {
            if (parentSentenceForWord) {
              handleSentenceClick(parentSentenceForWord, true);
            }
          }}
          onRevealVietnamese={(dwellMs) =>
            workspace.study(
              "RevealWordVietnamese",
              pageId,
              activeWordControl.controlId,
              dwellMs,
            )
          }
          onClose={() => setSelectedWord(null)}
        />
      )}
    </div>
  );
}
