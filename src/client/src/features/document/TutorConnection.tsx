import { useEffect, useRef, useState } from "react";
import type { LearningWorkspace } from "./LearningWorkspace";
import { askGemini, loadTutorKey, storeTutorKey } from "./geminiTutor";
import type { TutorProvider, TutorReply } from "./tutorTypes";
import styles from "./tutor.module.css";

export function TutorConnection({
  workspace,
  pageId,
  scenario,
  target,
  provider,
}: {
  workspace: LearningWorkspace;
  pageId: string;
  scenario: string;
  target: string | null;
  provider: TutorProvider;
}) {
  const [key, setKey] = useState(loadTutorKey);
  const [input, setInput] = useState("");
  const [setup, setSetup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [reply, setReply] = useState<TutorReply>();
  const active = useRef<AbortController>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function run(test: boolean) {
    const controller = new AbortController();
    active.current?.abort();
    active.current = controller;
    setBusy(true);
    setStatus("");
    setReply(undefined);
    try {
      if (test) {
        const entered = input.trim();
        if (entered.length < 12 || entered.length > 240 || /\s/.test(entered))
          throw new Error("Invalid key");
        await askGemini(
          provider.models,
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
        setKey(entered);
        setInput("");
        setSetup(false);
        setStatus("Đã lưu khóa trên thiết bị này.");
      } else {
        const request = await workspace.study(
          "PrepareTutor",
          pageId,
          scenario,
          target,
        );
        if (controller.signal.aborted) return;
        const result =
          request.reply ??
          (request.prompt && provider.mode === "browser"
            ? await askGemini(
                provider.models,
                key,
                request.prompt,
                controller.signal,
              )
            : undefined);
        if (!controller.signal.aborted) {
          if (result) setReply(result);
          else
            setStatus(
              "AI đang không khả dụng. Em có thể dùng hướng dẫn của bài.",
            );
        }
      }
    } catch {
      if (!controller.signal.aborted)
        setStatus(
          test
            ? "Chưa xác nhận được khóa. Kiểm tra mã hoặc hạn mức trên Google AI Studio."
            : "Chưa nhận được phản hồi AI. Em có thể dùng hướng dẫn của bài.",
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
          onClick={() => (browser && !key ? setSetup(true) : void run(false))}
        >
          Hỏi Tutor AI
        </button>
        {browser && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setSetup(!setup)}
          >
            Cài đặt kết nối
          </button>
        )}
      </div>
      {setup && (
        <form
          className={styles.field}
          onSubmit={(event) => {
            event.preventDefault();
            void run(true);
          }}
        >
          <p>1. Mở Google AI Studio và đăng nhập tài khoản đủ điều kiện.</p>
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noreferrer"
          >
            Mở trang lấy khóa
          </a>
          <p>2. Tạo khóa API và sao chép khóa.</p>
          <label>
            3. Dán khóa{" "}
            <input
              type="password"
              autoComplete="off"
              value={input}
              maxLength={240}
              onChange={(event) => setInput(event.currentTarget.value)}
            />
          </label>
          <small>
            Khóa chỉ lưu trong trình duyệt này. Nút thử chỉ gửi câu mẫu đến
            Google.
          </small>
          <div className={styles.actions}>
            <button type="submit" disabled={busy || !input.trim()}>
              Kiểm tra và lưu
            </button>
            {key && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  try {
                    storeTutorKey("");
                    setKey("");
                    setInput("");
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
        </form>
      )}
      {busy && <p role="status">Đang kết nối…</p>}
      {status && <p role="status">{status}</p>}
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
