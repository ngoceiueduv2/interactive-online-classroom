import { useEffect, useState } from "react";
import type { LearningWorkspace } from "./LearningWorkspace";
import type { ReadingLookupHistoryRow, StudyHistory } from "./tutorTypes";
import readingStyles from "./reading.module.css";
import styles from "./tutor.module.css";

type Props = {
  workspace: LearningWorkspace;
  currentPage?: string;
  monthly?: boolean;
  jump?: (page: string, question: string | null) => void;
};

export function TutorProgress({
  workspace,
  currentPage,
  monthly,
  jump,
}: Props) {
  const [month, setMonth] = useState(() =>
    new Intl.DateTimeFormat("sv-SE", {
      year: "numeric",
      month: "2-digit",
      timeZone: "Asia/Bangkok",
    }).format(new Date()),
  );
  const query = monthly ? month : null;
  const [loaded, setLoaded] = useState<{
    query: string | null;
    history: StudyHistory | null;
  }>();
  const [lookups, setLookups] = useState<ReadingLookupHistoryRow[]>([]);
  useEffect(() => {
    let active = true;
    void workspace.study("ReadStudyHistory", query).then(
      (history) => {
        if (active) setLoaded({ query, history });
      },
      () => {
        if (active) setLoaded({ query, history: null });
      },
    );
    void workspace.study("ReadReadingLookupHistory").then(
      (rows) => {
        if (active) setLookups(rows);
      },
      () => {
        if (active) setLookups([]);
      },
    );
    return () => {
      active = false;
    };
  }, [query, workspace]);
  const visibleLookups = lookups.filter(
    (item) => !currentPage || item.pageId === currentPage,
  );
  const history = loaded?.query === query ? loaded.history : undefined;
  const rows =
    history?.exercises.filter(
      (row) => !currentPage || row.pageId === currentPage,
    ) ?? [];
  const totals = rows.reduce(
    (total, row) => ({
      done: total.done + Number(row.complete > 0),
      checks: total.checks + row.checks,
      own: total.own + row.independentCorrect,
      ownTotal: total.ownTotal + row.independentTotal,
      aid: total.aid + row.assistedCorrect,
      aidTotal: total.aidTotal + row.assistedTotal,
      transfer: total.transfer + row.transferCorrect,
      transferTotal: total.transferTotal + row.transferTotal,
    }),
    {
      done: 0,
      checks: 0,
      own: 0,
      ownTotal: 0,
      aid: 0,
      aidTotal: 0,
      transfer: 0,
      transferTotal: 0,
    },
  );
  const needsPractice = rows.find(
    (row) =>
      row.independentTotal > row.independentCorrect ||
      row.transferTotal > row.transferCorrect,
  );
  const successful = rows.find(
    (row) =>
      row.independentTotal > 0 &&
      row.independentTotal === row.independentCorrect,
  );
  const bySkill = new Map<
    string,
    { exercises: number; correct: number; total: number }
  >();
  for (const row of rows) {
    if (!row.skill || row.independentTotal === 0) continue;
    const group = bySkill.get(row.skill) ?? {
      exercises: 0,
      correct: 0,
      total: 0,
    };
    bySkill.set(row.skill, {
      exercises: group.exercises + 1,
      correct: group.correct + row.independentCorrect,
      total: group.total + row.independentTotal,
    });
  }
  const repeated = [...bySkill]
    .filter(([, item]) => item.exercises >= 2 && item.total >= 3)
    .sort(
      ([, left], [, right]) =>
        right.correct / right.total - left.correct / left.total,
    );
  const strongest = repeated.find(
    ([, item]) => item.correct / item.total >= 0.75,
  );
  const practice = repeated.findLast(
    ([, item]) => item.correct / item.total < 0.75,
  );
  const ratio = (correct: number, total: number) =>
    total ? `${correct}/${total}` : "Chưa có lượt làm";
  return (
    <>
      {monthly && (
        <label className={styles.field}>
          Tháng
          <input
            type="month"
            value={month}
            onChange={(event) => {
              if (event.currentTarget.value)
                setMonth(event.currentTarget.value);
            }}
          />
        </label>
      )}
      {history === undefined ? (
        <p role="status">Đang tải tiến độ…</p>
      ) : history === null ? (
        <p role="status">Chưa tải được tiến độ.</p>
      ) : rows.length === 0 ? (
        <p>Chưa có lượt kiểm tra đã lưu trong phạm vi này.</p>
      ) : (
        <>
          <dl className={styles.results}>
            <div>
              <dt>Bài đã kiểm tra đủ</dt>
              <dd>{totals.done}</dd>
            </div>
            <div>
              <dt>Lượt kiểm tra</dt>
              <dd>{totals.checks}</dd>
            </div>
            <div>
              <dt>Đúng trước khi dùng gợi ý</dt>
              <dd>{ratio(totals.own, totals.ownTotal)}</dd>
            </div>
            <div>
              <dt>Đúng sau khi dùng gợi ý</dt>
              <dd>{ratio(totals.aid, totals.aidTotal)}</dd>
            </div>
            <div>
              <dt>Đúng ở câu vận dụng mới</dt>
              <dd>{ratio(totals.transfer, totals.transferTotal)}</dd>
            </div>
          </dl>
          {successful && (
            <p>
              Em đã làm đúng các câu được chấm trước trợ giúp ở bài{" "}
              {successful.exerciseId}.
            </p>
          )}
          {strongest && (
            <p>
              Điểm đang làm tốt · {strongest[0]},{" "}
              {ratio(strongest[1].correct, strongest[1].total)} lượt đúng trước
              trợ giúp.
            </p>
          )}
          {practice && (
            <p>
              Phần cần củng cố · {practice[0]},{" "}
              {ratio(practice[1].correct, practice[1].total)} lượt đúng trước
              trợ giúp.
            </p>
          )}
          {!strongest && !practice && (
            <p>Cần thêm lượt làm ở các bài khác để nhận xét theo kỹ năng.</p>
          )}
          {needsPractice ? (
            <p>
              Ôn lại một câu chưa chắc ở {needsPractice.exerciseId}. Hãy ghi một
              câu giải thích cách tìm đáp án.
            </p>
          ) : (
            <p>Thử một câu mới cùng kỹ năng để xem em còn nhớ cách làm.</p>
          )}
          <small>
            Số liệu tính theo lượt làm đã lưu. Một câu có thể xuất hiện qua
            nhiều lượt.
          </small>
          {jump && (
            <ul>
              {rows.slice(0, 12).map((row) => (
                <li key={row.pageId + row.exerciseId}>
                  <button
                    type="button"
                    onClick={() => jump(row.pageId, row.questionId ?? null)}
                  >
                    {row.pageId} · {row.exerciseId} · {row.checks} lượt
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {visibleLookups.length > 0 && (
        <section
          className={readingStyles.lookupSection}
          aria-label="Lịch sử tra từ và nghe lại câu"
          data-testid="reading-lookup-history"
        >
          <h4>Từ và câu đã xem ({visibleLookups.length})</h4>
          <ul className={readingStyles.lookupList}>
            {visibleLookups.slice(0, 20).map((item) => (
              <li
                key={`${item.pageId}:${item.controlId}`}
                className={readingStyles.lookupItem}
              >
                <strong>
                  {item.kind === "word" ? "Từ" : "Câu"} · {item.targetRef}
                </strong>
                <span className={readingStyles.lookupMeta}>
                  Trang {item.pageId} · Mở {item.openCount} lần · Nghe lại{" "}
                  {item.audioReplayCount} lần
                  {item.kind === "word"
                    ? item.viRevealCount > 0
                      ? ` · Xem nghĩa Việt ${item.viRevealCount} lần`
                      : " · Chưa mở nghĩa Việt"
                    : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
