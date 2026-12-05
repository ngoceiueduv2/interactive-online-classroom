import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "../chat/ChatThread";
import { RecordingHistory } from "../recording/RecordingHistory";
import styles from "./admin.module.css";

type Workspace = {
  workspaceId: string;
  label: string;
  teacherName: string;
  studentName: string;
};
type LessonPage = {
  rows: {
    id: string;
    startedAt: string;
    endedAt: string | null;
    pairedSeconds: number | null;
  }[];
  hasMore: boolean;
};
type ChatPage = {
  messages: ChatMessage[];
  hasOlder: boolean;
};
const dateTime = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "Asia/Bangkok",
});

function formatDuration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const parts = [hours ? `${hours} giờ` : "", minutes ? `${minutes} phút` : ""];
  parts.push(`${seconds % 60} giây`);
  return parts.filter(Boolean).join(" ");
}

export function WorkspaceHistory({
  workspace,
  close,
  expired,
}: {
  workspace: Workspace;
  close: () => void;
  expired: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"history" | "chat">("history");
  const [cursors, setCursors] = useState<(number | null)[]>([null]);
  const [response, setResponse] = useState<LessonPage | ChatPage>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const cursor = cursors[cursors.length - 1];

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params =
      tab === "history"
        ? `?page=${cursor ?? 1}`
        : cursor
          ? `?before=${cursor}`
          : "";
    void fetch(`/api/v1/workspaces/${workspace.workspaceId}/${tab}${params}`, {
      signal: controller.signal,
    })
      .then(async (reply) => {
        if (controller.signal.aborted) return;
        if (reply.status === 401) {
          expired();
          return;
        }
        if (!reply.ok) throw new Error();
        const data = (await reply.json()) as LessonPage | ChatPage;
        if (!controller.signal.aborted) setResponse(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [cursor, expired, retry, tab, workspace.workspaceId]);

  const next = response
    ? "rows" in response
      ? response.hasMore && (cursor ?? 1) + 1
      : response.hasOlder && response.messages[0]?.ordinal
    : false;

  function selectTab(value: typeof tab) {
    if (value === tab) return;
    setFailed(false);
    setResponse(undefined);
    setCursors([null]);
    setTab(value);
  }

  return (
    <dialog
      className={styles.history}
      aria-labelledby="workspace-history-title"
      ref={dialog}
      onClose={close}
    >
      <section className={styles.card}>
        <header className={styles.header}>
          <h2 id="workspace-history-title">{workspace.label}</h2>
          <form method="dialog">
            <button type="submit">Đóng</button>
          </form>
        </header>
        <p className={styles.caption}>
          {workspace.teacherName} · {workspace.studentName}
        </p>
        {tab === "history" && (
          <RecordingHistory workspace={workspace.workspaceId} />
        )}
        <div className={styles.pagination}>
          <button
            type="button"
            aria-pressed={tab === "history"}
            onClick={() => selectTab("history")}
          >
            Lịch sử học
          </button>
          <button
            type="button"
            aria-pressed={tab === "chat"}
            onClick={() => selectTab("chat")}
          >
            Lịch sử chat
          </button>
          <small>Giờ Việt Nam (UTC+7)</small>
        </div>
        {failed ? (
          <div className={styles.pagination}>
            <p role="status">Chưa tải được lịch sử.</p>
            <button
              type="button"
              onClick={() => {
                setFailed(false);
                setRetry(retry + 1);
              }}
            >
              Thử lại
            </button>
          </div>
        ) : !response ? (
          <p role="status">Đang tải lịch sử…</p>
        ) : "rows" in response ? (
          <Lessons rows={response.rows} />
        ) : (
          <Messages messages={response.messages} workspace={workspace} />
        )}
        {(cursors.length > 1 || !!next) && (
          <div className={styles.pagination}>
            <button
              type="button"
              disabled={cursors.length === 1}
              onClick={() => {
                setFailed(false);
                setResponse(undefined);
                setCursors(cursors.slice(0, -1));
              }}
            >
              Trang trước
            </button>
            <span>Trang {cursors.length}</span>
            <button
              type="button"
              disabled={!next}
              onClick={() => {
                if (!next) return;
                setResponse(undefined);
                setCursors([...cursors, next]);
              }}
            >
              Trang sau
            </button>
          </div>
        )}
      </section>
    </dialog>
  );
}

function Lessons({ rows }: { rows: LessonPage["rows"] }) {
  if (!rows.length) return <p>Chưa có buổi học với cả hai người.</p>;
  return (
    <div className={styles.tableScroll}>
      <table aria-label="Các buổi học">
        <thead>
          <tr>
            <th>Bắt đầu</th>
            <th>Kết thúc</th>
            <th>Thời gian có mặt cùng nhau</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{dateTime.format(new Date(row.startedAt))}</td>
              <td>
                {row.endedAt
                  ? dateTime.format(new Date(row.endedAt))
                  : row.pairedSeconds === null
                    ? "Chưa ghi nhận"
                    : "Đang học hoặc chờ nối lại"}
              </td>
              <td>
                {row.pairedSeconds === null
                  ? "Chưa có số liệu"
                  : formatDuration(row.pairedSeconds)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Messages({
  messages,
  workspace,
}: {
  messages: ChatPage["messages"];
  workspace: Workspace;
}) {
  if (!messages.length) return <p>Chưa có tin nhắn.</p>;
  return (
    <ul className={styles.historyMessages}>
      {[...messages].reverse().map((message) => (
        <li key={message.id}>
          <div>
            <strong>
              {message.role === "teacher"
                ? workspace.teacherName
                : workspace.studentName}
            </strong>
            <time dateTime={message.createdAt}>
              {dateTime.format(new Date(message.createdAt))}
            </time>
          </div>
          <p>{message.body}</p>
          {message.anchor && (
            <small>
              PDF · {message.anchor.pageId}
              {message.anchor.questionId
                ? " · " + message.anchor.questionId
                : ""}
            </small>
          )}
        </li>
      ))}
    </ul>
  );
}
