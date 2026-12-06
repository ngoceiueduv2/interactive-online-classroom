import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  askGemini,
  loadTutorKey,
  storeTutorKey,
  subscribeTutorKey,
} from "./geminiTutor";
import styles from "./tutor.module.css";

export function TutorKeySettings({ models = [] }: { models?: string[] }) {
  const savedKey = useSyncExternalStore(subscribeTutorKey, loadTutorKey);
  const [input, setInput] = useState<string>();
  const value = input ?? savedKey;
  const testConnection = models.length > 0;
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const active = useRef<AbortController>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function save() {
    const entered = value.trim();
    if (entered.length < 12 || entered.length > 240 || /\s/.test(entered)) {
      setStatus("Khóa không đúng định dạng.");
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setStatus("");
    try {
      if (testConnection)
        await askGemini(
          models,
          entered,
          {
            instruction:
              'Return JSON with replyVi="Đã kết nối", exampleEn="", nextStepVi="Tiếp tục", takeaway="".',
            context: "Kiểm tra kết nối bằng câu mẫu.",
          },
          controller.signal,
        );
      if (controller.signal.aborted) return;
      storeTutorKey(entered);
      setInput(undefined);
      setStatus("Đã lưu khóa trên thiết bị này.");
    } catch {
      if (!controller.signal.aborted)
        setStatus(
          testConnection
            ? "Chưa xác nhận được khóa. Kiểm tra mã hoặc hạn mức trên Google AI Studio."
            : "Chưa lưu được khóa trong trình duyệt.",
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <form
      className={styles.field}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <p>Tạo khóa trong Google AI Studio, rồi dán vào ô dưới đây.</p>
      <a
        href="https://aistudio.google.com/apikey"
        target="_blank"
        rel="noreferrer"
      >
        Mở Google AI Studio
      </a>
      <label>
        Khóa API Gemini
        <input
          type="text"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          value={value}
          disabled={busy}
          maxLength={240}
          onChange={(event) => setInput(event.currentTarget.value)}
        />
      </label>
      <small>
        {savedKey ? "Thiết bị này đã lưu một khóa. " : ""}
        {testConnection
          ? "Khóa lưu trong trình duyệt. Khi kiểm tra, Google chỉ nhận một câu mẫu."
          : "Khóa lưu trong trình duyệt để dùng khi lớp bật Gemini."}
      </small>
      <div className={styles.actions}>
        <button type="submit" disabled={busy || !value.trim()}>
          {busy
            ? "Đang kiểm tra…"
            : testConnection
              ? "Kiểm tra và lưu"
              : "Lưu trên thiết bị"}
        </button>
        {savedKey && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              try {
                storeTutorKey("");
                setInput(undefined);
                setStatus("Đã xóa khóa khỏi thiết bị.");
              } catch {
                setStatus("Chưa xóa được khóa trong trình duyệt.");
              }
            }}
          >
            Xóa khóa khỏi thiết bị
          </button>
        )}
      </div>
      {status && <p role="status">{status}</p>}
    </form>
  );
}
