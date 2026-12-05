import { useCallback, useEffect, useState, type FormEvent } from "react";
import ui from "../../classroom.module.css";
import { Dashboard } from "./Dashboard";
import { sendAdminRequest } from "./adminRequest";
import { BrandFooter, useBrand } from "../brand/Brand";
import styles from "./admin.module.css";

type Session = { username: string };

export function Admin() {
  const brand = useBrand();
  const [session, setSession] = useState<Session | null>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const expireSession = useCallback(() => {
    setSession(null);
    setNotice("Phiên quản trị đã hết. Hãy đăng nhập lại.");
  }, []);

  useEffect(() => {
    document.title = brand
      ? `${brand.name} · Quản trị lớp học`
      : "Quản trị lớp học";
  }, [brand]);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/v1/session", { signal: controller.signal })
      .then(async (response) =>
        setSession(response.ok ? ((await response.json()) as Session) : null),
      )
      .catch(() => {
        if (!controller.signal.aborted) setSession(null);
      });
    return () => controller.abort();
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = new FormData(form);
    setBusy(true);
    setNotice("");
    try {
      const response = await sendAdminRequest("login", "POST", {
        username: input.get("username"),
        password: input.get("password"),
      });
      if (response.status === 401) {
        setNotice("Tên đăng nhập hoặc mật khẩu chưa đúng.");
        return;
      }
      if (response.status === 429) {
        setNotice("Đã thử quá nhiều lần. Hãy đợi một phút.");
        return;
      }
      if (!response.ok) throw new Error();
      form.reset();
      setSession((await response.json()) as Session);
    } catch {
      setNotice("Chưa đăng nhập được. Hãy thử lại.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setNotice("");
    try {
      const response = await sendAdminRequest("logout", "POST");
      if (!response.ok) throw new Error();
      setSession(null);
    } catch {
      setNotice("Chưa đăng xuất được. Hãy thử lại.");
    } finally {
      setBusy(false);
    }
  }

  if (session)
    return (
      <Dashboard
        username={session.username}
        brandName={brand?.name}
        busy={busy}
        notice={notice}
        signOut={() => void signOut()}
        expired={expireSession}
      />
    );
  return (
    <main className={styles.signIn}>
      <section className={`${ui.panel} ${styles.signInCard}`}>
        {brand && (
          <a className={styles.signInBrand} href="/">
            <img src="/brand/mathbook-mark.png" width="40" height="40" alt="" />
            {brand.name}
          </a>
        )}
        <h1>Đăng nhập quản trị</h1>
        {session === undefined ? (
          <p role="status">Đang kiểm tra phiên đăng nhập…</p>
        ) : (
          <form onSubmit={signIn}>
            <label>
              Tên đăng nhập
              <input
                name="username"
                autoComplete="username"
                maxLength={32}
                required
              />
            </label>
            <label>
              Mật khẩu
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                maxLength={128}
                required
              />
            </label>
            <button className={ui.primary} disabled={busy}>
              {busy ? "Đang đăng nhập…" : "Đăng nhập"}
            </button>
          </form>
        )}
        {notice && (
          <p className={ui.notice} role="status">
            {notice}
          </p>
        )}
        <BrandFooter language="vi" showBrand={false} />
      </section>
    </main>
  );
}
