import { createRoot } from "react-dom/client";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { Classroom } from "./features/classroom/Classroom";
import styles from "./classroom.module.css";

type Links = { teacherPath: string; studentPath: string };

function rememberInvitation() {
  const invitation = location.hash.slice(1);
  if (invitation) history.replaceState(null, "", location.pathname);
  if (/^[\da-f]{64}$/i.test(invitation))
    sessionStorage.setItem("ilw.invite", invitation);
  const token = invitation || sessionStorage.getItem("ilw.invite");
  if (!token || !/^[\da-f]{64}$/i.test(token)) return;
  const key = "ilw.seat." + token;
  const resume = sessionStorage.getItem(key) ?? crypto.randomUUID();
  sessionStorage.setItem(key, resume);
  return new Classroom(token, resume);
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

function Setup() {
  const [links, setLinks] = useState<Links>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setNotice("");
    setLinks(undefined);
    try {
      const response = await fetch("/api/v1/workspaces", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Classroom-Setup": String(values.get("secret")),
        },
        body: JSON.stringify({
          teacherName: values.get("teacher"),
          studentName: values.get("student"),
        }),
      });
      if (response.status === 401) {
        setNotice("Mã quản trị chưa đúng.");
        return;
      }
      if (response.status === 429) {
        setNotice("Đã thử quá nhiều lần. Hãy đợi một phút.");
        return;
      }
      if (!response.ok) throw new Error();
      setLinks((await response.json()) as Links);
      form.reset();
    } catch {
      setNotice("Chưa tạo được phòng. Hãy kiểm tra cấu hình và thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.entry}>
      <section className={styles.panel}>
        <h1>Tạo phòng học</h1>
        <p>Cấp link riêng cho giáo viên và học sinh.</p>
        <form onSubmit={submit}>
          <label>
            Tên giáo viên
            <input name="teacher" maxLength={100} required />
          </label>
          <label>
            Tên học sinh
            <input name="student" maxLength={100} required />
          </label>
          <label>
            Mã quản trị
            <input name="secret" type="password" autoComplete="off" required />
          </label>
          <button className={styles.primary} disabled={busy}>
            {busy ? "Đang tạo…" : "Tạo phòng"}
          </button>
        </form>
        {notice && (
          <p role="status" className={styles.notice}>
            {notice}
          </p>
        )}
        {links && (
          <div className={styles.links}>
            <Invite label="Giáo viên" path={links.teacherPath} />
            <Invite label="Học sinh" path={links.studentPath} />
          </div>
        )}
      </section>
    </main>
  );
}

function Invite({ label, path }: { label: string; path: string }) {
  const [copied, setCopied] = useState(false);
  const url = new URL(path, location.origin).href;
  return (
    <div>
      <strong>{label}</strong>
      <input
        aria-label={"Link " + label.toLowerCase()}
        value={url}
        readOnly
        onFocus={(event) => event.target.select()}
      />
      <button
        onClick={() =>
          void navigator.clipboard
            .writeText(url)
            .then(() => setCopied(true))
            .catch(() => setCopied(false))
        }
      >
        {copied ? "Đã sao chép" : "Sao chép link"}
      </button>
    </div>
  );
}

function Room({ classroom }: { classroom: Classroom }) {
  const view = useSyncExternalStore(classroom.subscribe, classroom.snapshot);
  const room = view.room;
  if (!room)
    return (
      <main className={styles.entry}>
        <section className={styles.panel}>
          <h1>Tham gia phòng học</h1>
          <p>Bạn có thể bật mic và chọn màn hình chia sẻ sau khi vào phòng.</p>
          <button
            className={styles.primary}
            disabled={view.phase !== "idle"}
            onClick={() => void classroom.join()}
          >
            {view.phase === "joining" ? "Đang vào phòng…" : "Vào phòng"}
          </button>
          {view.notice && (
            <p role="status" className={styles.notice}>
              {view.notice}
            </p>
          )}
        </section>
      </main>
    );

  const mine = room.role === "teacher" ? room.teacherName : room.studentName;
  const other = room.role === "teacher" ? room.studentName : room.teacherName;
  const peerOnline =
    room.role === "teacher"
      ? room.state.studentOnline
      : room.state.teacherOnline;
  const owner = room.state.shareOwner;
  const mineSharing = owner === room.role;
  const peerSharing = !!owner && !mineSharing;
  const sharing = view.phase === "joined" && !!owner;
  const stage = mineSharing ? view.screen : view.remoteVideo;
  const connected =
    view.phase === "joined" && peerOnline && view.media === "connected";
  const status =
    view.phase === "reconnecting"
      ? "Đang kết nối lại"
      : !peerOnline
        ? "Đang chờ người còn lại"
        : connected
          ? "Đã kết nối"
          : "Đang kết nối âm thanh và hình ảnh";

  return (
    <main className={styles.room}>
      <header className={styles.header}>
        <div>
          <h1>Phòng học 1–1</h1>
          <p>
            {room.teacherName} · {room.studentName}
          </p>
        </div>
        <span className={styles.status} role="status">
          <i className={connected ? styles.online : ""} />
          {status}
        </span>
      </header>
      <div className={styles.workspace}>
        <section className={styles.stage} aria-label="Màn hình chia sẻ">
          {sharing && stage ? (
            <Media
              key={mineSharing ? "local-share" : "remote-share"}
              stream={stage}
              muted
            />
          ) : (
            <div className={styles.empty}>
              <h2>{sharing ? "Đang mở màn hình…" : "Màn hình chia sẻ"}</h2>
              {!sharing && (
                <p>
                  {connected
                    ? "Giáo viên hoặc học sinh có thể bắt đầu chia sẻ."
                    : "Màn hình sẽ hiện khi cả hai đã kết nối."}
                </p>
              )}
            </div>
          )}
          {sharing && (
            <div className={styles.badge}>
              {mineSharing ? "Bạn đang chia sẻ" : other + " đang chia sẻ"}
              {mineSharing && view.videoPaused
                ? " · Đang tạm dừng hình vì mạng yếu"
                : ""}
            </div>
          )}
        </section>
        <aside className={styles.participants} aria-label="Người tham gia">
          <div className={styles.tile}>
            <div>
              {view.camera && !mineSharing ? (
                <Media stream={view.camera} muted />
              ) : (
                <Avatar name={mine} />
              )}
            </div>
            <p>
              {mine} <small>(bạn)</small>
            </p>
          </div>
          <div className={styles.tile}>
            <div>
              {connected && view.remoteVideo && !peerSharing ? (
                <Media stream={view.remoteVideo} muted />
              ) : (
                <Avatar name={other} />
              )}
            </div>
            <p>{other}</p>
          </div>
        </aside>
      </div>
      <Media stream={view.remoteAudio} audio />
      {view.notice && (
        <p className={styles.notice} role="status">
          {view.notice}
        </p>
      )}
      <nav className={styles.toolbar} aria-label="Điều khiển phòng học">
        <button
          disabled={view.phase !== "joined"}
          onClick={() => void classroom.toggleMic()}
        >
          {view.muted ? "Bật mic" : "Tắt mic"}
        </button>
        <button
          disabled={view.phase !== "joined" || mineSharing}
          onClick={() => void classroom.toggleCamera()}
        >
          {view.camera ? "Tắt camera" : "Bật camera"}
        </button>
        {mineSharing ? (
          <button
            className={styles.primary}
            onClick={() => void classroom.stopShare()}
          >
            Dừng chia sẻ
          </button>
        ) : (
          <button
            className={styles.primary}
            disabled={!connected || peerSharing || view.picking}
            onClick={() => void classroom.startShare()}
          >
            {view.picking ? "Đang chọn màn hình…" : "Chia sẻ màn hình"}
          </button>
        )}
        <button className={styles.leave} onClick={() => void classroom.leave()}>
          Rời phòng
        </button>
      </nav>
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

const roomPath = location.pathname === "/room";
const classroom = roomPath ? rememberInvitation() : undefined;
createRoot(document.getElementById("root")!).render(
  roomPath ? (
    classroom ? (
      <Room classroom={classroom} />
    ) : (
      <main className={styles.entry}>
        <section className={styles.panel}>
          <h1>Cần link vào phòng</h1>
          <p>Hãy mở link riêng được cấp cho bạn.</p>
        </section>
      </main>
    )
  ) : (
    <Setup />
  ),
);
