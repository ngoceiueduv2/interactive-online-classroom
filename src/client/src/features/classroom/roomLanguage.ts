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
      details: "Ghi màn hình và âm thanh. Chrome tải video xuống khi dừng.",
      allowScreen:
        "Chọn màn hình trong mục Toàn màn hình của Chrome. Bật chia sẻ âm thanh hệ thống nếu có.",
      saving: "Đang lưu bản ghi…",
      recover: "Tải từ bản tạm",
      discard: "Xóa bản tạm",
      confirmDiscard: (name: string) =>
        `Chỉ xóa bản tạm sau khi đã mở được video tải về. Xóa “${name}”?`,
      requested: "Đã yêu cầu tải bản ghi. Kiểm tra mục Tải xuống của Chrome.",
      recovered:
        "Đã yêu cầu tải bản ghi tự lưu. Kiểm tra mục Tải xuống của Chrome.",
      legacyServer:
        "Máy chủ lớp đang chạy bản cũ. Cập nhật máy chủ để ghi hình.",
      peerRecording: (name: string) => name + " đang ghi hình",
      audioWarning:
        "Bản ghi chưa nhận được tiếng dù nguồn âm thanh đang hoạt động.",
      repairAudio: "Kết nối lại tiếng bản ghi",
      driveIssues: {
        authorization_required:
          "Kho Drive cần cấp lại quyền. Bản ghi được giữ trên máy. Hãy báo quản trị viên.",
        quota_exceeded:
          "Kho Drive đã đầy. Bản ghi được giữ trên máy và sẽ được gửi lại khi có dung lượng.",
        storage_permission:
          "Kho Drive chưa cho ứng dụng quyền ghi. Bản ghi được giữ trên máy. Hãy báo quản trị viên.",
        classroom_permission:
          "Chưa có quyền gửi bản ghi của lớp. Hãy vào lại bằng link giáo viên hoặc nhờ quản trị viên kiểm tra.",
        unavailable:
          "Chưa tải được lên Drive. Đang giữ bản ghi trên máy để thử lại.",
      },
      recordedSource: "Toàn màn hình",
      pendingBytes: (size: string) => "Đang chờ Drive nhận " + size,
      errors: {
        screen: "Hãy chọn một màn hình trong mục Toàn màn hình của Chrome.",
        capture: "Không thể bắt đầu ghi màn hình và âm thanh.",
        permission:
          "Bạn đã đóng hộp chọn màn hình hoặc Chrome chưa được cấp quyền. Bấm Ghi hình để chọn lại.",
        captureUnavailable:
          "Chrome không lấy được hình từ màn hình. Kiểm tra quyền ghi màn hình trong cài đặt Windows hoặc macOS rồi thử lại.",
        captureFocus: "Mở lại tab lớp và bấm Ghi hình để chọn màn hình.",
        activation: "Chưa bật được ghi Drive. Hãy thử lại khi lớp đã kết nối.",
        write:
          "Không thể ghi tiếp. Hãy kiểm tra dung lượng trống và thử tải bản tạm nếu có.",
        encoding: "Chrome không thể hoàn tất bản ghi.",
        download: "Không thể bắt đầu tải. Hãy thử tải từ bản tạm.",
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
    inputProblem: (kind: string, problem: "blocked" | "missing" | "busy") =>
      ({
        blocked: `Chrome đang chặn ${kind}. Bấm biểu tượng ở bên trái địa chỉ trang, chọn Cho phép ${kind}, rồi bấm nút ${kind} để thử lại.`,
        missing: `Không tìm thấy ${kind}. Hãy cắm ${kind} vào máy rồi bấm nút ${kind} để thử lại.`,
        busy: `${kind[0].toUpperCase() + kind.slice(1)} đang được ứng dụng khác dùng (Zoom, Meet…). Đóng ứng dụng đó rồi bấm nút ${kind} để thử lại.`,
      })[problem],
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
      details:
        "Records the screen and audio. Chrome downloads the video when you stop.",
      allowScreen:
        "Select a screen under Entire Screen in Chrome. Turn on system audio sharing if available.",
      saving: "Saving recording…",
      requested: "Download requested. Check Chrome’s Downloads.",
      recovered: "Recovery download requested. Check Chrome’s Downloads.",
      recover: "Download from backup",
      discard: "Delete backup",
      confirmDiscard: (name: string) =>
        `Check that the downloaded video plays before deleting this backup. Delete “${name}”?`,
      legacyServer: "This classroom server needs an update before recording.",
      peerRecording: (name: string) => name + " is recording",
      audioWarning: "The recording is silent while an audio source is active.",
      repairAudio: "Reconnect recording audio",
      driveIssues: {
        authorization_required:
          "Drive needs reauthorization. The recording is kept on this device. Contact your administrator.",
        quota_exceeded:
          "Drive storage is full. The recording is kept on this device and will retry when space is available.",
        storage_permission:
          "The app needs permission to write to Drive. The recording is kept on this device. Contact your administrator.",
        classroom_permission:
          "The recording cannot be uploaded from this seat. Rejoin with the teacher link or contact your administrator.",
        unavailable:
          "Drive upload is unavailable. The recording is kept on this device for retry.",
      },
      recordedSource: "Entire screen",
      pendingBytes: (size: string) => "Waiting to send " + size + " to Drive",
      errors: {
        screen: "Select a screen under Entire Screen in Chrome.",
        capture: "Could not capture the screen and audio.",
        permission:
          "The screen picker was closed or Chrome needs permission. Click Record to choose again.",
        captureUnavailable:
          "Chrome could not capture the screen. Check screen recording permissions in Windows or macOS, then try again.",
        captureFocus:
          "Return to the classroom tab and click Record to choose the screen.",
        activation:
          "Could not enable Drive recording. Try again when the classroom is connected.",
        write:
          "Could not continue writing. Check free space and download the backup if available.",
        encoding: "Chrome could not finish the recording.",
        download:
          "Could not start the download. Try downloading from the backup.",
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
    inputProblem: (kind: string, problem: "blocked" | "missing" | "busy") =>
      ({
        blocked: `Chrome is blocking the ${kind}. Click the icon left of the address, allow the ${kind}, then press the ${kind} button to try again.`,
        missing: `No ${kind} was found. Connect one, then press the ${kind} button to try again.`,
        busy: `Another app (Zoom, Meet…) is using the ${kind}. Close it, then press the ${kind} button to try again.`,
      })[problem],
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
export type InputProblem = "blocked" | "missing" | "busy";
export type RoomNotice =
  | ""
  | keyof RoomWords["notices"]
  | { kind: InputKind; action: InputAction; problem?: InputProblem };

export function describeRoomNotice(notice: RoomNotice, text: RoomWords) {
  if (!notice) return "";
  if (typeof notice === "string") return text.notices[notice];
  if (notice.problem)
    return text.inputProblem(text.device[notice.kind], notice.problem);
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
