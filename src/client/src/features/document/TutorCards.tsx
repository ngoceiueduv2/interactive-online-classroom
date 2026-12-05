import { useEffect, useState } from "react";
import type { LearningWorkspace } from "./LearningWorkspace";
import type { StudyCard } from "./tutorTypes";
import styles from "./tutor.module.css";

export function TutorCards({ workspace }: { workspace: LearningWorkspace }) {
  const [cards, setCards] = useState<StudyCard[]>();
  const [shown, setShown] = useState<string>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void workspace.study("ReadStudyCards").then(
      (result) => {
        if (active) setCards(result);
      },
      () => {
        if (active) setError(true);
      },
    );
    return () => {
      active = false;
    };
  }, [workspace]);
  async function rate(id: string, remembered: boolean) {
    setBusy(true);
    setError(false);
    try {
      await workspace.study("RateStudyCard", id, remembered);
      setCards(await workspace.study("ReadStudyCards"));
      setShown(undefined);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const due = cards?.filter((card) => Date.parse(card.dueAt) <= Date.now());
  const current = due?.[0];
  return (
    <>
      {error && <p role="alert">Chưa cập nhật được sổ ôn.</p>}
      {!cards && !error && <p role="status">Đang mở sổ ôn…</p>}
      {cards && !current && (
        <p>
          {cards.length
            ? "Hôm nay chưa có thẻ đến hạn."
            : "Em có thể lưu một ghi chú từ Tutor vào sổ ôn."}
        </p>
      )}
      {current && (
        <article className={styles.card}>
          <p>
            {due.length} thẻ đến hạn. Hãy thử nhớ ghi chú từ ví dụ trước khi mở.
          </p>
          <p lang="en">{current.example || current.pageId}</p>
          {shown === current.id ? (
            <>
              <p>{current.note}</p>
              <div className={styles.actions}>
                <button
                  disabled={busy}
                  type="button"
                  onClick={() => void rate(current.id, false)}
                >
                  Ôn lại
                </button>
                <button
                  disabled={busy}
                  type="button"
                  onClick={() => void rate(current.id, true)}
                >
                  Đã nhớ
                </button>
              </div>
            </>
          ) : (
            <button type="button" onClick={() => setShown(current.id)}>
              Mở ghi chú
            </button>
          )}
        </article>
      )}
    </>
  );
}
