import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ChatPanel } from "../chat/ChatPanel";
import { RoomEntry } from "./RoomEntry";
import type { Classroom } from "./Classroom";
import { classroomName } from "./className";
import { LanguagePicker } from "./LanguagePicker";
import {
  describeRoomNotice,
  readRoomLanguage,
  rememberRoomLanguage,
  roomText,
  type RoomLanguage,
} from "./roomLanguage";
import type { Place } from "../document/LiveStudy";
import type { StudyViewport } from "../document/LiveStudy";
import { pageLabel, type Manifest } from "../document/contracts";
import styles from "../../classroom.module.css";
import { RoomControlsBar } from "./RoomControlsBar";
import { Media, ParticipantTiles, StageMedia } from "./RoomMedia";
import { RoomBookSelect, documentKey } from "./RoomBookSelect";
import { RoomSettings } from "./RoomSettings";

const LearningDocument = lazy(() => import("../document/LearningDocument"));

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

export function RoomView({ classroom }: { classroom: Classroom }) {
  const view = useSyncExternalStore(classroom.subscribe, classroom.snapshot);
  const [language, setLanguage] = useState(readRoomLanguage);
  const [showBookDuringShare, setShowBookDuringShare] = useState(false);
  const [discussion, showDiscussion] = useState(false);
  const [discussionOutlet, setDiscussionOutlet] =
    useState<HTMLDivElement | null>(null);
  const [chosenDocument, setChosenDocument] = useState<string>();
  const [shownPdf, setShownPdf] = useState<string>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const [manifest, setManifest] = useState<Manifest>();
  const publishViewport = useCallback(
    (viewport: StudyViewport) => classroom.live.viewport(viewport),
    [classroom],
  );
  const [locationInBook, setLocation] = useState<
    Place & { bookKey: string; scrollToQuestion?: boolean }
  >();
  const [teacherViewport, setTeacherViewport] = useState<StudyViewport>();
  const lastTeacherView = useRef<string | undefined>(undefined);
  const hasSyncedTeacher = useRef(false);
  const [composing, setComposing] = useState(false);
  const text = roomText[language];
  const notice = describeRoomNotice(view.notice, text);
  const room = view.room;
  const owner = room?.state.shareOwner;
  const sharing = view.phase === "joined" && !!owner;
  const books = room?.documents ?? (room?.document ? [room.document] : []);
  const historyKey = room ? `ilw.page.${room.workspaceId}.${room.role}` : "";
  const teacherPresent = room?.state.teacherOnline === true;
  const followsTeacher = room?.role === "student" && teacherPresent;
  const selfStudy =
    room?.role === "student" &&
    !teacherPresent &&
    room.state.teacherReserved === false &&
    room.state.tutorMode !== "off" &&
    !view.linkOffline &&
    view.phase === "joined";
  const focus = followsTeacher ? room?.state.focus : undefined;
  const preferredBook =
    chosenDocument ?? (historyKey && rememberedPage(historyKey));
  const book =
    books.find((item) => documentKey(item) === preferredBook) ?? room?.document;
  const bookKey = book ? documentKey(book) : "";
  const lastPageKey = `${historyKey}.${bookKey}`;
  const tabTitle = room
    ? classroomName(
        room.workspaceId,
        room.label,
        language === "vi" ? "Lớp" : "Class",
      )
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
    setShowBookDuringShare(false);
  }, [owner]);
  useLayoutEffect(() => {
    if (!followsTeacher || view.phase !== "joined") {
      if (lastTeacherView.current !== undefined) {
        lastTeacherView.current = undefined;
        setTeacherViewport(undefined);
      }
      return;
    }
    if (composing || !focus) return;
    const selected = focus.documentId
      ? books.find((item) => item.documentId === focus.documentId)
      : room?.document;
    if (!selected) return;
    const key = documentKey(selected);
    const publishedViewport = room?.state.viewport;
    const viewport: StudyViewport =
      publishedViewport?.pageId === focus.pageId &&
      (publishedViewport.documentId ?? null) === (focus.documentId ?? null)
        ? publishedViewport
        : {
            pageId: focus.pageId,
            documentId: focus.documentId,
            x: 0,
            y: 0,
            zoom: 0,
          };
    // Room snapshots also change for student activity. Apply only a new teacher view.
    const command = JSON.stringify([
      key,
      focus.pageId,
      focus.questionId,
      viewport.x,
      viewport.y,
      viewport.zoom,
    ]);
    if (lastTeacherView.current === command) return;
    const alreadyAtInitialPage =
      !hasSyncedTeacher.current &&
      bookKey === key &&
      shownPdf === focus.pageId &&
      viewport.x === 0 &&
      viewport.y === 0 &&
      viewport.zoom === 0;
    lastTeacherView.current = command;
    hasSyncedTeacher.current = true;
    setChosenDocument(key);
    setLocation({
      bookKey: key,
      pageId: focus.pageId,
      questionId: focus.questionId,
    });
    setTeacherViewport(alreadyAtInitialPage ? undefined : viewport);
  });

  const languagePicker = (
    <LanguagePicker
      language={language}
      label={text.language}
      onChange={changeLanguage}
    />
  );
  if (!room)
    return (
      <RoomEntry
        classroom={classroom}
        view={view}
        text={text}
        language={language}
        notice={notice}
        languagePicker={languagePicker}
      />
    );

  const mine = room.role === "teacher" ? room.teacherName : room.studentName;
  const other = room.role === "teacher" ? room.studentName : room.teacherName;
  const peerOnline =
    room.role === "teacher"
      ? room.state.studentOnline
      : room.state.teacherOnline;
  const mineSharing = owner === room.role;
  const peerSharing = !!owner && !mineSharing;
  const reading = !!book && (!sharing || showBookDuringShare);
  const previousPage = rememberedPage(lastPageKey);
  const readTarget: (Place & { scrollToQuestion?: boolean }) | undefined =
    (locationInBook?.bookKey === bookKey ? locationInBook : undefined) ??
    (previousPage ? { pageId: previousPage, questionId: null } : undefined);
  const documentLabel = language === "vi" ? "Tài liệu" : "Document";
  const switchStage = reading
    ? language === "vi"
      ? "Xem màn hình"
      : "View screen"
    : language === "vi"
      ? "Về sách"
      : "Back to book";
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
                selfStudy={selfStudy}
                followTeacher={followsTeacher}
                openSettings={openSettings}
                studyMode={room.state.tutorMode}
                discussionOutlet={
                  reading && discussion ? discussionOutlet : null
                }
                openDiscussion={() => showDiscussion(true)}
                language={language}
                active={reading}
                showTitle={books.length === 1}
                canPrefetch={
                  view.phase === "joined" && !view.constrained && !sharing
                }
                onManifest={setManifest}
                onLessonAudio={classroom.onLessonAudio}
                onLessonVideoAudio={classroom.onLessonVideoAudio}
                listening={
                  teacherPresent &&
                  room.state.listening?.documentId === book.documentId
                    ? room.state.listening
                    : undefined
                }
                viewport={
                  followsTeacher &&
                  !composing &&
                  teacherViewport &&
                  (teacherViewport.documentId ?? null) ===
                    (book.documentId ?? null)
                    ? teacherViewport
                    : undefined
                }
                onViewport={
                  room.role === "teacher" ? publishViewport : undefined
                }
                pageId={readTarget?.pageId}
                question={readTarget?.questionId}
                scrollToQuestion={readTarget?.scrollToQuestion}
                onComposition={setComposing}
                onPage={(pageId) => {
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
                  classroom.live.visit(
                    pageId,
                    room.role === "teacher" && readTarget?.pageId === pageId
                      ? readTarget.questionId
                      : null,
                  );
                }}
                onFocus={(pageId, questionId, navigate) => {
                  // Focusing a student's input must not scroll it away during a click.
                  setLocation({
                    bookKey,
                    pageId,
                    questionId,
                    scrollToQuestion:
                      room.role === "teacher" || navigate === true,
                  });
                  classroom.live.visit(
                    pageId,
                    room.role === "teacher" ? questionId : null,
                  );
                }}
                extra={(manifest) => (
                  <>
                    {books.length > 1 && (
                      <RoomBookSelect
                        books={books}
                        book={book}
                        language={language}
                        bookKey={bookKey}
                        locked={followsTeacher}
                        choose={(value) => {
                          setChosenDocument(value);
                          rememberPage(historyKey, value);
                          setLocation(undefined);
                        }}
                      />
                    )}
                    {room.role === "teacher" &&
                      room.state.studentOnline &&
                      room.state.studentPage &&
                      room.state.studentPage !== shownPdf &&
                      (!room.state.studentDocumentId ||
                        room.state.studentDocumentId === book.documentId) && (
                        <span>
                          {language === "vi"
                            ? "Học sinh ở trang "
                            : "Student is on page "}
                          {pageLabel(manifest, room.state.studentPage)}
                        </span>
                      )}
                  </>
                )}
              />
            </Suspense>
          )}
          <StageMedia
            sharing={sharing}
            stage={stage}
            reading={reading}
            mineSharing={mineSharing}
            hasBook={!!book}
            text={text}
            other={other}
            videoPaused={view.videoPaused}
            switchStage={switchStage}
            toggle={() => setShowBookDuringShare(!reading)}
          />
        </section>
        {notice && (
          <p className={styles.roomNotice} role="status">
            {notice}
          </p>
        )}
        <RoomControlsBar
          classroom={classroom}
          view={view}
          text={text}
          language={language}
          connected={connected}
          mineSharing={mineSharing}
          peerSharing={peerSharing}
          openSettings={openSettings}
          settingsOpen={settingsOpen}
        />
      </div>
      <aside className={styles.participants} aria-label={text.participants}>
        <ParticipantTiles
          classroom={classroom}
          view={view}
          text={text}
          connected={connected}
          mine={mine}
          other={other}
          mineSharing={mineSharing}
          peerSharing={peerSharing}
          status={status}
          languagePicker={languagePicker}
        />
        <ChatPanel
          thread={classroom.chat}
          role={room.role}
          other={other}
          text={text}
          discussion={!!book && discussion}
          setDiscussion={book ? showDiscussion : undefined}
          discussionOutlet={setDiscussionOutlet}
          discussionLabel={
            language === "vi" ? "Ghi chú và nhận xét" : "Notes and feedback"
          }
          discussionUnavailable={
            language === "vi"
              ? "Mở sách để xem ghi chú."
              : "Open the book to view notes."
          }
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
            const targetKey = documentKey(target);
            if (sharing) setShowBookDuringShare(true);
            setChosenDocument(targetKey);
            rememberPage(historyKey, targetKey);
            setLocation({ ...anchor, bookKey: targetKey });
            if (targetKey === bookKey && shownPdf === anchor.pageId)
              classroom.live.visit(
                anchor.pageId,
                room.role === "teacher" ? anchor.questionId : null,
              );
          }}
        />
      </aside>
      {settingsOpen && (
        <RoomSettings
          workspace={classroom.learning}
          language={language}
          role={room.role}
          teacherPresent={teacherPresent || room.state.teacherReserved === true}
          studyMode={room.state.tutorMode ?? "off"}
          browserSetupAvailable={
            selfStudy && room.state.tutorMode === "browser"
          }
          pageId={shownPdf}
          recordingToken={
            view.recordingPolicy?.configured
              ? classroom.recordingHistoryToken()
              : undefined
          }
          close={() => setSettingsOpen(false)}
        />
      )}
      <Media
        stream={view.remoteAudio}
        audio
        unblockLabel={
          language === "vi"
            ? "Bấm để nghe tiếng người còn lại"
            : "Click to hear the other person"
        }
      />
    </main>
  );
}
