import type { InputAction, InputKind } from "../media/inputs";

export type RoomLanguage = "vi" | "en";

export const roomText = {
  vi: {
    title: "Phòng học 1–1",
    joinTitle: "Tham gia phòng học",
    joinHelp: "Mic và camera đã được cấp quyền sẽ tự bật khi bạn vào phòng.",
    join: "Vào phòng",
    joining: "Đang vào phòng…",
    missingTitle: "Cần link vào phòng",
    missingHelp: "Hãy mở link riêng được cấp cho bạn.",
    reconnecting: "Đang kết nối lại",
    waiting: "Đang chờ người còn lại",
    connected: "Đã kết nối",
    connecting: "Đang kết nối âm thanh và hình ảnh",
    participants: "Người tham gia",
    screen: "Màn hình chia sẻ",
    openingScreen: "Đang mở màn hình…",
    myShare: "Bạn đang chia sẻ",
    otherShare: (name: string) => name + " đang chia sẻ",
    paused: "Đang tạm dừng hình vì mạng yếu",
    controls: "Điều khiển phòng học",
    share: "Chia sẻ màn hình",
    picking: "Đang chọn màn hình…",
    stopShare: "Dừng chia sẻ",
    leave: "Rời phòng",
    you: "bạn",
    audioLevel: (name: string) => "Mức âm thanh của " + name,
    inputLevel: "Mức thu của mic đang chọn",
    language: "Ngôn ngữ",
    recording: {
      title: "Ghi hình",
      stop: "Dừng ghi hình",
      cancel: "Hủy yêu cầu ghi",
      start: "Bắt đầu ghi tab lớp",
      choose: "Chọn file lưu",
      live: "Đang ghi hình",
      waiting: "Đang chờ bên kia đồng ý.",
      declined: "Bên kia đã từ chối ghi hình.",
      pickTab: "Chọn chính tab lớp học này trong Chrome.",
      saving: "Đang lưu bản ghi…",
      saved: "Đã lưu bản ghi trên máy.",
      peerRequests: "Bên kia muốn ghi tab lớp và tiếng của cả hai trên máy họ.",
      allow: "Đồng ý ghi hình",
      decline: "Từ chối ghi hình",
      withdraw: "Thu hồi đồng ý ghi",
      errors: {
        request: "Không thể xác nhận quyền ghi hình.",
        file: "Không thể mở file ghi hình.",
        tab: "Hãy chọn đúng tab lớp học đang mở.",
        capture: "Không thể bắt đầu ghi tab và âm thanh.",
        write:
          "Không thể lưu bản ghi. Hãy kiểm tra dung lượng và quyền ghi file.",
        encoding: "Chrome không thể hoàn tất bản ghi.",
      },
    },
    chat: {
      title: "Trò chuyện",
      messages: "Tin nhắn lớp học",
      input: "Nhập tin nhắn",
      openPage: (page?: number) =>
        page ? `Mở trang ${page}` : "Mở trang đính kèm",
      send: "Gửi",
      empty: "Chưa có tin nhắn.",
      loading: "Đang tải tin nhắn…",
      older: "Tải tin cũ hơn",
      historyError: "Tải lại tin nhắn",
      unsent: "Chưa gửi",
      sending: "Đang gửi…",
      retry: "Gửi lại",
    },
    device: { mic: "mic", camera: "camera" },
    deviceHeading: { mic: "Micrô", camera: "Camera" },
    deviceMenu: (kind: string) => "Thiết bị " + kind,
    systemDefault: "Mặc định hệ thống",
    notConnected: "Thiết bị chưa kết nối",
    enable: "Bật ",
    disable: "Tắt ",
    choose: "Chọn ",
    inputOn: "Đang bật",
    inputOff: "Đang tắt",
    allowList: "Cho phép xem danh sách ",
    openingInput: "Đang mở thiết bị…",
    inputError: (kind: string, action: InputAction) =>
      `Không thể ${{ list: "xem danh sách", switch: "đổi", enable: "bật" }[action]} ${kind}. Kiểm tra quyền hoặc kết nối thiết bị.`,
    notices: {
      busy: "Link này đang mở trong tab hoặc trình duyệt khác. Hãy rời phòng ở đó rồi thử lại.",
      dataUnavailable:
        "Phòng học tạm thời không truy cập được dữ liệu. Hãy thử lại sau.",
      invalid: "Link phòng không hợp lệ. Hãy dùng link được cấp cho bạn.",
      linkDisabled: "Link lớp đang tạm khóa. Hãy liên hệ quản trị viên.",
      offline: "Không thể kết nối tới phòng. Hãy thử lại.",
      reconnecting:
        "Đang kết nối lại. Hãy chia sẻ lại khi cả hai đã vào phòng.",
      micEnded: "Mic đã ngắt kết nối.",
      cameraEnded: "Camera đã ngắt kết nối.",
      shareTaken: "Người còn lại đã bắt đầu chia sẻ.",
      shareCanceled: "Bạn đã hủy hoặc từ chối chia sẻ.",
      shareFailed:
        "Không thể bắt đầu chia sẻ. Hãy thử lại khi phòng đã kết nối.",
      shareStopped: "Đã dừng chia sẻ. Camera sẽ khôi phục khi kết nối lại.",
      mediaRestarting: "Đang thử nối lại âm thanh và hình ảnh.",
    },
  },
  en: {
    title: "1–1 classroom",
    joinTitle: "Join the classroom",
    joinHelp:
      "Microphone and camera turn on when you join if access is already allowed.",
    join: "Join",
    joining: "Joining…",
    missingTitle: "Invitation link needed",
    missingHelp: "Open the invitation link for your seat.",
    reconnecting: "Reconnecting",
    waiting: "Waiting for the other participant",
    connected: "Connected",
    connecting: "Connecting audio and video",
    participants: "Participants",
    screen: "Shared screen",
    openingScreen: "Opening shared screen…",
    myShare: "You are sharing",
    otherShare: (name: string) => name + " is sharing",
    paused: "Video paused because of a weak connection",
    controls: "Classroom controls",
    share: "Share screen",
    picking: "Selecting a screen…",
    stopShare: "Stop sharing",
    leave: "Leave",
    you: "you",
    audioLevel: (name: string) => "Audio level for " + name,
    inputLevel: "Selected microphone level",
    language: "Language",
    recording: {
      title: "Record",
      stop: "Stop recording",
      cancel: "Cancel recording request",
      start: "Start recording this tab",
      choose: "Choose save file",
      live: "Recording",
      waiting: "Waiting for the other participant to agree.",
      declined: "The other participant declined recording.",
      pickTab: "Select this classroom tab in Chrome.",
      saving: "Saving recording…",
      saved: "Recording saved on this device.",
      peerRequests:
        "The other participant wants to record this tab and both voices on their device.",
      allow: "Allow recording",
      decline: "Decline recording",
      withdraw: "Withdraw recording consent",
      errors: {
        request: "Could not confirm recording consent.",
        file: "Could not open the recording file.",
        tab: "Select the current classroom tab.",
        capture: "Could not capture the tab and audio.",
        write: "Could not save. Check free space and file permissions.",
        encoding: "Chrome could not finish the recording.",
      },
    },
    chat: {
      title: "Chat",
      messages: "Classroom messages",
      input: "Write a message",
      openPage: (page?: number) =>
        page ? `Open page ${page}` : "Open linked page",
      send: "Send",
      empty: "No messages yet.",
      loading: "Loading messages…",
      older: "Load older messages",
      historyError: "Reload messages",
      unsent: "Not sent",
      sending: "Sending…",
      retry: "Retry",
    },
    device: { mic: "microphone", camera: "camera" },
    deviceHeading: { mic: "Microphone", camera: "Camera" },
    deviceMenu: (kind: string) => "Choose " + kind + " input",
    systemDefault: "System default",
    notConnected: "Device disconnected",
    enable: "Turn on ",
    disable: "Turn off ",
    choose: "Select ",
    inputOn: "On",
    inputOff: "Off",
    allowList: "Allow access to list ",
    openingInput: "Opening device…",
    inputError: (kind: string, action: InputAction) =>
      `Could not ${{ list: "list", switch: "switch", enable: "enable" }[action]} the ${kind}. Check permissions and the device connection.`,
    notices: {
      busy: "This link is open in another tab or browser. Leave the room there, then try again.",
      dataUnavailable:
        "The classroom cannot access its data right now. Try again shortly.",
      invalid: "This invitation link is invalid. Open the link for your seat.",
      linkDisabled:
        "This classroom link is disabled. Contact the administrator.",
      offline: "Could not connect to the classroom. Try again.",
      reconnecting:
        "Reconnecting. Start sharing again after both participants are back.",
      micEnded: "Microphone disconnected.",
      cameraEnded: "Camera disconnected.",
      shareTaken: "The other participant started sharing.",
      shareCanceled: "You canceled or declined screen sharing.",
      shareFailed: "Could not share the screen. Try again when connected.",
      shareStopped:
        "Screen sharing stopped. The camera will recover when reconnected.",
      mediaRestarting: "Reconnecting audio and video.",
    },
  },
};

export type RoomWords = typeof roomText.vi;
export type RoomNotice =
  "" | keyof RoomWords["notices"] | { kind: InputKind; action: InputAction };

export function describeRoomNotice(notice: RoomNotice, text: RoomWords) {
  if (!notice) return "";
  if (typeof notice === "string") return text.notices[notice];
  return text.inputError(text.device[notice.kind], notice.action);
}

export function readRoomLanguage(): RoomLanguage {
  try {
    return localStorage.getItem("ilw.room.language") === "en" ? "en" : "vi";
  } catch {
    return "vi";
  }
}

export function rememberRoomLanguage(language: RoomLanguage) {
  try {
    localStorage.setItem("ilw.room.language", language);
  } catch {
    /* The current room can still switch when storage is unavailable. */
  }
}
