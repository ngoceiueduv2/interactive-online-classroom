import { createRoot } from "react-dom/client";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Admin } from "./features/admin/Admin";
import { ChatPanel } from "./features/chat/ChatPanel";
import {
  PeerRecording,
  RecordButton,
  RecordingResult,
} from "./features/recording/RecordingControl";
import { Classroom } from "./features/classroom/Classroom";
import { classroomName } from "./features/classroom/className";
import { LanguagePicker } from "./features/classroom/LanguagePicker";
import {
  describeRoomNotice,
  readRoomLanguage,
  rememberRoomLanguage,
  roomText,
  type RoomLanguage,
} from "./features/classroom/roomLanguage";
import { AudioMeter } from "./features/media/AudioMeter";
import { DeviceControl } from "./features/media/DeviceControl";
import type { Place } from "./features/document/LiveStudy";
import type { StudyViewport } from "./features/document/LiveStudy";
import {
  pageLabel,
  type LessonReference,
  type Manifest,
} from "./features/document/contracts";
import styles from "./classroom.module.css";
const LearningDocument = lazy(
  () => import("./features/document/LearningDocument"),
);

function rememberInvitation() {
  const invitation = location.hash.slice(1);
  if (invitation) {
    history.replaceState(null, "", location.pathname);
    if (!/^[\da-f]{64}$/i.test(invitation)) {
      sessionStorage.removeItem("ilw.invite");
      return;
    }
    sessionStorage.setItem("ilw.invite", invitation.toUpperCase());
  }
  return sessionStorage.getItem("ilw.invite")?.toUpperCase();
}

function makeClassroom(token: string) {
  const key = "ilw.seat." + token;
  const resume = sessionStorage.getItem(key) ?? crypto.randomUUID();
  sessionStorage.setItem(key, resume);
  return new Classroom(token, resume);
}

const documentKey = (book: LessonReference) =>
  book.documentId ?? `${book.id}/v${book.version}`;

function rememberedPage(key: string) {
  try {
    return localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

function rememberPage(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* The page stays open in this tab. */
  }
}

function Media({
  stream,
  muted = false,
  audio = false,
}: {
  stream?: MediaStream;
  muted?: boolean;
  audio?: boolean;
}) {
  const ref = useRef<HTMLMediaElement | null>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream ?? null;
  }, [stream]);
  if (audio)
    return (
      <audio
        ref={(node) => {
          ref.current = node;
        }}
        autoPlay
      />
    );
  return (
    <video
      ref={(node) => {
        ref.current = node;
      }}
      autoPlay
      playsInline
      muted={muted}
    />
  );
}

function Room({ classroom }: { classroom: Classroom }) {
  const view = useSyncExternalStore(classroom.subscribe, classroom.snapshot);
  const [language, setLanguage] = useState(readRoomLanguage);
  const [showDocument, setShowDocument] = useState(true);
  const [showPdfDuringShare, setShowPdfDuringShare] = useState(true);
  const [chosenDocument, setChosenDocument] = useState<string>();
  const [shownPdf, setShownPdf] = useState<string>();
  const [manifest, setManifest] = useState<Manifest>();
  const openingChatAnchor = useRef(false);
  const publishViewport = useCallback(
    (viewport: StudyViewport) => {
      if (!openingChatAnchor.current) classroom.live.viewport(viewport);
    },
    [classroom],
  );
  const [following, setFollowing] = useState(true);
  const [locationInBook, setLocation] = useState<Place & { bookKey: string }>();
  const [composing, setComposing] = useState(false);
  const text = roomText[language];
  const notice = describeRoomNotice(view.notice, text);
  const room = view.room;
  const owner = room?.state.shareOwner;
  const sharing = view.phase === "joined" && !!owner;
  const books = room?.documents ?? (room?.document ? [room.document] : []);
  const historyKey = room ? `ilw.page.${room.workspaceId}.${room.role}` : "";
  const follow = room?.role === "student" && following && !composing;
  const focus = follow ? room?.state.focus : undefined;
  const preferredBook =
    focus?.documentId ??
    chosenDocument ??
    (historyKey && rememberedPage(historyKey));
  const book =
    books.find((item) => documentKey(item) === preferredBook) ?? room?.document;
  const bookKey = book ? documentKey(book) : "";
  const lastPageKey = `${historyKey}.${bookKey}`;
  const tabTitle = room
    ? [
        classroomName(
          room.workspaceId,
          room.label,
          language === "vi" ? "Lớp" : "Class",
        ),
        room.teacherName,
        room.studentName,
      ].join(" | ")
    : text.title;
  const changeLanguage = (next: RoomLanguage) => {
    setLanguage(next);
    rememberRoomLanguage(next);
  };
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = tabTitle;
  }, [language, tabTitle]);
  useEffect(() => classroom.resume(), [classroom]);
  useEffect(() => {
    if (book) classroom.openDocument(book);
  }, [book, classroom]);
  useEffect(() => {
    if (!sharing) setShowPdfDuringShare(true);
  }, [sharing]);

  const languagePicker = (
    <LanguagePicker
      language={language}
      label={text.language}
      onChange={changeLanguage}
    />
  );
  if (!room)
    return (
      <main className={styles.entry}>
        <section className={styles.panel}>
          <div className={styles.joinTitle}>
            <h1>{text.joinTitle}</h1>
            {languagePicker}
          </div>
          <p>{text.joinHelp}</p>
          <button
            className={styles.primary}
            disabled={view.phase !== "idle"}
            onClick={() => void classroom.join()}
          >
            {view.phase === "joining" ? text.joining : text.join}
          </button>
          {notice && (
            <p role="status" className={styles.notice}>
              {notice}
            </p>
          )}
          <RecordingResult recorder={classroom.recording} text={text} />
        </section>
      </main>
    );

  const mine = room.role === "teacher" ? room.teacherName : room.studentName;
  const other = room.role === "teacher" ? room.studentName : room.teacherName;
  const peerOnline =
    room.role === "teacher"
      ? room.state.studentOnline
      : room.state.teacherOnline;
  const mineSharing = owner === room.role;
  const peerSharing = !!owner && !mineSharing;
  const reading =
    !!book && (sharing ? showPdfDuringShare && showDocument : showDocument);
  const previousPage = rememberedPage(lastPageKey);
  const readTarget =
    focus ??
    (locationInBook?.bookKey === bookKey ? locationInBook : undefined) ??
    (previousPage ? { pageId: previousPage, questionId: null } : undefined);
  const documentLabel = language === "vi" ? "Tài liệu" : "Document";
  const stage = mineSharing ? view.screen : view.remoteVideo;
  const connected =
    view.phase === "joined" && peerOnline && view.media === "connected";
  const status =
    view.phase === "reconnecting"
      ? text.reconnecting
      : !peerOnline
        ? text.waiting
        : connected
          ? text.connected
          : text.connecting;

  return (
    <main className={styles.room} aria-label={text.title}>
      <div className={styles.stageFrame}>
        <section
          className={styles.stage}
          aria-label={reading ? documentLabel : text.screen}
        >
          {book && (
            <Suspense
              fallback={
                reading ? <div role="status">{documentLabel}…</div> : null
              }
            >
              <LearningDocument
                key={bookKey}
                lesson={book}
                workspace={classroom.learning}
                live={classroom.live}
                role={room.role}
                language={language}
                active={reading}
                canPrefetch={
                  view.phase === "joined" && !view.constrained && !sharing
                }
                onManifest={setManifest}
                onLessonAudio={classroom.onLessonAudio}
                listening={
                  room.state.listening?.documentId === book.documentId
                    ? room.state.listening
                    : undefined
                }
                viewport={
                  follow &&
                  room.state.viewport &&
                  (room.state.viewport.documentId ?? null) ===
                    (book.documentId ?? null)
                    ? room.state.viewport
                    : undefined
                }
                onViewport={
                  room.role === "teacher" ? publishViewport : undefined
                }
                onZoom={
                  room.role === "student"
                    ? () => setFollowing(false)
                    : undefined
                }
                pageId={readTarget?.pageId}
                question={readTarget?.questionId}
                onComposition={setComposing}
                onPage={(pageId) => {
                  openingChatAnchor.current = false;
                  if (room.role === "student") setFollowing(false);
                  setLocation({ bookKey, pageId, questionId: null });
                }}
                onShown={(pageId) => {
                  setShownPdf(pageId);
                  rememberPage(lastPageKey, pageId);
                  rememberPage(historyKey, bookKey);
                  setLocation((current) =>
                    current?.pageId === pageId && current.bookKey === bookKey
                      ? current
                      : { bookKey, pageId, questionId: null },
                  );
                  if (!openingChatAnchor.current || room.role === "student")
                    classroom.live.visit(pageId);
                }}
                onFocus={(pageId, questionId, independent) => {
                  openingChatAnchor.current = false;
                  if (independent && room.role === "student")
                    setFollowing(false);
                  setLocation({ bookKey, pageId, questionId });
                  classroom.live.visit(
                    pageId,
                    room.role === "teacher" ? questionId : null,
                  );
                }}
                extra={(manifest) => (
                  <>
                    {books.length > 1 && (
                      <select
                        aria-label={
                          language === "vi"
                            ? "Tài liệu của lớp"
                            : "Class documents"
                        }
                        value={bookKey}
                        onChange={(event) => {
                          openingChatAnchor.current = false;
                          setChosenDocument(event.currentTarget.value);
                          rememberPage(historyKey, event.currentTarget.value);
                          if (room.role === "student") setFollowing(false);
                          setLocation(undefined);
                        }}
                      >
                        {books.map((item) => (
                          <option
                            key={documentKey(item)}
                            value={documentKey(item)}
                          >
                            {item.title} · v{item.version}
                          </option>
                        ))}
                      </select>
                    )}
                    {room.role === "student" ? (
                      <button
                        type="button"
                        aria-pressed={following}
                        onClick={() => setFollowing((value) => !value)}
                      >
                        {following
                          ? language === "vi"
                            ? "Đang theo giáo viên"
                            : "Following teacher"
                          : language === "vi"
                            ? "Về trang giáo viên"
                            : "Go to teacher's page"}
                      </button>
                    ) : (
                      room.state.studentPage &&
                      (!room.state.studentDocumentId ||
                        room.state.studentDocumentId === book.documentId) && (
                        <span>
                          {language === "vi"
                            ? "Học sinh ở trang "
                            : "Student is on page "}
                          {pageLabel(manifest, room.state.studentPage)}
                        </span>
                      )
                    )}
                  </>
                )}
              />
            </Suspense>
          )}
          {sharing && stage && !reading ? (
            <Media
              key={mineSharing ? "local-share" : "remote-share"}
              stream={stage}
              muted
            />
          ) : !reading ? (
            <div className={styles.empty}>
              <h2>{sharing ? text.openingScreen : text.screen}</h2>
              {!sharing && !book && <p>{text.noDocument}</p>}
            </div>
          ) : null}
          {sharing && (
            <div className={styles.badge}>
              {mineSharing ? text.myShare : text.otherShare(other)}
              {mineSharing && view.videoPaused ? " · " + text.paused : ""}
            </div>
          )}
        </section>
        {notice && (
          <p className={styles.roomNotice} role="status">
            {notice}
          </p>
        )}
        <div className={styles.dock}>
          <RecordingResult recorder={classroom.recording} text={text} />
          <nav className={styles.toolbar} aria-label={text.controls}>
            {view.linkOffline && (
              <button type="button" onClick={() => void classroom.reconnect()}>
                {language === "vi" ? "Kết nối lại" : "Reconnect"}
              </button>
            )}
            {book && (
              <button
                type="button"
                aria-pressed={reading}
                onClick={() =>
                  sharing
                    ? (setShowDocument(true), setShowPdfDuringShare(!reading))
                    : setShowDocument(!reading)
                }
              >
                {sharing
                  ? reading
                    ? language === "vi"
                      ? "Xem màn hình"
                      : "View screen"
                    : language === "vi"
                      ? "Về sách"
                      : "Back to book"
                  : documentLabel}
              </button>
            )}
            <DeviceControl
              kind="mic"
              text={text}
              input={view.inputs.mic}
              meter={
                <AudioMeter
                  activity={classroom.audioActivity}
                  slot="local"
                  label={text.inputLevel}
                />
              }
              active={!view.muted}
              disabled={view.phase !== "joined"}
              toggle={() => void classroom.toggleMic()}
              refresh={() => void classroom.refreshInputs()}
              allowList={() => void classroom.allowInputList("mic")}
              select={(id) => void classroom.selectInput("mic", id)}
            />
            <DeviceControl
              kind="camera"
              text={text}
              input={view.inputs.camera}
              active={!!view.camera}
              disabled={view.phase !== "joined"}
              toggleDisabled={mineSharing}
              toggle={() => void classroom.toggleCamera()}
              refresh={() => void classroom.refreshInputs()}
              allowList={() => void classroom.allowInputList("camera")}
              select={(id) => void classroom.selectInput("camera", id)}
            />
            {mineSharing ? (
              <button
                className={styles.primary}
                onClick={() => void classroom.stopShare()}
              >
                {text.stopShare}
              </button>
            ) : (
              <button
                className={styles.primary}
                disabled={!connected || peerSharing || view.picking}
                onClick={() => void classroom.startShare()}
              >
                {view.picking ? text.picking : text.share}
              </button>
            )}
            <RecordButton recorder={classroom.recording} text={text} />
            <button
              className={styles.leave}
              onClick={() => void classroom.leave()}
            >
              {text.leave}
            </button>
          </nav>
        </div>
      </div>
      <aside className={styles.participants} aria-label={text.participants}>
        <div className={styles.statusLine}>
          <div className={styles.status} role="status">
            <i aria-hidden="true" className={connected ? styles.online : ""} />
            <span>{status}</span>
          </div>
          {languagePicker}
        </div>
        <div className={styles.participantList}>
          <div className={styles.tile}>
            <div>
              {view.camera && !mineSharing ? (
                <Media stream={view.camera} muted />
              ) : (
                <Avatar name={mine} />
              )}
            </div>
            <footer>
              <span title={mine}>
                {mine} <small>({text.you})</small>
              </span>
              <AudioMeter
                activity={classroom.audioActivity}
                slot="local"
                label={text.audioLevel(mine)}
              />
            </footer>
          </div>
          <div className={styles.tile}>
            <div>
              {connected && view.remoteVideo && !peerSharing ? (
                <Media stream={view.remoteVideo} muted />
              ) : (
                <Avatar name={other} />
              )}
            </div>
            <footer>
              <span title={other}>{other}</span>
              <PeerRecording
                recorder={classroom.recording}
                text={text}
                name={other}
              />
              <AudioMeter
                activity={classroom.audioActivity}
                slot="remote"
                label={text.audioLevel(other)}
              />
            </footer>
          </div>
        </div>
        <ChatPanel
          thread={classroom.chat}
          role={room.role}
          other={other}
          text={text}
          anchor={
            reading && shownPdf && locationInBook?.bookKey === bookKey
              ? {
                  pageId: shownPdf,
                  documentId: book?.documentId,
                  questionId:
                    readTarget?.pageId === shownPdf
                      ? readTarget.questionId
                      : null,
                }
              : undefined
          }
          pageLabel={(anchor) => {
            const target = anchor.documentId
              ? books.find((item) => item.documentId === anchor.documentId)
              : room.document;
            return target &&
              manifest?.lessonId === target.id &&
              manifest.version === target.version
              ? pageLabel(manifest, anchor.pageId)
              : undefined;
          }}
          openAnchor={(anchor) => {
            const target = anchor.documentId
              ? books.find((item) => item.documentId === anchor.documentId)
              : room.document;
            if (!target) return;
            openingChatAnchor.current = true;
            if (room.role === "student") setFollowing(false);
            if (sharing) setShowPdfDuringShare(true);
            setShowDocument(true);
            setChosenDocument(documentKey(target));
            rememberPage(historyKey, documentKey(target));
            setLocation({ ...anchor, bookKey: documentKey(target) });
          }}
        />
      </aside>
      <Media stream={view.remoteAudio} audio />
    </main>
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <span className={styles.avatar} aria-hidden="true">
      {name.trim().split(/\s+/).at(-1)?.slice(0, 1).toLocaleUpperCase("vi")}
    </span>
  );
}

const root = createRoot(document.getElementById("root")!);
if (location.pathname === "/room") {
  let activeToken: string | undefined;
  let activeRoom: Classroom | undefined;
  let navigation = 0;
  function renderRoom() {
    const token = rememberInvitation();
    if (token && token === activeToken) return;
    void activeRoom?.leave();
    activeToken = token;
    activeRoom = token ? makeClassroom(token) : undefined;
    const invitationText = roomText[readRoomLanguage()];
    root.render(
      activeRoom ? (
        <Room key={++navigation} classroom={activeRoom} />
      ) : (
        <main className={styles.entry}>
          <section className={styles.panel}>
            <h1>{invitationText.missingTitle}</h1>
            <p>{invitationText.missingHelp}</p>
          </section>
        </main>
      ),
    );
  }
  renderRoom();
  window.addEventListener("hashchange", renderRoom);
} else {
  root.render(<Admin />);
}
