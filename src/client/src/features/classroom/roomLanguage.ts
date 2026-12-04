import type { InputAction, InputKind } from "../media/inputs";

export type RoomLanguage = "vi" | "en";

export const roomText = {
  vi: {
    documentNotes: "Ghi chú",
    title: "Phòng học 1–1",
    joinTitle: "Tham gia phòng học",
    joinHelp: "Bạn có thể bật mic và camera ngay khi vào phòng.",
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
    noDocument:
      "Lớp chưa có tài liệu. Quản trị viên có thể gắn tài liệu trong mục Quản lý link.",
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
      stopShort: "Dừng ghi",
      live: "Đang ghi hình",
      pickScreen: "Tiếp tục chọn màn hình",
      details: "Ghi màn hình đã chọn và âm thanh. Video lưu trên máy bạn.",
      allowScreen:
        "Chọn màn hình trong mục Toàn màn hình của Chrome. Bật chia sẻ âm thanh hệ thống nếu có.",
      continueScreen: "Bấm Tiếp tục chọn màn hình để mở hộp chọn của Chrome.",
      saving: "Đang lưu bản ghi…",
      recover: "Khôi phục bản ghi dở",
      saved: "Đã lưu bản ghi trên máy.",
      legacyServer:
        "Máy chủ lớp đang chạy bản cũ. Cập nhật máy chủ để ghi hình.",
      peerRecording: (name: string) => name + " đang ghi hình",
      errors: {
        file: "Không thể mở tệp đã chọn. Bấm Ghi hình để chọn lại tệp lưu.",
        fileBusy: "File đang được ghi. Hãy chọn một file khác.",
        screen: "Hãy chọn một màn hình trong mục Toàn màn hình của Chrome.",
        capture: "Không thể bắt đầu ghi màn hình và âm thanh.",
        write:
          "Không thể lưu bản ghi. Hãy kiểm tra dung lượng và quyền ghi file.",
        encoding: "Chrome không thể hoàn tất bản ghi.",
      },
    },
    chat: {
      title: "Trò chuyện",
      messages: "Tin nhắn lớp học",
      input: "Nhập tin nhắn",
      openPage: (page?: string) =>
        page ? `Mở trang ${page}` : "Mở trang đính kèm",
      location: (page: string, question?: string | null) =>
        `Trang ${page}${question ? ` · Câu ${question}` : ""}`,
      send: "Gửi",
      empty: "Chưa có tin nhắn.",
      loading: "Đang tải tin nhắn…",
      older: "Tải tin cũ hơn",
      historyError: "Tải lại tin nhắn",
      unsent: "Chưa gửi",
      sending: "Đang gửi…",
      queued: "Chờ gửi",
      newMessages: "Tin mới",
      storageError: "Chưa thể lưu tin chờ gửi trên máy.",
      queueFull: "Hãy đợi tin đang chờ gửi.",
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
      busy: "Link này đang mở trong tab hoặc trình duyệt khác. Hãy rời phòng ở đó. Nếu bạn vừa đóng tab cũ, đợi một lát rồi bấm Vào phòng.",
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
      shareWrongSource:
        "Hãy chọn một màn hình trong mục Toàn màn hình của Chrome.",
      shareFailed:
        "Không thể bắt đầu chia sẻ. Hãy thử lại khi phòng đã kết nối.",
      shareStopped: "Đã dừng chia sẻ. Camera sẽ khôi phục khi kết nối lại.",
      mediaRestarting: "Đang thử nối lại âm thanh và hình ảnh.",
    },
  },
  en: {
    documentNotes: "Notes",
    title: "1–1 classroom",
    joinTitle: "Join the classroom",
    joinHelp: "You can turn on your mic and camera when you join.",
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
    noDocument:
      "This class has no document yet. The administrator can add one under Manage links.",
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
      stopShort: "Stop",
      live: "Recording",
      pickScreen: "Continue to select screen",
      details:
        "Records the selected screen and audio. The video stays on your device.",
      allowScreen:
        "Select a screen under Entire Screen in Chrome. Turn on system audio sharing if available.",
      continueScreen: "Choose Continue to select screen in Chrome's picker.",
      saving: "Saving recording…",
      saved: "Recording saved on this device.",
      recover: "Recover unfinished recording",
      legacyServer: "This classroom server needs an update before recording.",
      peerRecording: (name: string) => name + " is recording",
      errors: {
        file: "Could not open the selected file. Choose Record to pick a save file again.",
        fileBusy: "This file is already being written. Choose another file.",
        screen: "Select a screen under Entire Screen in Chrome.",
        capture: "Could not capture the screen and audio.",
        write: "Could not save. Check free space and file permissions.",
        encoding: "Chrome could not finish the recording.",
      },
    },
    chat: {
      title: "Chat",
      messages: "Classroom messages",
      input: "Write a message",
      openPage: (page?: string) =>
        page ? `Open page ${page}` : "Open linked page",
      location: (page: string, question?: string | null) =>
        `Page ${page}${question ? ` · Question ${question}` : ""}`,
      send: "Send",
      empty: "No messages yet.",
      loading: "Loading messages…",
      older: "Load older messages",
      historyError: "Reload messages",
      unsent: "Not sent",
      sending: "Sending…",
      queued: "Waiting to send",
      newMessages: "New messages",
      storageError: "Could not save the outgoing message on this device.",
      queueFull: "Wait for queued messages to send.",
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
      busy: "This link is open in another tab or browser. Leave the room there. If you just closed that tab, wait a moment and select Join.",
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
      shareWrongSource: "Select a screen under Entire Screen in Chrome.",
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
