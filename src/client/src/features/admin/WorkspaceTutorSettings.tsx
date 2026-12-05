import { useEffect, useState } from "react";
import styles from "./admin.module.css";

const labels: Record<string, string> = {
  off: "Tắt Tutor",
  authored: "Gợi ý và ôn tập soạn sẵn",
  browser: "Kết nối AI trên thiết bị",
  server: "Kết nối AI của trung tâm",
};

export function WorkspaceTutorSettings({ workspace }: { workspace: string }) {
  const [state, setState] = useState<{ mode: string; options: string[] }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const url = "/api/v1/workspaces/" + workspace + "/tutor";
  useEffect(() => {
    const request = new AbortController();
    void fetch(url, { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const value = (await response.json()) as {
          mode: string;
          options: string[];
        };
        if (!request.signal.aborted) setState(value);
      })
      .catch(() => {
        if (!request.signal.aborted)
          setMessage("Chưa tải được cấu hình Tutor.");
      });
    return () => request.abort();
  }, [url]);

  async function choose(mode: string) {
    if (!state) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (!response.ok) throw new Error();
      setState({ ...state, mode });
      setMessage("Đã lưu chế độ Tutor.");
    } catch {
      setMessage("Chưa lưu được chế độ Tutor.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Tutor cho lớp">
      {state && (
        <label className={styles.field}>
          Tutor cho lớp
          <select
            value={state.mode}
            disabled={busy}
            onChange={(event) => void choose(event.currentTarget.value)}
          >
            {!state.options.includes(state.mode) && (
              <option value={state.mode} disabled>
                Chế độ đang tạm khóa
              </option>
            )}
            {state.options.map((mode) => (
              <option key={mode} value={mode}>
                {labels[mode] ?? mode}
              </option>
            ))}
          </select>
        </label>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
