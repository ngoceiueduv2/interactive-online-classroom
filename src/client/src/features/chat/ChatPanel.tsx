import {
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import type { RoomWords } from "../classroom/roomLanguage";
import { ControlIcon } from "../classroom/ControlIcon";
import { chatQueueLimit, type ChatAnchor, type ChatThread } from "./ChatThread";
import styles from "./chatPanel.module.css";

export function ChatPanel({
  thread,
  role,
  other,
  text,
  anchor,
  pageLabel,
  openAnchor,
  discussion,
  setDiscussion,
  discussionOutlet,
  discussionLabel,
  discussionUnavailable,
}: {
  thread: ChatThread;
  role: "teacher" | "student";
  other: string;
  text: RoomWords;
  anchor?: ChatAnchor;
  pageLabel: (anchor: ChatAnchor) => string | undefined;
  openAnchor: (anchor: ChatAnchor) => void;
  discussion: boolean;
  setDiscussion?: (visible: boolean) => void;
  discussionOutlet: (element: HTMLDivElement | null) => void;
  discussionLabel: string;
  discussionUnavailable: string;
}) {
  const state = useSyncExternalStore(thread.subscribe, thread.snapshot);
  const [draft, setDraft] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const olderHeight = useRef<number | undefined>(undefined);
  const nearBottom = useRef(true);
  const newest = useRef(0);
  const [unread, setUnread] = useState(false);
  const words = text.chat;
  const clock = new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
  const canSend = state.pending.length < chatQueueLimit && !!draft.trim();

  useLayoutEffect(() => {
    if (!list.current) return;
    const ordinal = state.messages.at(-1)?.ordinal ?? 0;
    const received = ordinal > newest.current;
    newest.current = ordinal;
    if (olderHeight.current !== undefined) {
      if (!state.loading) {
        list.current.scrollTop +=
          list.current.scrollHeight - olderHeight.current;
        olderHeight.current = undefined;
      }
      return;
    }
    if (nearBottom.current) list.current.scrollTop = list.current.scrollHeight;
    else if (received) setUnread(true);
  }, [state.messages, state.loading, state.pending, discussion]);

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (thread.send(draft, anchor)) setDraft("");
  }

  function loadOlder() {
    olderHeight.current = list.current?.scrollHeight;
    void thread.load(true);
  }

  function goToLatest() {
    const thread = list.current;
    if (!thread) return;
    thread.scrollTop = thread.scrollHeight;
    nearBottom.current = true;
    setUnread(false);
  }

  function anchorButton(anchor: ChatAnchor) {
    const page = pageLabel(anchor) ?? anchor.pageId;
    const number =
      anchor.questionId?.match(/^q(\d+)$/i)?.[1] ?? anchor.questionId;
    return (
      <button
        className={styles.anchor}
        type="button"
        onClick={() => openAnchor(anchor)}
        aria-label={words.openPage(page)}
        title={words.location(page, number)}
      >
        <ControlIcon name="navigate" />
      </button>
    );
  }

  return (
    <section className={styles.chat} aria-label={words.title}>
      <header className={styles.header}>
        {setDiscussion ? (
          <>
            <button
              type="button"
              aria-pressed={!discussion}
              onClick={() => setDiscussion(false)}
            >
              <ControlIcon name="chat" />
              {words.title}
            </button>
            <button
              type="button"
              aria-label={discussionLabel}
              title={discussionLabel}
              aria-pressed={discussion}
              onClick={() => setDiscussion(true)}
            >
              <ControlIcon name="note" />
              {text.documentNotes}
            </button>
          </>
        ) : (
          <h2>{words.title}</h2>
        )}
      </header>
      <div className={styles.thread} hidden={discussion}>
        <div
          ref={list}
          className={styles.history}
          role="log"
          tabIndex={0}
          aria-label={words.messages}
          onScroll={(event) => {
            const { scrollHeight, clientHeight, scrollTop } =
              event.currentTarget;
            nearBottom.current = scrollHeight - clientHeight - scrollTop < 36;
            if (nearBottom.current) setUnread(false);
          }}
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
          {!state.messages.length &&
            !state.pending.length &&
            !state.historyError && (
              <p className={styles.empty}>
                {state.loading ? words.loading : words.empty}
              </p>
            )}
          {state.messages.map((message, index) => {
            const previous = state.messages[index - 1];
            const time = new Date(message.createdAt);
            const grouped =
              previous?.role === message.role &&
              +time - Date.parse(previous.createdAt) < 120_000;
            return (
              <article
                key={message.id}
                className={styles.message}
                data-grouped={grouped}
                aria-label={message.role === role ? text.you : other}
              >
                {!grouped && (
                  <div className={styles.metadata}>
                    <strong>{message.role === role ? text.you : other}</strong>
                    <time dateTime={message.createdAt}>
                      {clock.format(time)}
                    </time>
                  </div>
                )}
                <p>
                  <span>{message.body}</span>
                  {message.anchor && anchorButton(message.anchor)}
                </p>
              </article>
            );
          })}
          {state.pending.map((pending, index) => (
            <article key={pending.id} className={styles.message}>
              <p>
                {pending.body}
                {pending.anchor && anchorButton(pending.anchor)}
              </p>
              <small>
                {index === 0 && state.sendError
                  ? words.unsent
                  : state.sending === pending.id
                    ? words.sending
                    : words.queued}
              </small>
              {index === 0 && state.sendError && (
                <button
                  type="button"
                  disabled={!state.online}
                  onClick={() => void thread.retry()}
                >
                  {words.retry}
                </button>
              )}
            </article>
          ))}
        </div>
        {unread && (
          <button
            type="button"
            className={styles.historyButton}
            onClick={goToLatest}
          >
            {words.newMessages}
          </button>
        )}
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
          <button
            type="submit"
            disabled={!canSend}
            aria-label={words.send}
            title={words.send}
          >
            <ControlIcon name="send" />
          </button>
        </form>
        {state.storageError && <p role="alert">{words.storageError}</p>}
        {state.pending.length >= chatQueueLimit && (
          <p role="status">{words.queueFull}</p>
        )}
      </div>
      {discussion && (
        <div className={styles.discussion} ref={discussionOutlet}>
          {!anchor && <p className={styles.empty}>{discussionUnavailable}</p>}
        </div>
      )}
    </section>
  );
}
