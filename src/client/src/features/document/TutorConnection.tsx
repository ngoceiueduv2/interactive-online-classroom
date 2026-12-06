import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { LearningWorkspace } from "./LearningWorkspace";
import { askGemini, loadTutorKey, subscribeTutorKey } from "./geminiTutor";
import type { TutorProvider, TutorReply } from "./tutorTypes";
import styles from "./tutor.module.css";

export function TutorConnection({
  workspace,
  pageId,
  scenario,
  target,
  provider,
  openSettings,
}: {
  workspace: LearningWorkspace;
  pageId: string;
  scenario: string;
  target: string | null;
  provider: TutorProvider;
  openSettings: () => void;
}) {
  const key = useSyncExternalStore(subscribeTutorKey, loadTutorKey);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [reply, setReply] = useState<TutorReply>();
  const [model, setModel] = useState<string>();
  const active = useRef<AbortController>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function run() {
    const controller = new AbortController();
    active.current?.abort();
    active.current = controller;
    setBusy(true);
    setStatus("");
    setReply(undefined);
    try {
      const request = await workspace.study(
        "PrepareTutor",
        pageId,
        scenario,
        target,
      );
      if (controller.signal.aborted) return;
      const browserReply =
        request.prompt && provider.mode === "browser"
          ? await askGemini(
              provider.models,
              key,
              request.prompt,
              controller.signal,
            )
          : undefined;
      const result = request.reply ?? browserReply?.reply;
      if (!controller.signal.aborted) {
        if (result) {
          setReply(result);
          setModel(browserReply?.model);
        } else
          setStatus(
            "AI đang không khả dụng. Em có thể dùng hướng dẫn của bài.",
          );
      }
    } catch {
      if (!controller.signal.aborted)
        setStatus(
          "Chưa nhận được phản hồi AI. Em có thể dùng hướng dẫn của bài.",
        );
    } finally {
      if (active.current === controller && !controller.signal.aborted)
        setBusy(false);
    }
  }

  if (provider.mode === "authored" || !provider.models.length) return null;
  const browser = provider.mode === "browser";
  return (
    <div className={styles.card}>
      <div className={styles.actions}>
        <button
          type="button"
          disabled={
            busy || (["vocabulary", "grammar"].includes(scenario) && !target)
          }
          onClick={() => (browser && !key ? openSettings() : void run())}
        >
          {browser && !key ? "Thiết lập Tutor AI" : "Hỏi Tutor AI"}
        </button>
      </div>
      {busy && <p role="status">Đang kết nối…</p>}
      {status && <p role="status">{status}</p>}
      {model && <small aria-label="Mô hình vừa trả lời">{model}</small>}
      {reply && (
        <article>
          <p>{reply.replyVi}</p>
          {reply.exampleEn && <p lang="en">{reply.exampleEn}</p>}
          <p>{reply.nextStepVi}</p>
          {reply.takeaway && (
            <button
              type="button"
              onClick={() =>
                void workspace
                  .study(
                    "SaveStudyCard",
                    pageId,
                    reply.takeaway,
                    reply.exampleEn,
                  )
                  .then(
                    () => setStatus("Đã lưu vào sổ ôn."),
                    () => setStatus("Chưa lưu được ghi chú."),
                  )
              }
            >
              Lưu gợi ý vào sổ ôn
            </button>
          )}
        </article>
      )}
    </div>
  );
}
