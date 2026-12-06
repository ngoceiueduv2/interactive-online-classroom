import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  listTutorModels,
  loadTutorCatalog,
  loadTutorKey,
  loadTutorModel,
  storeTutorKey,
  storeTutorModel,
  subscribeTutorKey,
} from "./geminiTutor";
import styles from "./tutor.module.css";

export function TutorKeySettings({ models = [] }: { models?: string[] }) {
  const savedKey = useSyncExternalStore(subscribeTutorKey, loadTutorKey);
  const selected = useSyncExternalStore(subscribeTutorKey, loadTutorModel);
  const [catalog, setCatalog] = useState(() => loadTutorCatalog());
  const eligible = testCatalog(catalog, models);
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
      const available = testConnection
        ? await listTutorModels(models, entered, controller.signal)
        : undefined;
      if (controller.signal.aborted) return;
      if (available?.length === 0) {
        setStatus(
          "Khóa hợp lệ. Google chưa trả về mô hình nào trong danh sách lớp.",
        );
        setCatalog(undefined);
        return;
      }
      storeTutorKey(entered, available);
      if (
        available &&
        selected &&
        !available.some((model) => model.id === selected)
      )
        storeTutorModel("");
      setCatalog(available);
      setInput(undefined);
      setStatus("Đã lưu khóa trên thiết bị này.");
    } catch (error) {
      if (!controller.signal.aborted)
        setStatus(
          error instanceof Error && error.message === "invalid-key"
            ? "Khóa API không hợp lệ hoặc đã bị hạn chế."
            : testConnection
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
          onChange={(event) => {
            setInput(event.currentTarget.value);
            setCatalog(undefined);
          }}
        />
      </label>
      <small>
        {savedKey ? "Thiết bị này đã lưu một khóa. " : ""}
        {testConnection
          ? "Khi kiểm tra, trình duyệt chỉ lấy danh sách mô hình từ Google."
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
                setCatalog(undefined);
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
      {!!eligible.length && (
        <>
          <label>
            Mô hình Gemini
            <select
              value={selected}
              onChange={(event) => storeTutorModel(event.currentTarget.value)}
            >
              <option value="">Tự động theo thứ tự bên dưới</option>
              {eligible.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.name} · {model.id}
                </option>
              ))}
            </select>
          </label>
          <ol aria-label="Thứ tự mô hình Gemini">
            {eligible.map((model) => (
              <li key={model.id}>{model.name}</li>
            ))}
          </ol>
        </>
      )}
      {status && <p role="status">{status}</p>}
    </form>
  );
}

function testCatalog(
  catalog: ReturnType<typeof loadTutorCatalog>,
  models: string[],
) {
  return models.flatMap(
    (id) => catalog?.find((model) => model.id === id) ?? [],
  );
}
