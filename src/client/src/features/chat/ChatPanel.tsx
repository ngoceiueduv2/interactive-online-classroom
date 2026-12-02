import {
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import type { RoomWords } from "../classroom/roomLanguage";
import type { ChatAnchor, ChatThread } from "./ChatThread";
import styles from "./chatPanel.module.css";

export function ChatPanel({
  thread,
  role,
  other,
  text,
  anchor,
  pageNumber,
  openAnchor,
}: {
  thread: ChatThread;
  role: "teacher" | "student";
  other: string;
  text: RoomWords;
  anchor?: ChatAnchor;
  pageNumber: (pageId: string) => number | undefined;
  openAnchor: (anchor: ChatAnchor) => void;
}) {
  const state = useSyncExternalStore(thread.subscribe, thread.snapshot);
  const [draft, setDraft] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const olderHeight = useRef<number | undefined>(undefined);
  const words = text.chat;
  const canSend = state.online && !state.pending && !!draft.trim();

  useLayoutEffect(() => {
    if (!list.current) return;
    if (olderHeight.current !== undefined) {
      if (!state.loading) {
        list.current.scrollTop +=
          list.current.scrollHeight - olderHeight.current;
        olderHeight.current = undefined;
      }
      return;
    }
    list.current.scrollTop = list.current.scrollHeight;
  }, [state.messages, state.loading, state.pending]);

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (thread.send(draft, anchor)) setDraft("");
  }

  function loadOlder() {
    olderHeight.current = list.current?.scrollHeight;
    void thread.load(true);
  }

  return (
    <section className={styles.chat} aria-label={words.title}>
      <h2>{words.title}</h2>
      <div
        ref={list}
        className={styles.history}
        role="log"
        aria-label={words.messages}
      >
        {state.hasOlder && (
          <button
            type="button"
            disabled={!state.online || state.loading}
            className={styles.historyButton}
            onClick={loadOlder}
          >
            {words.older}
          </button>
        )}
        {state.historyError && (
          <button
            type="button"
            className={styles.historyButton}
            disabled={!state.online || state.loading}
            onClick={() => void thread.load(false)}
          >
            {words.historyError}
          </button>
        )}
        {!state.messages.length && !state.pending && !state.historyError && (
          <p className={styles.empty}>
            {state.loading ? words.loading : words.empty}
          </p>
        )}
        {state.messages.map((message, index) => (
          <article
            key={message.id}
            className={styles.message}
            data-mine={message.role === role}
            aria-label={message.role === role ? text.you : other}
          >
            <p>
              {message.role !== role &&
                state.messages[index - 1]?.role !== message.role && (
                  <span className={styles.author}>{other}</span>
                )}
              <span>{message.body}</span>
              {message.anchor && (
                <button
                  className={styles.anchor}
                  type="button"
                  onClick={() => message.anchor && openAnchor(message.anchor)}
                >
                  {words.openPage(pageNumber(message.anchor.pageId))}
                </button>
              )}
            </p>
          </article>
        ))}
        {state.pending && (
          <article className={styles.message} data-mine="true">
            <p>{state.pending.body}</p>
            <small>
              {state.sendError || !state.online ? words.unsent : words.sending}
            </small>
            {state.sendError && (
              <button
                type="button"
                disabled={!state.online}
                onClick={() => void thread.retry()}
              >
                {words.retry}
              </button>
            )}
          </article>
        )}
      </div>
      <form className={styles.composer} onSubmit={send}>
        <textarea
          aria-label={words.input}
          placeholder={words.input}
          value={draft}
          maxLength={500}
          rows={2}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key !== "Enter" ||
              event.shiftKey ||
              event.nativeEvent.isComposing
            )
              return;
            event.preventDefault();
            if (canSend) event.currentTarget.form?.requestSubmit();
          }}
        />
        <button type="submit" disabled={!canSend}>
          {words.send}
        </button>
      </form>
    </section>
  );
}
