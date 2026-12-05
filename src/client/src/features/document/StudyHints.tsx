import { useEffect, useRef, useState } from "react";
import type { Exercise } from "./contracts";
import type { LearningWorkspace } from "./LearningWorkspace";
import styles from "./reader.module.css";

export function StudyHints({
  workspace,
  pageId,
  exercises,
  language,
}: {
  workspace: LearningWorkspace;
  pageId: string;
  exercises: Exercise[];
  language: "vi" | "en";
}) {
  const [state, setState] = useState<{
    id: string;
    text: string | null;
  }>();
  const request = useRef(0);
  useEffect(
    () => () => {
      request.current++;
    },
    [],
  );
  const vi = language === "vi";
  return (
    <aside
      className={styles.studyHints}
      aria-label={vi ? "Gợi ý tự học" : "Study hints"}
    >
      {exercises.map((exercise) => (
        <button
          key={exercise.id}
          type="button"
          aria-expanded={state?.id === exercise.id}
          onClick={() => {
            const version = ++request.current;
            if (state?.id === exercise.id) {
              setState(undefined);
              return;
            }
            setState({ id: exercise.id, text: null });
            const show = (text: string) => {
              if (version === request.current)
                setState({ id: exercise.id, text });
            };
            const unavailable = vi
              ? "Chưa mở được gợi ý."
              : "No hint available.";
            void workspace
              .readStudyHint(pageId, exercise.id)
              .then((hint) => show(hint?.[language] ?? unavailable))
              .catch(() => show(unavailable));
          }}
        >
          {vi ? "Gợi ý" : "Hint"} · {exercise.label}
        </button>
      ))}
      {state && (
        <div role="status">
          {state.text ?? (vi ? "Đang mở gợi ý…" : "Opening hint…")}
        </div>
      )}
    </aside>
  );
}
