import { createRoot } from "react-dom/client";
import { Admin } from "./features/admin/Admin";
import { BrandFooter } from "./features/brand/Brand";
import { Classroom } from "./features/classroom/Classroom";
import { RoomView } from "./features/classroom/RoomView";
import { readRoomLanguage, roomText } from "./features/classroom/roomLanguage";
import styles from "./classroom.module.css";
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
    const language = readRoomLanguage();
    const invitationText = roomText[language];
    root.render(
      activeRoom ? (
        <RoomView key={++navigation} classroom={activeRoom} />
      ) : (
        <main className={styles.entry}>
          <section className={styles.panel}>
            <h1>{invitationText.missingTitle}</h1>
            <p>{invitationText.missingHelp}</p>
            <BrandFooter language={language} />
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
