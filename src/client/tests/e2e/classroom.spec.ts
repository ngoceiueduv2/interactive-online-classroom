import { readFile } from "node:fs/promises";
import {
  chromium,
  expect,
  test as base,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Download,
  type Page,
} from "@playwright/test";
import {
  HubConnectionBuilder,
  HttpTransportType,
  LogLevel,
} from "@microsoft/signalr";
import { delayLocalTurn } from "./turn-delay";

type Seat = { context: BrowserContext; page: Page };
type MediaSample = {
  local: string;
  remote: string;
  rttMs: number | null;
  audioPackets: number;
  audioLost: number | null;
  audioJitterMs: number | null;
  videoWidth: number | null;
  videoHeight: number | null;
  videoFramesPerSecond: number | null;
  videoCap: number | null;
  sendingVideo: boolean;
};
type FixtureWindow = Window & {
  testPicker?: (mode: "hold" | "reject" | "normal" | "window") => void;
  testChoose?: () => void;
  testDisplayTrack?: MediaStreamTrack;
  testCloseSocket?: () => void;
  testFailMedia?: () => void;
  testEndShare?: () => void;
  testAudioPackets?: () => Promise<number>;
  testConnectedPeers?: () => number;
  testOutgoing?: (
    kind: "audio" | "video",
  ) => { label: string; enabled: boolean } | null;
  testLiveInputs?: () => string[];
  testSetSignalGain?: (gain: number) => void;
  testReplayChat?: () => boolean;
  testDropLearning?: () => void;
  testMediaSample?: () => Promise<MediaSample | null>;
  testIceDiagnostics?: () => Promise<unknown>;
  testRejectedRelay?: () => Promise<{
    completed: boolean;
    allocations: number;
  }>;
};

function adminCredentials() {
  const username = process.env.ILW_TEST_ADMIN_USERNAME;
  const password = process.env.ILW_TEST_ADMIN_PASSWORD;
  if (!username || !password)
    throw new Error(
      "Set ILW_TEST_ADMIN_USERNAME and ILW_TEST_ADMIN_PASSWORD for the disposable app.",
    );
  return { username, password };
}

let adminState: Awaited<ReturnType<APIRequestContext["storageState"]>>;
const test = base.extend<{ admin: APIRequestContext }>({
  admin: async ({ playwright, baseURL }, use) => {
    const api = await playwright.request.newContext({
      baseURL,
      storageState: adminState,
    });
    try {
      if (!adminState) {
        const login = await api.post("/api/v1/login", {
          data: adminCredentials(),
        });
        expect(login.status()).toBe(200);
        adminState = await api.storageState();
      }
      await use(api);
    } finally {
      await api.dispose();
    }
  },
});

async function createRoom(request: APIRequestContext, label?: string) {
  const participants = await request.get("/api/v1/accounts");
  expect(participants.status()).toBe(200);
  const accounts = (await participants.json()) as {
    id: string;
    username: string;
  }[];
  const response = await request.post("/api/v1/workspaces", {
    data: {
      label,
      teacherId: accounts.find((account) => account.username === "teacher1")
        ?.id,
      studentId: accounts.find((account) => account.username === "student1")
        ?.id,
    },
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as {
    workspaceId: string;
    teacherPath: string;
    studentPath: string;
  };
}

test("serves public MathBook English pages without login or JavaScript", async ({
  browser,
  baseURL,
  page,
}) => {
  const publicContext = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  try {
    const publicPage = await publicContext.newPage();
    const home = await publicPage.goto("/");
    expect(home?.status()).toBe(200);
    const brandSchema = JSON.parse(
      (await publicPage
        .locator('script[type="application/ld+json"]')
        .textContent()) ?? "{}",
    );
    expect(
      brandSchema["@graph"].map(
        (node: Record<string, string>) => node["@type"],
      ),
    ).toEqual(["WebSite", "Organization"]);
    const logo = await publicPage.request.get("/brand/mathbook-mark.png");
    const hero = await publicPage.request.get("/brand/study-session.webp");
    expect(logo.headers()["content-type"]).toContain("image/png");
    expect(hero.headers()["content-type"]).toContain("image/webp");
    const robots = await publicPage.request.get("/robots.txt");
    expect(await robots.text()).toContain("/sitemap.xml");
    const sitemap = await publicPage.request.get("/sitemap.xml");
    expect(await sitemap.text()).toContain("/privacy</loc>");
    await expect(
      publicPage.getByRole("heading", { name: "MathBook English" }),
    ).toBeVisible();
    await expect(
      publicPage.getByRole("heading", { name: "Cần link vào phòng" }),
    ).toBeVisible();
    await expect(
      publicPage.getByRole("link", { name: "Chính sách quyền riêng tư" }),
    ).toHaveAttribute("href", "/privacy");
    await expect(
      publicPage.getByRole("link", { name: "Điều khoản sử dụng" }),
    ).toHaveAttribute("href", "/terms");
    for (const [path, heading] of [
      ["/privacy", "Chính sách quyền riêng tư"],
      ["/terms", "Điều khoản sử dụng"],
    ]) {
      const response = await publicPage.goto(path);
      expect(response?.status()).toBe(200);
      expect(response?.headers()["content-type"]).toContain("text/html");
      await expect(
        publicPage.getByRole("heading", { name: heading, level: 1 }),
      ).toBeVisible();
      await expect(publicPage.locator("body")).toContainText(
        "ngoceiuedu@gmail.com",
      );
    }
    await publicPage.goto("/privacy");
    await expect(
      publicPage.getByText("Google API Services User Data Policy").first(),
    ).toBeVisible();
    await expect(publicPage.locator("body")).toContainText(
      "Limited Use requirements",
    );
    await page.goto("/room");
    await expect(
      page.getByRole("heading", { name: "Cần link vào phòng" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Quyền riêng tư" }),
    ).toHaveAttribute("href", "/privacy");
    const adminPage = await page.goto("/admin");
    expect(adminPage?.headers()["x-robots-tag"]).toBe("noindex");
    await expect(page).toHaveTitle("MathBook English · Quản trị lớp học");
    await expect(
      page.getByRole("heading", { name: "Đăng nhập quản trị" }),
    ).toBeVisible();
  } finally {
    await publicContext.close();
  }
});

test("keeps the classroom available when Drive requires renewed authorization", async ({
  admin,
  page,
}) => {
  test.skip(
    process.env.ILW_TEST_DRIVE_REVOKED !== "1",
    "Needs the revoked OAuth fixture.",
  );
  const path = "/api/v1/recordings/admin/quota";
  expect((await page.request.get(path)).status()).toBe(401);
  const response = await admin.get(path);
  expect(response.status()).toBe(503);
  expect(await response.json()).toEqual({ status: "authorization_required" });
  const room = await createRoom(admin, "Fixture OAuth");
  await page.goto(room.studentPath);
  const notice = page.getByRole("link", { name: "Quyền riêng tư" });
  await expect(notice).toHaveAttribute("href", "/privacy");
  await page.getByRole("button", { name: "Vào phòng", exact: true }).click();
  await expect(page.getByRole("button", { name: "Rời phòng" })).toBeEnabled();
  await expect(notice).toHaveCount(0);
  await page.getByRole("button", { name: "Rời phòng" }).click();
  const operator = await page
    .context()
    .browser()!
    .newContext({ storageState: await admin.storageState() });
  try {
    const dashboard = await operator.newPage();
    await dashboard.goto(new URL("/admin", page.url()).href);
    await expect(
      dashboard.getByText(/Kho Google Drive cần cấp lại quyền/),
    ).toBeVisible();
    await expect(dashboard).toHaveTitle("MathBook English · Quản trị lớp học");
  } finally {
    await operator.close();
  }
});

test("persists admin sign-in for a year of inactivity and renews it on admin requests", async ({
  request,
}) => {
  const login = await request.post("/api/v1/login", {
    data: adminCredentials(),
  });
  expect(login.status()).toBe(200);
  const expiry = async () =>
    (await request.storageState()).cookies.find(
      ({ name }) => name === "ilw.account",
    )?.expires ?? 0;
  const firstExpiry = await expiry();
  const yearInSeconds = 365 * 24 * 60 * 60;
  expect(firstExpiry).toBeGreaterThan(
    Math.floor(Date.now() / 1000) + yearInSeconds - 60,
  );
  expect(
    Boolean((await request.get("/health/live")).headers()["set-cookie"]),
  ).toBe(false);
  await expect
    .poll(async () => {
      expect((await request.get("/api/v1/session")).status()).toBe(200);
      return expiry();
    })
    .toBeGreaterThan(firstExpiry);
  const renewed = (await request.storageState()).cookies.find(
    ({ name }) => name === "ilw.account",
  )!;
  expect((await request.post("/api/v1/logout")).status()).toBe(204);
  const signedOut = (await request.storageState()).cookies.find(
    ({ name }) => name === "ilw.account.signed-out",
  )!;
  const delayed = await request.get("/api/v1/session", {
    headers: {
      Cookie: `${renewed.name}=${renewed.value}; ${signedOut.name}=${signedOut.value}`,
    },
  });
  expect(delayed.status()).toBe(401);
  expect(Boolean(delayed.headers()["set-cookie"])).toBe(false);
  expect(
    (
      await request.post("/api/v1/login", { data: adminCredentials() })
    ).status(),
  ).toBe(200);
  expect((await request.get("/api/v1/session")).status()).toBe(200);
});

test("admin adds passwordless profiles and recovers both room links after reload", async ({
  page,
  request,
}) => {
  expect((await request.get("/api/v1/accounts")).status()).toBe(401);
  expect((await request.get("/api/v1/workspaces")).status()).toBe(401);
  expect(
    (
      await request.post("/api/v1/login", {
        data: { ...adminCredentials(), username: "teacher1" },
      })
    ).status(),
  ).toBe(401);

  const { username, password } = adminCredentials();
  await page.goto("/admin");
  await page.getByLabel("Tên đăng nhập").fill(username);
  await page.getByLabel("Mật khẩu").fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Lớp học", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Mật khẩu")).toHaveCount(0);
  await page.getByRole("button", { name: "Hồ sơ", exact: true }).click();
  await expect(
    page.getByRole("row").filter({ hasText: "teacher2" }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("row").filter({ hasText: "student2" }),
  ).toHaveCount(1);

  const suffix = Date.now().toString(36);
  const teacher = "teacher-" + suffix;
  const student = "student-" + suffix;
  const add = async (role: "teacher" | "student", name: string) => {
    await page.getByRole("button", { name: "Thêm hồ sơ", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Vai trò").selectOption(role);
    await expect(dialog.getByLabel("Mã hồ sơ")).toHaveCount(0);
    await dialog.getByLabel("Tên hiển thị").fill(name);
    await dialog.getByRole("button", { name: "Lưu hồ sơ" }).click();
    await expect(page.getByRole("row").filter({ hasText: name })).toHaveCount(
      1,
    );
  };
  await add("teacher", teacher);
  await add("student", student);
  await page
    .getByRole("combobox", { name: "Lọc vai trò" })
    .selectOption("student");
  await expect(page.getByRole("row").filter({ hasText: teacher })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Lớp học", exact: true }).click();
  await page.getByRole("button", { name: "Tạo lớp", exact: true }).click();
  const classroomName = "Toán chiều thứ Ba " + suffix;
  await page.getByLabel("Tên lớp").fill(classroomName);
  await page
    .getByLabel("Giáo viên", { exact: true })
    .selectOption({ label: teacher });
  await page
    .getByLabel("Học sinh", { exact: true })
    .selectOption({ label: student });
  await page.getByRole("button", { name: "Tạo link lớp" }).click();
  const teacherLink = page.getByRole("textbox", {
    name: "Link giáo viên cho " + teacher,
  });
  const studentLink = page.getByRole("textbox", {
    name: "Link học sinh cho " + student,
  });
  const paths = [
    await teacherLink.inputValue(),
    await studentLink.inputValue(),
  ];
  expect(paths.every((path) => /\/room#[0-9a-f]{64}$/i.test(path))).toBe(true);
  expect(paths[0] !== paths[1]).toBe(true);
  await page.reload();
  await page
    .getByRole("searchbox", { name: "Tìm lớp học" })
    .fill(classroomName.replace("Toán", "Toan"));
  await page.getByRole("button", { name: "Tìm", exact: true }).click();
  const results = page.getByRole("row").filter({ hasText: classroomName });
  await expect(results).toHaveCount(1);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await results
    .getByRole("button", { name: "Sao chép link giáo viên", exact: true })
    .click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    paths[0],
  );
  await results
    .getByRole("button", { name: "Sao chép link học sinh", exact: true })
    .click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    paths[1],
  );
  await results.getByRole("button", { name: "Quản lý link" }).click();
  expect((await teacherLink.inputValue()) === paths[0]).toBe(true);
  expect((await studentLink.inputValue()) === paths[1]).toBe(true);
  await page.getByRole("dialog").getByRole("button", { name: "Đóng" }).click();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(
    page.getByRole("heading", { name: "Đăng nhập quản trị" }),
  ).toBeVisible();
  expect((await page.request.get("/api/v1/workspaces")).status()).toBe(401);
});

test("keeps multiple links for one pair and controls new admissions independently", async ({
  browser,
  baseURL,
  page,
  admin: request,
}) => {
  const label = "Lớp Toán " + Date.now().toString(36);
  const links = await createRoom(request, label);
  const other = await createRoom(request, label + " nâng cao");
  expect(links.teacherPath).not.toBe(other.teacherPath);
  const oldTeacher = await seat(
    browser,
    baseURL!,
    links.teacherPath,
    "#e82a30",
  );
  const oldStudent = await seat(
    browser,
    baseURL!,
    links.studentPath,
    "#13e82a",
  );
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#e82830");
  const student = await seat(browser, baseURL!, links.studentPath, "#13e827");
  const second = await seat(browser, baseURL!, other.teacherPath, "#23e888");
  try {
    await Promise.all([join(oldTeacher), join(oldStudent)]);
    await connected(oldTeacher, oldStudent);
    const update = `/api/v1/workspaces/${links.workspaceId}/links`;
    expect(
      (
        await teacher.page.request.post(update, { data: { enabled: false } })
      ).status(),
    ).toBe(401);
    await page.context().addCookies((await request.storageState()).cookies);
    await page.goto("/admin");
    const row = page
      .getByRole("row")
      .filter({ has: page.getByText(label, { exact: true }) });
    await row.getByRole("button", { name: "Quản lý link" }).click();
    const dialog = page.getByRole("dialog");
    const before = await dialog
      .getByRole("textbox", { name: "Link giáo viên cho teacher1" })
      .inputValue();
    let rejectOnce = true;
    await page.route(`**${update}`, async (route) => {
      expect(route.request().method()).toBe("POST");
      if (rejectOnce) {
        rejectOnce = false;
        await route.fulfill({ status: 429 });
      } else await route.continue();
    });
    await dialog.getByRole("button", { name: "Tạm khóa link" }).click();
    await expect(dialog.getByText(/Có quá nhiều thao tác/)).toBeVisible();
    await dialog.getByRole("button", { name: "Tạm khóa link" }).click();
    await expect(
      dialog.getByRole("button", { name: "Bật lại link" }),
    ).toBeVisible();
    await connected(oldTeacher, oldStudent);
    await Promise.all([join(teacher), join(student), join(second)]);
    for (const side of [teacher, student]) {
      await expect(
        side.page.getByText(
          "Link lớp đang tạm khóa. Hãy liên hệ quản trị viên.",
        ),
      ).toBeVisible();
    }
    await expect(
      second.page.getByText("Đang chờ người còn lại", { exact: true }),
    ).toBeVisible();
    await Promise.all([oldTeacher.context.close(), oldStudent.context.close()]);
    await dialog.getByRole("button", { name: "Bật lại link" }).click();
    await expect(
      dialog.getByRole("button", { name: "Tạm khóa link" }),
    ).toBeVisible();
    expect(
      await dialog
        .getByRole("textbox", { name: "Link giáo viên cho teacher1" })
        .inputValue(),
    ).toBe(before);
    await Promise.all([join(teacher), join(student)]);
    await connected(teacher, student);
  } finally {
    await Promise.all(
      [oldTeacher, oldStudent, teacher, student, second].map(({ context }) =>
        context.close(),
      ),
    );
  }
});

async function seat(
  browser: Browser,
  baseURL: string,
  path: string,
  color: string,
  nativePermissions = false,
  forceRelay = false,
  relayDelayPort?: number,
): Promise<Seat> {
  const context = await browser.newContext({ baseURL });
  await context.addInitScript(
    ({ color, nativePermissions, forceRelay, relayDelayPort }) => {
      const fixture = window as FixtureWindow;
      if (!nativePermissions) {
        const query = navigator.permissions.query.bind(navigator.permissions);
        navigator.permissions.query = async (descriptor) => {
          if (["microphone", "camera"].includes(descriptor.name))
            return Object.assign(new EventTarget(), {
              state: "prompt",
              name: descriptor.name,
              onchange: null,
            }) as PermissionStatus;
          return query(descriptor);
        };
      }
      const sockets = new Set<WebSocket>();
      const peers = new Set<RTCPeerConnection>();
      const NativeSocket = window.WebSocket;
      const NativePeer = window.RTCPeerConnection;
      const iceErrors = new Set<number>();
      let sentChat: { socket: WebSocket; payload: string } | undefined;
      let dropLearning = false;
      fixture.testDropLearning = () => {
        dropLearning = true;
      };
      window.WebSocket = class extends NativeSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          sockets.add(this);
        }
        send(data: string | Blob | BufferSource) {
          if (
            dropLearning &&
            typeof data === "string" &&
            data.includes('"target":"ApplyLearningOperation"')
          )
            return;
          if (
            typeof data === "string" &&
            (data.includes('"target":"SendChat"') ||
              data.includes('"target":"SendAnchoredChat"'))
          )
            sentChat = { socket: this, payload: data };
          super.send(data);
        }
      };
      fixture.testReplayChat = () => {
        if (!sentChat || sentChat.socket.readyState !== NativeSocket.OPEN)
          return false;
        sentChat.socket.send(sentChat.payload);
        return true;
      };
      window.RTCPeerConnection = class extends NativePeer {
        constructor(configuration?: RTCConfiguration) {
          const iceServers = configuration?.iceServers?.map((server) => {
            if (!relayDelayPort) return server;
            const urls = [server.urls]
              .flat()
              .map((url) =>
                url.replace(
                  /^(turn:[^:]+):\d+\?transport=udp$/,
                  `$1:${relayDelayPort}?transport=udp`,
                ),
              );
            return { ...server, urls };
          });
          super(
            forceRelay
              ? { ...configuration, iceServers, iceTransportPolicy: "relay" }
              : configuration,
          );
          peers.add(this);
          if (forceRelay)
            this.addEventListener("icecandidateerror", ({ errorCode }) =>
              iceErrors.add(errorCode),
            );
        }
      };
      fixture.testCloseSocket = () =>
        sockets.forEach((socket) => {
          if (socket.readyState === NativeSocket.OPEN) socket.close();
        });
      fixture.testFailMedia = () => {
        const active = [...peers].find(
          (peer) => peer.connectionState === "connected",
        );
        if (!active) throw new Error("No connected peer");
        Object.defineProperty(active, "connectionState", {
          value: "failed",
          configurable: true,
        });
        active.dispatchEvent(new Event("connectionstatechange"));
      };
      fixture.testConnectedPeers = () => peers.size;
      fixture.testOutgoing = (kind) => {
        for (const peer of peers) {
          if (peer.connectionState !== "connected") continue;
          const track = peer
            .getSenders()
            .find((sender) => sender.track?.kind === kind)?.track;
          if (track) return { label: track.label, enabled: track.enabled };
        }
        return null;
      };
      fixture.testAudioPackets = async () => {
        let packets = 0;
        for (const peer of peers) {
          if (peer.connectionState !== "connected") continue;
          (await peer.getStats()).forEach((report) => {
            if (report.type === "inbound-rtp" && report.kind === "audio")
              packets += report.packetsReceived;
          });
        }
        return packets;
      };
      fixture.testMediaSample = async () => {
        const peer = [...peers].find(
          ({ connectionState }) => connectionState === "connected",
        );
        if (!peer) return null;
        const stats = await peer.getStats();
        const transport = [...stats.values()].find(
          (report) =>
            report.type === "transport" && report.selectedCandidatePairId,
        );
        const pair = transport && stats.get(transport.selectedCandidatePairId);
        if (!pair) return null;
        const audio = [...stats.values()].find(
          (report) => report.type === "inbound-rtp" && report.kind === "audio",
        );
        const video = [...stats.values()].find(
          (report) => report.type === "inbound-rtp" && report.kind === "video",
        );
        const videoSender = peer
          .getTransceivers()
          .find((item) => item.receiver.track.kind === "video")?.sender;
        return {
          local: stats.get(pair.localCandidateId)?.candidateType ?? "unknown",
          remote: stats.get(pair.remoteCandidateId)?.candidateType ?? "unknown",
          rttMs:
            typeof pair.currentRoundTripTime === "number"
              ? Math.round(pair.currentRoundTripTime * 1000)
              : null,
          audioPackets: audio?.packetsReceived ?? 0,
          audioLost: audio?.packetsLost ?? null,
          audioJitterMs:
            typeof audio?.jitter === "number"
              ? Math.round(audio.jitter * 1000)
              : null,
          videoWidth: video?.frameWidth ?? null,
          videoHeight: video?.frameHeight ?? null,
          videoFramesPerSecond: video?.framesPerSecond ?? null,
          videoCap:
            videoSender?.getParameters().encodings[0]?.maxFramerate ?? null,
          sendingVideo: !!videoSender?.track,
        };
      };
      fixture.testIceDiagnostics = async () => ({
        errors: [...iceErrors],
        peers: await Promise.all(
          [...peers].map(async (peer) => {
            const reports = [...(await peer.getStats()).values()];
            return {
              state: peer.iceConnectionState,
              gathering: peer.iceGatheringState,
              candidates: reports
                .filter(
                  ({ type }) =>
                    type === "local-candidate" || type === "remote-candidate",
                )
                .map(({ type, candidateType }) => [type, candidateType]),
              pairs: reports
                .filter(({ type }) => type === "candidate-pair")
                .map(({ state }) => state),
            };
          }),
        ),
      });
      fixture.testRejectedRelay = async () => {
        const connected = [...peers].find(
          ({ connectionState }) => connectionState === "connected",
        );
        const iceServers = connected?.getConfiguration().iceServers ?? [];
        const turnServers = iceServers.flatMap(({ urls }) => {
          const turnUrls = [urls].flat().filter((url) => /^turns?:/.test(url));
          return turnUrls.length
            ? [
                {
                  urls: turnUrls,
                  username: "1:relay-test",
                  credential: "invalid",
                },
              ]
            : [];
        });
        if (!turnServers.length) throw new Error("No test TURN server");
        const probe = new NativePeer({
          iceServers: turnServers,
          iceTransportPolicy: "relay",
        });
        let allocations = 0;
        let timer: number | undefined;
        try {
          const complete = new Promise<boolean>((resolve) => {
            probe.onicecandidate = ({ candidate }) => {
              if (candidate?.type === "relay") allocations++;
              if (!candidate) resolve(true);
            };
            timer = window.setTimeout(() => resolve(false), 10_000);
          });
          probe.addTransceiver("audio");
          await probe.setLocalDescription();
          return { completed: await complete, allocations };
        } finally {
          window.clearTimeout(timer);
          probe.close();
        }
      };
      let mode: "hold" | "reject" | "normal" | "window" = "normal";
      fixture.testPicker = (value) => {
        mode = value;
      };
      navigator.mediaDevices.getDisplayMedia = async (options) => {
        if (
          typeof options?.video !== "object" ||
          options.video.displaySurface !== "monitor" ||
          options.audio !== false
        )
          throw new Error("Expected screen video without system audio");
        if (mode === "reject")
          throw new DOMException("Picker canceled", "NotAllowedError");
        if (mode === "hold")
          await new Promise<void>((resolve) => {
            fixture.testChoose = resolve;
          });
        const canvas = document.createElement("canvas");
        canvas.width = 320;
        canvas.height = 200;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = color;
        const stream = canvas.captureStream(12);
        const track = stream.getVideoTracks()[0];
        const displaySurface = mode === "window" ? "window" : "monitor";
        Object.assign(track, { getSettings: () => ({ displaySurface }) });
        fixture.testDisplayTrack = track;
        const paint = setInterval(() => {
          if (track.readyState === "ended") {
            clearInterval(paint);
            return;
          }
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }, 60);
        fixture.testEndShare = () => {
          track.stop();
          track.dispatchEvent(new Event("ended"));
        };
        return stream;
      };
    },
    { color, nativePermissions, forceRelay, relayDelayPort },
  );
  const page = await context.newPage();
  await page.goto(path);
  return { context, page };
}

async function join(seat: Seat) {
  await seat.page
    .getByRole("button", { name: "Vào phòng", exact: true })
    .click();
}

async function connected(...seats: Seat[]) {
  await Promise.all(
    seats.map(({ page }) =>
      expect(page.getByText("Đã kết nối", { exact: true })).toBeVisible(),
    ),
  );
}

async function seesColor(page: Page, channel: "red" | "green") {
  const screen = page.getByLabel("Màn hình chia sẻ").locator("video");
  await expect(screen).toBeVisible();
  await expect
    .poll(() =>
      screen.evaluate((node, channel) => {
        const video = node as HTMLVideoElement;
        if (!video.videoWidth) return false;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(video, 0, 0, 1, 1);
        const [red, green] = ctx.getImageData(0, 0, 1, 1).data;
        return channel === "red"
          ? red > 170 && green < 60
          : green > 170 && red < 60;
      }, channel),
    )
    .toBe(true);
}

test("starts available inputs at Join and keeps off choices across reconnect and reload", async ({
  browser,
  baseURL,
  admin: request,
}) => {
  const links = await createRoom(request);
  const teacher = await seat(
    browser,
    baseURL!,
    links.teacherPath,
    "#ef1020",
    true,
  );
  const student = await seat(
    browser,
    baseURL!,
    links.studentPath,
    "#14ef25",
    true,
  );
  try {
    await teacher.context.grantPermissions(["microphone", "camera"]);
    await student.context.addInitScript(() => {
      const media = navigator.mediaDevices;
      const capture = media.getUserMedia.bind(media);
      media.getUserMedia = async (constraints) => {
        if (constraints?.video)
          throw new DOMException("Denied test camera", "NotAllowedError");
        return capture(constraints);
      };
    });
    await student.page.reload();
    await student.context.grantPermissions(["microphone"]);
    const teacherMic = teacher.page.getByRole("button", {
      name: "Tắt mic",
      exact: true,
    });
    const teacherCam = teacher.page.getByRole("button", {
      name: "Tắt camera",
      exact: true,
    });
    await expect(teacherMic).toHaveCount(0);
    await expect(teacherCam).toHaveCount(0);
    await Promise.all([join(teacher), join(student)]);
    await connected(teacher, student);
    await expect(teacherMic).toBeEnabled();
    await expect(teacherCam).toBeEnabled();
    await expect(
      student.page.getByRole("button", { name: "Tắt mic", exact: true }),
    ).toBeEnabled();
    await expect(
      student.page.getByRole("button", { name: "Bật camera", exact: true }),
    ).toBeEnabled();
    await teacherMic.click();
    await teacherCam.click();
    await teacher.page.evaluate(() =>
      (window as FixtureWindow).testCloseSocket!(),
    );
    await connected(teacher, student);
    await expect(
      teacher.page.getByRole("button", { name: "Bật mic", exact: true }),
    ).toBeEnabled();
    await expect(
      teacher.page.getByRole("button", { name: "Bật camera", exact: true }),
    ).toBeEnabled();
    await teacher.page.reload();
    await connected(teacher, student);
    const micOff = teacher.page.getByRole("button", {
      name: "Bật mic",
      exact: true,
    });
    await expect(micOff).toBeEnabled();
    await expect(
      teacher.page.getByRole("button", { name: "Bật camera", exact: true }),
    ).toBeEnabled();
    await micOff.click();
    await expect(teacherMic).toBeEnabled();
    await teacher.page.getByRole("button", { name: "Rời phòng" }).click();
    await teacher.page.reload();
    await expect(
      teacher.page.getByRole("button", { name: "Vào phòng" }),
    ).toBeEnabled();
  } finally {
    await Promise.all([teacher.context.close(), student.context.close()]);
  }
});

test("delivers durable chat only within its classroom and keeps a retried message once", async ({
  browser,
  baseURL,
  admin: request,
}) => {
  const links = await createRoom(request);
  const separate = await createRoom(request);
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ef1020");
  const student = await seat(browser, baseURL!, links.studentPath, "#14ef25");
  const other = await seat(browser, baseURL!, separate.teacherPath, "#1010ef");
  try {
    await Promise.all([join(teacher), join(student), join(other)]);
    await connected(teacher, student);
    await expect(teacher.page).toHaveTitle(
      `Lớp ${links.workspaceId.slice(0, 8).toUpperCase()}`,
    );
    await expect(student.page).toHaveTitle(
      `Lớp ${links.workspaceId.slice(0, 8).toUpperCase()}`,
    );
    const sidebar = teacher.page.getByRole("complementary", {
      name: "Người tham gia",
    });
    expect((await sidebar.boundingBox())!.width).toBeGreaterThanOrEqual(250);
    const chat = (seat: Seat) =>
      seat.page.getByRole("log", { name: "Tin nhắn lớp học" });
    const message = "Chào em, <b>bài thử</b> nhé.";
    await teacher.page
      .getByRole("textbox", { name: "Nhập tin nhắn" })
      .fill(message);
    await teacher.page
      .getByRole("button", { name: "Gửi", exact: true })
      .click();
    await expect(
      chat(student).getByText(message, { exact: true }),
    ).toBeVisible();
    const sent = chat(teacher).getByRole("article", {
      name: "bạn",
      exact: true,
    });
    await expect(sent.getByText(message, { exact: true })).toBeVisible();
    await expect(sent.locator("time")).toBeVisible();
    await expect(chat(student).locator("b")).toHaveCount(0);
    expect(
      await teacher.page.evaluate(() =>
        (window as FixtureWindow).testReplayChat!(),
      ),
    ).toBe(true);
    const reply = "Em đọc được rồi.";
    const composer = student.page.getByRole("textbox", {
      name: "Nhập tin nhắn",
    });
    await composer.fill(reply);
    await composer.press("Enter");
    await expect(chat(teacher).getByText(reply, { exact: true })).toBeVisible();
    await expect(chat(other)).toHaveText("Chưa có tin nhắn.");

    await Promise.all(
      [teacher, student].map((seat) =>
        seat.page
          .getByRole("button", { name: "Rời phòng", exact: true })
          .click(),
      ),
    );
    await join(student);
    await expect(chat(student).getByText(message, { exact: true })).toHaveCount(
      1,
    );
    await expect(chat(student).getByText(reply, { exact: true })).toBeVisible();
  } finally {
    await Promise.all([
      teacher.context.close(),
      student.context.close(),
      other.context.close(),
    ]);
  }
});

test("keeps chat history position and replays the offline outbox after reload", async ({
  browser,
  baseURL,
  admin,
}) => {
  const links = await createRoom(admin);
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ff0000");
  const student = await seat(browser, baseURL!, links.studentPath, "#00ff00");
  let closeSignal: (() => Promise<void>) | undefined;
  let offline = false;
  await teacher.page.routeWebSocket("**/hubs/classroom", async (socket) => {
    if (offline) return await socket.close({ code: 1012 });
    socket.connectToServer();
    closeSignal = () => socket.close({ code: 1012 });
  });
  await teacher.page.reload();
  const send = async (body: string) => {
    const input = teacher.page.getByRole("textbox", { name: "Nhập tin nhắn" });
    await input.fill(body);
    await input.press("Enter");
  };
  try {
    await student.page.setViewportSize({ width: 1150, height: 550 });
    await Promise.all([join(teacher), join(student)]);
    await connected(teacher, student);
    for (let index = 0; index < 6; index++)
      await send(`${index} ` + "Lịch sử học tiếng Việt. ".repeat(18));
    const history = student.page.getByRole("log");
    await expect(history.getByRole("article")).toHaveCount(6);
    await history.evaluate((element) => {
      element.scrollTop = 0;
      element.dispatchEvent(new Event("scroll"));
    });
    await send("Tin mới khi đang đọc");
    const newer = student.page.getByRole("button", {
      name: "Tin mới",
      exact: true,
    });
    await expect(newer).toBeVisible();
    expect(await history.evaluate((element) => element.scrollTop)).toBe(0);
    await newer.click();
    await expect(newer).toHaveCount(0);

    offline = true;
    await closeSignal!();
    await expect(
      teacher.page.getByText("Đang kết nối lại", { exact: true }),
    ).toBeVisible();
    await send("Tin chờ gửi thứ nhất");
    await send("Tin chờ gửi thứ hai");
    await expect(
      teacher.page.getByText("Chờ gửi", { exact: true }),
    ).toHaveCount(2);
    offline = false;
    await teacher.page.reload();
    await connected(teacher, student);
    await expect(history.getByRole("article")).toHaveCount(9);
    const last = await history.getByRole("article").allTextContents();
    expect(last.slice(-2)).toEqual([
      "Tin chờ gửi thứ nhất",
      "Tin chờ gửi thứ hai",
    ]);
  } finally {
    await Promise.all([teacher.context.close(), student.context.close()]);
  }
});

test("keeps one paired lesson through refresh and shows scoped history to admins", async ({
  browser,
  baseURL,
  page,
  admin: request,
}) => {
  const classLabel = "Lịch sử " + Date.now().toString(36);
  const links = await createRoom(request, classLabel);
  const separate = await createRoom(request);
  const root = `/api/v1/workspaces/${links.workspaceId}`;
  type Attendance = {
    id: string;
    startedAt: string;
    endedAt: string | null;
    pairedSeconds: number;
  };
  async function history() {
    const response = await request.get(root + "/history");
    expect(response.status()).toBe(200);
    return ((await response.json()) as { rows: Attendance[] }).rows;
  }

  const teacher = await seat(browser, baseURL!, links.teacherPath, "#e82030");
  const student = await seat(browser, baseURL!, links.studentPath, "#18df25");
  const leave = async (side: Seat) =>
    side.page.getByRole("button", { name: "Rời phòng", exact: true }).click();
  try {
    await join(teacher);
    expect(await history()).toHaveLength(0);
    expect((await teacher.page.request.get(root + "/history")).status()).toBe(
      401,
    );
    expect((await teacher.page.request.get(root + "/chat")).status()).toBe(401);

    await join(student);
    await connected(teacher, student);
    const [opened] = await history();
    expect(opened.endedAt).toBeNull();
    const note = "Lịch sử của lớp thử nghiệm";
    await student.page
      .getByRole("textbox", { name: "Nhập tin nhắn" })
      .fill(note);
    await student.page
      .getByRole("button", { name: "Gửi", exact: true })
      .click();
    await expect(teacher.page.getByText(note, { exact: true })).toBeVisible();

    await student.page.routeWebSocket("**/hubs/classroom", async (socket) => {
      await new Promise((resolve) => setTimeout(resolve, 2400));
      socket.connectToServer();
    });
    await student.page.reload();
    await connected(teacher, student);
    expect((await history()).map((row) => row.id)).toEqual([opened.id]);
    await leave(teacher);
    await leave(student);
    await expect.poll(async () => (await history())[0].endedAt).not.toBeNull();
    const [closed] = await history();
    expect(
      (Date.parse(closed.endedAt!) - Date.parse(closed.startedAt)) / 1000 -
        closed.pairedSeconds,
    ).toBeGreaterThanOrEqual(2);

    await join(student);
    expect(await history()).toHaveLength(1);
    await join(teacher);
    await connected(teacher, student);
    const after = await history();
    expect(after).toHaveLength(2);
    expect(after[1].id).toBe(opened.id);
    const unrelated = await request.get(
      `/api/v1/workspaces/${separate.workspaceId}/chat`,
    );
    expect(await unrelated.json()).toEqual({ messages: [], hasOlder: false });

    await page.context().addCookies((await request.storageState()).cookies);
    await page.goto("/admin");
    const row = page.getByRole("row").filter({ hasText: classLabel });
    await row.getByRole("button", { name: "Lịch sử", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("table", { name: "Các buổi học" }).getByRole("row"),
    ).toHaveCount(3);
    await dialog.getByRole("button", { name: "Lịch sử chat" }).click();
    await expect(dialog.getByText(note, { exact: true })).toBeVisible();
    await dialog.press("Escape");
    await expect(dialog).toHaveCount(0);

    await leave(teacher);
    await leave(student);
    const month = new Intl.DateTimeFormat("sv-SE", {
      year: "numeric",
      month: "2-digit",
      timeZone: "Asia/Bangkok",
    }).format(new Date());
    const reportUrl = "/api/v1/reports/monthly";
    expect(
      (
        await teacher.page.request.get(reportUrl + ".csv?month=" + month)
      ).status(),
    ).toBe(401);
    expect((await request.get(reportUrl + "?month=2026-13")).status()).toBe(
      400,
    );
    expect(
      (await (await request.get(reportUrl + "?month=2000-01")).json()).rows,
    ).toEqual([]);
    const report = (await (
      await request.get(reportUrl + "?month=" + month)
    ).json()) as { rows: { label: string; lessonCount: number }[] };
    expect(
      report.rows.find((entry) => entry.label === classLabel)?.lessonCount,
    ).toBe(2);
    const csv = await request.get(reportUrl + ".csv?month=" + month);
    expect(csv.headers()["content-type"]).toContain("text/csv");
    const payload = await csv.body();
    expect(payload.subarray(0, 3).toString("hex")).toBe("efbbbf");
    expect(payload.toString("utf8")).toContain(`"${classLabel}"`);
    expect(payload.toString("utf8")).not.toContain("/room#");
    expect(payload.toString("utf8")).not.toContain(note);
    await page.getByRole("button", { name: "Báo cáo", exact: true }).click();
    await expect(page.getByLabel("Tháng báo cáo")).toHaveValue(month);
    await expect(
      page.getByRole("row").filter({ hasText: classLabel }),
    ).toBeVisible();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Tải CSV" }).click();
    expect((await download).suggestedFilename()).toBe(
      `ilw-bao-cao-${month}.csv`,
    );
  } finally {
    await Promise.all([teacher.context.close(), student.context.close()]);
  }
});

test("groups monthly time by profile ID even when teachers have the same name", async ({
  baseURL,
  admin,
}) => {
  const suffix = crypto.randomUUID().slice(0, 8);
  const name = "Giáo viên cùng tên " + suffix;
  const profile = async (role: "teacher" | "student", displayName: string) => {
    const response = await admin.post("/api/v1/accounts", {
      data: { role, displayName },
    });
    expect(response.status()).toBe(201);
    return (await response.json()) as { id: string; username: string };
  };
  const [first, second, student] = await Promise.all([
    profile("teacher", name),
    profile("teacher", name),
    profile("student", "Học sinh " + suffix),
  ]);
  expect(first.username).not.toBe(second.username);
  const addLesson = async (teacherId: string) => {
    const response = await admin.post("/api/v1/workspaces", {
      data: { teacherId, studentId: student.id },
    });
    expect(response.status()).toBe(200);
    const links = (await response.json()) as {
      teacherPath: string;
      studentPath: string;
    };
    const hubs = [links.teacherPath, links.studentPath].map((path) => ({
      token: new URL(path, baseURL).hash.slice(1),
      hub: new HubConnectionBuilder()
        .withUrl(new URL("/hubs/classroom", baseURL).href, {
          skipNegotiation: true,
          transport: HttpTransportType.WebSockets,
        })
        .configureLogging(LogLevel.None)
        .build(),
    }));
    try {
      await Promise.all(
        hubs.map(async ({ hub, token }) => {
          await hub.start();
          await hub.invoke("Join", token, crypto.randomUUID(), null);
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 1100));
      await Promise.all(hubs.map(({ hub }) => hub.invoke("Leave")));
    } finally {
      await Promise.all(hubs.map(({ hub }) => hub.stop()));
    }
  };
  await addLesson(first.id);
  await addLesson(first.id);
  await addLesson(second.id);
  const month = new Intl.DateTimeFormat("sv-SE", {
    year: "numeric",
    month: "2-digit",
    timeZone: "Asia/Bangkok",
  }).format(new Date());
  const query = `/api/v1/reports/monthly?month=${month}&group=`;
  const teachers = await (await admin.get(query + "teacher")).json();
  expect(teachers.rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: first.id,
        name,
        lessonCount: 2,
        pairedSeconds: expect.any(Number),
      }),
      expect.objectContaining({
        id: second.id,
        name,
        lessonCount: 1,
        pairedSeconds: expect.any(Number),
      }),
    ]),
  );
  expect(
    teachers.rows.filter((row: { name: string }) => row.name === name),
  ).toHaveLength(2);
  const students = await (await admin.get(query + "student")).json();
  expect(students.rows).toContainEqual(
    expect.objectContaining({ id: student.id, lessonCount: 3 }),
  );
  const csv = await admin.get(
    `/api/v1/reports/monthly.csv?month=${month}&group=teacher`,
  );
  expect(await csv.text()).toContain(`"${first.username}","${name}",2,`);
  expect(await csv.text()).toContain(`"${second.username}","${name}",1,`);
});

test("opens PDF, PNG and SVG pages and follows the teacher's scroll, drawing and notes", async ({
  browser,
  baseURL,
  admin,
}) => {
  const label = "Peter-Rosey Tue:17 Thur:18 Sun:17";
  const links = await createRoom(admin, label);
  const attached = await admin.post(
    `/api/v1/workspaces/${links.workspaceId}/documents`,
    {
      data: { lessonId: "lesson-surfaces", version: 1 },
    },
  );
  expect(attached.status()).toBe(204);
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ef1020");
  const student = await seat(browser, baseURL!, links.studentPath, "#14ef25");
  const pageChooser = (side: Seat) =>
    side.page.getByRole("combobox", { name: "Trang tài liệu" });
  const contents = (side: Seat) =>
    side.page.getByRole("combobox", { name: "Mục lục" });
  const zoom = (side: Seat) =>
    side.page.getByRole("combobox", { name: "Thu phóng" });
  const scroll = (side: Seat) => side.page.locator("[data-document-scroll]");
  const paper = (side: Seat, format: string) =>
    side.page.locator(`[data-document-format=${format}]`);
  const notes = (side: Seat) =>
    side.page.getByRole("button", { name: "Ghi chú và nhận xét", exact: true });
  try {
    await Promise.all([join(teacher), join(student)]);
    await expect(teacher.page).toHaveTitle(label);
    await expect(student.page).toHaveTitle(label);
    await expect(
      paper(student, "pdf").locator("canvas[data-pdf-canvas]"),
    ).toBeVisible();
    await connected(teacher, student);
    await expect(contents(student)).toHaveValue("");
    await expect(zoom(student)).toHaveValue("0");
    await student.page
      .getByRole("button", { name: "Chia sẻ màn hình", exact: true })
      .click();
    await expect(paper(teacher, "pdf")).toBeHidden();
    await seesColor(teacher.page, "green");
    await teacher.page
      .getByRole("button", { name: "Về sách", exact: true })
      .click();
    await expect(paper(teacher, "pdf")).toBeVisible();
    await teacher.page
      .getByRole("button", { name: "Xem màn hình", exact: true })
      .click();
    await student.page
      .getByRole("button", { name: "Dừng chia sẻ", exact: true })
      .click();
    await expect(paper(teacher, "pdf")).toBeVisible();
    await zoom(teacher).selectOption("2");
    await expect(zoom(student)).toHaveValue("2");
    await expect
      .poll(() =>
        scroll(teacher).evaluate(
          (node) => node.scrollHeight > node.clientHeight,
        ),
      )
      .toBe(true);
    await scroll(teacher).evaluate((node) => {
      node.scrollTop = (node.scrollHeight - node.clientHeight) * 0.65;
    });
    await expect
      .poll(() =>
        scroll(student).evaluate(
          (node) =>
            node.scrollTop / Math.max(1, node.scrollHeight - node.clientHeight),
        ),
      )
      .toBeCloseTo(0.65, 1);
    await scroll(student).evaluate((node) => {
      node.scrollTop = (node.scrollHeight - node.clientHeight) * 0.2;
    });
    await expect
      .poll(() =>
        scroll(teacher).evaluate(
          (node) =>
            node.scrollTop / Math.max(1, node.scrollHeight - node.clientHeight),
        ),
      )
      .toBeCloseTo(0.65, 1);
    await expect(
      student.page.getByRole("button", { name: /theo giáo viên/i }),
    ).toHaveCount(0);
    await zoom(student).selectOption("1");
    await expect(zoom(student)).toHaveValue("1");
    await expect(zoom(teacher)).toHaveValue("2");
    await zoom(teacher).selectOption("1.5");
    await expect(zoom(student)).toHaveValue("1.5");
    await expect(contents(student)).toBeDisabled();
    await pageChooser(student).selectOption("2");
    await expect(paper(student, "svg")).toBeVisible();
    await expect(contents(student)).toHaveValue("p003");
    await expect(paper(teacher, "pdf")).toBeVisible();
    await scroll(teacher).evaluate((node) => {
      node.scrollTop = (node.scrollHeight - node.clientHeight) * 0.4;
    });
    await expect(paper(student, "pdf")).toBeVisible();
    await expect(contents(student)).toHaveValue("");
    await expect
      .poll(() =>
        scroll(student).evaluate(
          (node) =>
            node.scrollTop / Math.max(1, node.scrollHeight - node.clientHeight),
        ),
      )
      .toBeCloseTo(0.4, 1);
    await zoom(teacher).selectOption("1");
    await pageChooser(teacher).selectOption("1");
    await expect(paper(student, "image").locator("img")).toBeVisible();
    await expect(contents(teacher)).toHaveValue("p002");
    await expect(contents(student)).toHaveValue("p002");
    await expect(
      student.page.locator('textarea[data-field-id="q1-solution"]'),
    ).toHaveCount(0);
    await student.page
      .getByRole("textbox", { name: "Câu q2 · raster-answer" })
      .fill("Ba hình tròn");
    await expect(
      teacher.page.getByRole("textbox", { name: "Câu q2 · raster-answer" }),
    ).toHaveValue("Ba hình tròn");
    await pageChooser(teacher).selectOption("2");
    await expect(paper(student, "svg").locator("img")).toBeVisible();
    await expect(contents(student)).toHaveValue("p003");
    await expect(
      student.page.getByText("Đã lưu", { exact: true }),
    ).toBeVisible();
    await teacher.page
      .getByRole("button", { name: "Bút", exact: true })
      .click();
    const bounds = (await paper(teacher, "svg").boundingBox())!;
    const x = bounds.x + bounds.width * 0.4;
    const y = bounds.y + bounds.height * 0.43;
    await teacher.page.mouse.move(x, y);
    await teacher.page.mouse.down();
    await teacher.page.mouse.move(x + 20, y + 50, { steps: 8 });
    await teacher.page.mouse.up();
    await expect
      .poll(async () => {
        const token = new URL(links.studentPath, baseURL).hash.slice(1);
        const reply = await admin.get(
          `/api/v1/workspaces/${links.workspaceId}/snapshot?page=p003`,
          {
            headers: { Authorization: "Bearer " + token },
          },
        );
        const snapshot = await reply.json();
        return snapshot.objects.filter(
          (object: { kind: string }) => object.kind === "annotations",
        ).length;
      })
      .toBe(1);
    await Promise.all([notes(teacher).click(), notes(student).click()]);
    await teacher.page
      .getByRole("textbox", { name: "Nội dung ghi chú" })
      .fill("Ghi chú trên hình học");
    await teacher.page.getByRole("button", { name: "Thêm ghi chú" }).click();
    await expect(
      student.page.getByText("Ghi chú trên hình học", { exact: true }),
    ).toBeVisible();
    await teacher.page
      .getByRole("button", { name: "Rời phòng", exact: true })
      .click();
    await expect(
      student.page.getByText("Đang chờ người còn lại", { exact: true }),
    ).toBeVisible();
    await pageChooser(student).selectOption("0");
    await expect(paper(student, "pdf")).toBeVisible();
    await zoom(student).selectOption("2");
    await expect(zoom(student)).toHaveValue("2");
    await join(teacher);
    await expect(paper(teacher, "svg")).toBeVisible();
    await expect(paper(student, "svg")).toBeVisible();
  } finally {
    await Promise.all([teacher.context.close(), student.context.close()]);
  }
});

test("opens a pinned PDF, retains a readable page on failure and bounds canvas memory", async ({
  browser,
  baseURL,
  admin,
}) => {
  const links = await createRoom(admin);
  const bound = await admin.put(
    `/api/v1/workspaces/${links.workspaceId}/lesson`,
    {
      data: { lessonId: "lesson-001", version: 1 },
    },
  );
  expect(bound.status()).toBe(204);
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 770 },
    deviceScaleFactor: 2,
  });
  const assets: string[] = [];
  let failNext = true;
  let failures = 0;
  await context.route("**/lessons/lesson-001/v1/*", async (route) => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1)!;
    assets.push(file);
    if (failNext && file === "page-002.pdf") {
      failures++;
      return route.fulfill({ status: 503 });
    }
    await route.continue();
  });
  const page = await context.newPage();
  try {
    await page.goto(links.studentPath);
    expect(assets).toHaveLength(0);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    const startMetrics = new Map(
      (await cdp.send("Performance.getMetrics")).metrics.map(
        ({ name, value }) => [name, value],
      ),
    );
    await join({ context, page });
    const first = page.locator("[data-pdf-page=p001]");
    await expect(first).toBeVisible({ timeout: 15_000 });
    await expect(first.locator("[data-pdf-canvas]")).toHaveCount(1);
    const pageSelect = page.getByRole("combobox", { name: "Trang tài liệu" });
    await pageSelect.selectOption("1");
    await expect(page.getByRole("alert")).toContainText(
      "Chưa mở được trang tài liệu",
    );
    await expect(first).toBeVisible();
    failNext = false;
    await page.getByRole("button", { name: "Thử lại" }).click();
    await expect(page.locator("[data-pdf-page=p002]")).toBeVisible();
    await pageSelect.selectOption("2");
    await expect(page.locator("[data-pdf-page=p003]")).toBeVisible();
    expect(new Set(assets).size).toBe(7);
    const warmRequests = assets.length;
    expect(warmRequests).toBeLessThanOrEqual(7 + failures * 2);
    const timings = [];
    for (let step = 0; step < 100; step++) {
      const next = step % 3;
      if (step % 25 === 0)
        await page
          .getByRole("combobox", { name: "Thu phóng" })
          .selectOption(["2", "0.5", "1.5", "1"][step / 25]);
      const started = performance.now();
      await pageSelect.selectOption(String(next));
      await expect(
        page.locator(`[data-pdf-page=p00${next + 1}]`),
      ).toBeVisible();
      const pixels = await page
        .locator("[data-pdf-canvas]")
        .evaluate((node: HTMLCanvasElement) => node.width * node.height);
      expect(pixels).toBeLessThanOrEqual(4_000_000);
      if (step % 25 > 2) timings.push(performance.now() - started);
    }
    timings.sort((a, b) => a - b);
    const endMetrics = new Map(
      (await cdp.send("Performance.getMetrics")).metrics.map(
        ({ name, value }) => [name, value],
      ),
    );
    expect(assets.length).toBe(warmRequests);
    console.log(
      "PDF page-switch p95 (ms)",
      Math.round(timings[Math.ceil(timings.length * 0.95) - 1]),
      "asset requests",
      assets.length,
      "main-thread task seconds",
      (
        (endMetrics.get("TaskDuration") ?? 0) -
        (startMetrics.get("TaskDuration") ?? 0)
      ).toFixed(2),
      "final JS heap MiB",
      ((endMetrics.get("JSHeapUsedSize") ?? 0) / 1024 ** 2).toFixed(1),
    );
  } finally {
    await context.close();
  }
});

test("prefetches only two pages and cancels them when the reader is hidden", async ({
  browser,
  baseURL,
  admin,
}) => {
  const links = await createRoom(admin);
  expect(
    (
      await admin.put(`/api/v1/workspaces/${links.workspaceId}/lesson`, {
        data: { lessonId: "lesson-001", version: 1 },
      })
    ).status(),
  ).toBe(204);
  const root = "/lessons/lesson-001/v1";
  const actual = await (await admin.get(root + "/manifest.json")).json();
  const extraPages = [4, 5].map((i) => ({
    id: "p00" + i,
    pdf: `page-00${i}.pdf`,
    metadata: `page-00${i}.json`,
  }));
  const context = await browser.newContext({ baseURL });
  const requests: string[] = [];
  const canceled: string[] = [];
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await context.route("**/lessons/lesson-001/v1/*", async (route) => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1)!;
    requests.push(file);
    if (file === "manifest.json")
      return route.fulfill({
        json: { ...actual, pages: [...actual.pages, ...extraPages] },
      });
    if (file === "page-002.pdf" || file === "page-003.pdf") await gate;
    await route.continue().catch(() => undefined);
  });
  const page = await context.newPage();
  page.on("requestfailed", (request) =>
    canceled.push(new URL(request.url()).pathname),
  );
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ef1020");
  try {
    await page.goto(links.studentPath);
    await Promise.all([join({ context, page }), join(teacher)]);
    await expect(page.locator("[data-pdf-page=p001]")).toBeVisible({
      timeout: 15_000,
    });
    await expect
      .poll(() => requests)
      .toEqual(expect.arrayContaining(["page-002.pdf", "page-003.pdf"]));
    expect(requests.filter((file) => /page-00[45]/.test(file))).toEqual([]);
    await connected({ context, page }, teacher);
    await teacher.page
      .getByRole("button", { name: "Chia sẻ màn hình", exact: true })
      .click();
    await expect(page.locator("[data-pdf-page=p001]")).toBeHidden();
    await expect
      .poll(
        () => canceled.filter((path) => /page-00[23]\.pdf$/.test(path)).length,
      )
      .toBe(2);
  } finally {
    release();
    await Promise.all([context.close(), teacher.context.close()]);
  }
});

test("answers each typed field, draws owned annotations and reopens saved work", async ({
  browser,
  baseURL,
  admin,
  request: anonymous,
}) => {
  const links = await createRoom(admin);
  expect(
    (
      await admin.put(`/api/v1/workspaces/${links.workspaceId}/lesson`, {
        data: { lessonId: "lesson-001", version: 1 },
      })
    ).status(),
  ).toBe(204);
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ef1020");
  const student = await seat(browser, baseURL!, links.studentPath, "#14ef25");
  const selectPage = (side: Seat, index: number) =>
    side.page
      .getByRole("combobox", { name: "Trang tài liệu" })
      .selectOption(String(index));
  const saved = (side: Seat) => side.page.getByText("Đã lưu", { exact: true });
  const snapshot = async (page: string) => {
    const invite = new URL(links.studentPath, baseURL).hash.slice(1);
    const reply = await anonymous.get(
      `/api/v1/workspaces/${links.workspaceId}/snapshot?page=${page}`,
      {
        headers: { Authorization: "Bearer " + invite },
      },
    );
    expect(reply.status()).toBe(200);
    return (await reply.json()) as {
      objects: {
        kind: string;
        authorRole: string;
        payload: Record<string, unknown>;
      }[];
    };
  };
  try {
    await Promise.all([join(teacher), join(student)]);
    await expect(saved(student)).toBeVisible({ timeout: 12_000 });
    await expect(saved(teacher)).toBeVisible();
    await student.page.getByRole("radio", { name: "Câu q1 · B" }).check();
    await expect(
      teacher.page.getByRole("radio", { name: "Câu q1 · B" }),
    ).toBeChecked();
    await expect(
      teacher.page.getByRole("radio", { name: "Câu q1 · B" }),
    ).toBeDisabled();
    await student.page
      .getByRole("textbox", { name: "Câu q1 · q1-solution" })
      .fill("Em giải bằng phép trừ.");
    await expect(
      teacher.page.getByRole("textbox", { name: "Câu q1 · q1-solution" }),
    ).toHaveValue("Em giải bằng phép trừ.");

    await Promise.all([selectPage(student, 1), selectPage(teacher, 1)]);
    const numeric = student.page.getByRole("textbox", {
      name: "Câu q2 · q2-value",
    });
    await expect(numeric).toBeEditable();
    await numeric.fill("7x");
    await expect(numeric).toHaveAttribute("aria-invalid", "true");
    await numeric.fill("7,5");
    await expect(
      teacher.page.getByRole("textbox", { name: "Câu q2 · q2-value" }),
    ).toHaveValue("7.5");
    await expect(saved(student)).toBeVisible();

    const paper = student.page.locator("[data-pdf-page=p002]");
    await student.page
      .getByRole("combobox", { name: "Thu phóng" })
      .selectOption("1");
    await expect
      .poll(async () => (await paper.boundingBox())?.height ?? Infinity)
      .toBeLessThan(750);
    await student.page
      .getByRole("button", { name: "Bút", exact: true })
      .click();
    const bounds = (await paper.boundingBox())!;
    const x = bounds.x + bounds.width * 0.2;
    const y = bounds.y + bounds.height * 0.5;
    await student.page.mouse.move(x, y);
    await student.page.mouse.down();
    await student.page.mouse.move(x + 55, y + 20, { steps: 8 });
    await student.page.mouse.up();
    await expect
      .poll(async () =>
        (await snapshot("p002")).objects.filter(
          (row) => row.kind === "annotations",
        ),
      )
      .toHaveLength(1);
    await expect(saved(student)).toBeVisible();
    expect(
      (await snapshot("p002")).objects.find((row) => row.kind === "annotations")
        ?.payload,
    ).toMatchObject({ fieldId: "q2-work", kind: "pen" });
    await student.page
      .getByRole("button", { name: "Hoàn tác", exact: true })
      .click();
    await expect
      .poll(async () =>
        (await snapshot("p002")).objects.filter(
          (row) => row.kind === "annotations",
        ),
      )
      .toHaveLength(0);
    await student.page
      .getByRole("button", { name: "Làm lại", exact: true })
      .click();
    await expect
      .poll(async () =>
        (await snapshot("p002")).objects.filter(
          (row) => row.kind === "annotations",
        ),
      )
      .toHaveLength(1);
    await expect(saved(student)).toBeVisible();
    await student.page
      .getByRole("button", { name: "Tô sáng", exact: true })
      .click();
    await student.page.mouse.move(x, y + 40);
    await student.page.mouse.down();
    await student.page.mouse.move(x + 40, y + 40, { steps: 6 });
    await student.page.mouse.up();
    await expect
      .poll(async () =>
        (await snapshot("p002")).objects.some(
          (row) => row.payload.kind === "highlight",
        ),
      )
      .toBe(true);
    await student.page
      .getByRole("button", { name: "Văn bản", exact: true })
      .click();
    await student.page.mouse.click(x, y + 80);
    await student.page
      .getByRole("textbox", { name: "Chữ trên PDF" })
      .fill("Chú thích");
    await student.page.getByRole("button", { name: "Thêm chữ" }).click();
    await expect
      .poll(async () =>
        (await snapshot("p002")).objects.some(
          (row) => row.payload.text === "Chú thích",
        ),
      )
      .toBe(true);
    await teacher.page
      .getByRole("button", { name: "Tẩy", exact: true })
      .click();
    const teacherPaper = (await teacher.page
      .locator("[data-pdf-page=p002]")
      .boundingBox())!;
    await teacher.page.mouse.click(
      teacherPaper.x + teacherPaper.width * 0.2,
      teacherPaper.y + teacherPaper.height * 0.5,
    );
    await expect
      .poll(async () =>
        (await snapshot("p002")).objects.some(
          (row) => row.payload.kind === "pen",
        ),
      )
      .toBe(true);
    await student.page
      .getByRole("button", { name: "Tẩy", exact: true })
      .click();
    await student.page.mouse.click(x + 20, y + 40);
    await expect
      .poll(async () =>
        (await snapshot("p002")).objects.some(
          (row) => row.payload.kind === "highlight",
        ),
      )
      .toBe(false);
    await student.page
      .getByRole("button", { name: "Chọn / trả lời", exact: true })
      .click();

    await Promise.all([selectPage(student, 2), selectPage(teacher, 2)]);
    await student.page.getByRole("checkbox", { name: "Câu q3 · A" }).check();
    await student.page.getByRole("checkbox", { name: "Câu q3 · C" }).check();
    await expect(
      teacher.page.getByRole("checkbox", { name: "Câu q3 · C" }),
    ).toBeChecked();
    await expect(saved(student)).toBeVisible();
    await student.page.reload();
    await expect(student.page.locator("[data-pdf-page=p003]")).toBeVisible();
    await selectPage(student, 0);
    await expect(
      student.page.getByRole("radio", { name: "Câu q1 · B" }),
    ).toBeChecked();
    await expect(
      student.page.getByRole("textbox", { name: "Câu q1 · q1-solution" }),
    ).toHaveValue("Em giải bằng phép trừ.");
    await selectPage(student, 2);
    await expect(
      student.page.getByRole("checkbox", { name: "Câu q3 · A" }),
    ).toBeChecked();
    await expect(
      student.page.getByRole("checkbox", { name: "Câu q3 · C" }),
    ).toBeChecked();
  } finally {
    await Promise.all([teacher.context.close(), student.context.close()]);
  }
});

test("follows teacher focus without interrupting IME and recovers an unacknowledged edit", async ({
  browser,
  baseURL,
  admin,
  request: anonymous,
}) => {
  const links = await createRoom(admin);
  expect(
    (
      await admin.put(`/api/v1/workspaces/${links.workspaceId}/lesson`, {
        data: { lessonId: "lesson-001", version: 1 },
      })
    ).status(),
  ).toBe(204);
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#e82030");
  const student = await seat(browser, baseURL!, links.studentPath, "#18df25");
  const selectPage = (side: Seat, index: number) =>
    side.page
      .getByRole("combobox", { name: "Trang tài liệu" })
      .selectOption(String(index));
  const paper = (side: Seat, index: number) =>
    side.page.locator(`[data-pdf-page=p00${index}]`);
  const answer = (side: Seat) =>
    side.page.getByRole("textbox", { name: "Câu q1 · q1-solution" });
  try {
    await Promise.all([join(teacher), join(student)]);
    await expect(answer(student)).toBeEditable({ timeout: 12_000 });
    await answer(teacher).focus();
    await expect(
      student.page.locator("[data-study-question=q1]"),
    ).toBeVisible();
    const bounds = (await paper(teacher, 1).boundingBox())!;
    const startCursor = performance.now();
    await teacher.page.mouse.move(bounds.x + bounds.width * 0.1, bounds.y + 80);
    await expect(student.page.locator("[data-remote-cursor]")).toBeVisible();
    console.log(
      "Remote cursor visible (ms)",
      Math.round(performance.now() - startCursor),
    );

    await answer(student).focus();
    await answer(student).dispatchEvent("compositionstart");
    await answer(student).fill("Bản nháp tiếng Việt");
    await selectPage(teacher, 1);
    await expect(
      teacher.page.getByText("Đã lưu", { exact: true }),
    ).toBeVisible();
    await expect(paper(student, 1)).toBeVisible();
    await answer(student).dispatchEvent("compositionend");
    await expect(paper(student, 2)).toBeVisible();
    await selectPage(student, 2);
    await expect(paper(student, 3)).toBeVisible();
    await expect(paper(teacher, 2)).toBeVisible();
    await selectPage(teacher, 0);
    await expect(paper(teacher, 1)).toBeVisible();
    await expect(paper(student, 1)).toBeVisible();
    await expect(answer(teacher)).toHaveValue("Bản nháp tiếng Việt");

    await student.page.evaluate(() =>
      (window as FixtureWindow).testDropLearning!(),
    );
    const edit = "Khôi phục sau khi tải lại";
    await answer(student).fill(edit);
    await expect(
      student.page.getByText("Đang lưu…", { exact: true }),
    ).toBeVisible();
    await expect(teacher.page.locator("[data-study-draft]")).toContainText(
      edit,
    );
    await expect(answer(teacher)).toHaveValue("Bản nháp tiếng Việt");
    await student.page.reload();
    await expect(answer(teacher)).toHaveValue(edit);
    await expect(answer(student)).toHaveValue(edit);
    await expect(
      student.page.getByText("Đã lưu", { exact: true }),
    ).toBeVisible();
    const invite = new URL(links.studentPath, baseURL).hash.slice(1);
    const reply = await anonymous.get(
      `/api/v1/workspaces/${links.workspaceId}/snapshot?page=p001`,
      {
        headers: { Authorization: "Bearer " + invite },
      },
    );
    expect(reply.status()).toBe(200);
    expect(await reply.json()).toMatchObject({
      workspaceRevision: 3,
      objects: [
        { kind: "responses", payload: { fieldId: "q1-solution", value: edit } },
      ],
    });
    await student.context.setOffline(true);
    await student.page.evaluate(() =>
      (window as FixtureWindow).testCloseSocket!(),
    );
    await expect(
      student.page.getByText("Đang ngoại tuyến", { exact: true }),
    ).toBeVisible();
    await answer(student).fill("Sửa khi đường mạng đang ngắt");
    await expect(
      student.page.getByText("Chờ gửi", { exact: true }),
    ).toBeVisible();
    await student.context.setOffline(false);
    await expect(answer(teacher)).toHaveValue("Sửa khi đường mạng đang ngắt", {
      timeout: 12_000,
    });

    const sides = [student, teacher];
    await Promise.all(
      sides.map((side) =>
        side.page.getByRole("button", { name: "Bút", exact: true }).click(),
      ),
    );
    await Promise.all(
      sides.map(async (side, i) => {
        const box = (await paper(side, 1).boundingBox())!;
        const x = box.x + box.width * 0.35;
        const y = box.y + box.height * (0.25 + i * 0.05);
        await side.page.mouse.move(x, y);
        await side.page.mouse.down();
        await side.page.mouse.move(x + 65, y + 15, { steps: 8 });
      }),
    );
    await Promise.all(
      sides.map((side) =>
        expect(side.page.locator('[data-peer-preview="true"]')).toBeVisible(),
      ),
    );
    await Promise.all(sides.map((side) => side.page.mouse.up()));
    const final = async () =>
      (
        await (
          await anonymous.get(
            `/api/v1/workspaces/${links.workspaceId}/snapshot?page=p001`,
            {
              headers: { Authorization: "Bearer " + invite },
            },
          )
        ).json()
      ).objects.filter((row: { kind: string }) => row.kind === "annotations");
    await expect.poll(final).toHaveLength(2);
  } finally {
    await Promise.all([teacher.context.close(), student.context.close()]);
  }
});

test("restores chat locations locally and preserves shared notes and teacher feedback", async ({
  browser,
  baseURL,
  admin,
}) => {
  const links = await createRoom(admin);
  expect(
    (
      await admin.put(`/api/v1/workspaces/${links.workspaceId}/lesson`, {
        data: { lessonId: "lesson-001", version: 1 },
      })
    ).status(),
  ).toBe(204);
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ef1020");
  const student = await seat(browser, baseURL!, links.studentPath, "#14ef25");
  for (const { context } of [teacher, student]) {
    await context.route(
      "**/lessons/lesson-001/v1/manifest.json",
      async (route) => {
        const response = await route.fetch();
        const manifest = await response.json();
        manifest.pages[0].label = "8";
        await route.fulfill({ response, json: manifest });
      },
    );
  }
  const selectPage = (side: Seat, index: number) =>
    side.page
      .getByRole("combobox", { name: "Trang tài liệu" })
      .selectOption(String(index));
  const paper = (side: Seat, index: number) =>
    side.page.locator(`[data-pdf-page=p00${index}]`);
  const answer = (side: Seat) =>
    side.page.getByRole("textbox", { name: "Câu q1 · q1-solution" });
  const chat = (side: Seat) =>
    side.page.getByRole("log", { name: "Tin nhắn lớp học" });
  const linkedPage = (side: Seat) =>
    chat(side).getByRole("button", { name: "Mở trang 8" });
  const conversation = (side: Seat) =>
    side.page.getByRole("button", { name: "Ghi chú và nhận xét", exact: true });
  const notes = (side: Seat) =>
    side.page.getByRole("region", { name: "Ghi chú chung" });
  const progress = (side: Seat) =>
    side.page.getByRole("region", { name: "Tiến độ và nhận xét" });
  const message = "Xem lại <b>câu này</b> nhé.";
  const feedback = "Thử giải thích thêm bước cuối.";
  try {
    await Promise.all([join(teacher), join(student)]);
    await connected(teacher, student);
    await answer(teacher).focus();
    await expect(
      student.page.locator("[data-study-question=q1]"),
    ).toBeVisible();
    const composer = teacher.page.getByRole("textbox", {
      name: "Nhập tin nhắn",
    });
    await composer.fill(message);
    await composer.dispatchEvent("keydown", {
      key: "Enter",
      isComposing: true,
    });
    await expect(chat(student).getByText(message, { exact: true })).toHaveCount(
      0,
    );
    await composer.press("Enter");
    await expect(linkedPage(student)).toBeVisible();
    await expect(linkedPage(student)).toHaveAttribute(
      "title",
      "Trang 8 · Câu 1",
    );
    await expect(linkedPage(student)).toHaveText("");
    await expect(
      chat(student).getByText(message, { exact: true }),
    ).toBeVisible();
    await expect(chat(student).locator("b")).toHaveCount(0);
    expect(
      await teacher.page.evaluate(() =>
        (window as FixtureWindow).testReplayChat!(),
      ),
    ).toBe(true);

    await selectPage(teacher, 1);
    await expect(paper(student, 2)).toBeVisible();
    await teacher.page
      .getByRole("button", { name: "Chia sẻ màn hình", exact: true })
      .click();
    await expect(paper(student, 2)).toBeHidden();
    await seesColor(student.page, "red");
    await student.page.getByRole("button", { name: "Về sách" }).click();
    await expect(paper(student, 2)).toBeVisible();
    await student.page.getByRole("button", { name: "Xem màn hình" }).click();
    await linkedPage(student).click();
    await expect(
      student.page.locator("[data-study-question=q1]"),
    ).toBeVisible();
    await expect(
      teacher.page.getByRole("button", { name: "Dừng chia sẻ", exact: true }),
    ).toBeVisible();
    await teacher.page
      .getByRole("button", { name: "Dừng chia sẻ", exact: true })
      .click();
    await expect(paper(teacher, 2)).toBeVisible();
    await linkedPage(teacher).click();
    await expect(paper(teacher, 1)).toBeVisible();
    await expect(
      student.page.locator("[data-study-question=q1]"),
    ).toBeVisible();
    await Promise.all([
      conversation(student).click(),
      conversation(teacher).click(),
    ]);
    await expect(
      progress(student).getByText("Chưa làm", { exact: true }),
    ).toBeVisible();
    await answer(teacher).focus();
    await answer(student).fill("Kết quả là 42.");
    await expect(answer(teacher)).toHaveValue("Kết quả là 42.");
    await expect(
      progress(student).getByText("Đang làm", { exact: true }),
    ).toBeVisible();

    const noteText = notes(student).getByRole("textbox", {
      name: "Nội dung ghi chú",
    });
    await noteText.fill("Ghi chú tiếng Việt.");
    await notes(student).getByRole("button", { name: "Thêm ghi chú" }).click();
    await expect(notes(teacher).getByText("Ghi chú tiếng Việt.")).toBeVisible();
    await expect(
      notes(teacher).getByRole("button", { name: "Xóa ghi chú" }),
    ).toHaveCount(0);
    await notes(student).getByRole("button", { name: "Sửa ghi chú" }).click();
    await noteText.fill("Ghi chú đã sửa.");
    await notes(student).getByRole("button", { name: "Lưu ghi chú" }).click();
    await expect(notes(teacher).getByText("Ghi chú đã sửa.")).toBeVisible();

    await progress(teacher)
      .getByRole("combobox", { name: "Tiến độ" })
      .selectOption("needs_revision");
    await progress(teacher)
      .getByRole("textbox", { name: "Nhận xét của giáo viên" })
      .fill(feedback);
    await progress(teacher)
      .getByRole("button", { name: "Lưu nhận xét" })
      .click();
    await expect(
      progress(student).getByText("Cần sửa", { exact: true }),
    ).toBeVisible();
    await expect(progress(student).getByText(feedback)).toBeVisible();
    await expect(answer(student)).toHaveValue("Kết quả là 42.");

    await Promise.all(
      [teacher, student].map((side) =>
        side.page
          .getByRole("button", { name: "Rời phòng", exact: true })
          .click(),
      ),
    );
    await Promise.all([teacher.page.reload(), student.page.reload()]);
    await Promise.all([join(teacher), join(student)]);
    await selectPage(teacher, 1);
    await expect(paper(student, 2)).toBeVisible();
    await expect(linkedPage(student)).toHaveCount(1);
    await linkedPage(student).click();
    await expect(
      student.page.locator("[data-study-question=q1]"),
    ).toBeVisible();
    await expect(paper(teacher, 2)).toBeVisible();
    await linkedPage(teacher).click();
    await expect(paper(teacher, 1)).toBeVisible();
    await Promise.all([
      conversation(student).click(),
      conversation(teacher).click(),
    ]);
    await expect(notes(teacher).getByText("Ghi chú đã sửa.")).toBeVisible();
    await expect(progress(student).getByText(feedback)).toBeVisible();
    await expect(answer(student)).toHaveValue("Kết quả là 42.");
    await notes(student).getByRole("button", { name: "Xóa ghi chú" }).click();
    await expect(notes(teacher).getByText("Ghi chú đã sửa.")).toHaveCount(0);

    const history = await admin.get(
      `/api/v1/workspaces/${links.workspaceId}/chat`,
    );
    expect(await history.json()).toMatchObject({
      messages: [
        { body: message, anchor: { pageId: "p001", questionId: "q1" } },
      ],
    });
  } finally {
    await Promise.all([teacher.context.close(), student.context.close()]);
  }
});

test("switches books on one pair of links and restores separate answers and chat context", async ({
  page,
  browser,
  baseURL,
  admin,
}) => {
  const className = "Lớp có hai sách " + crypto.randomUUID().slice(0, 6);
  const links = await createRoom(admin, className);
  await page.context().addCookies((await admin.storageState()).cookies);
  await page.goto("/admin");
  await page.getByRole("searchbox", { name: "Tìm lớp học" }).fill(className);
  await page.getByRole("button", { name: "Tìm", exact: true }).click();
  await page
    .getByRole("row")
    .filter({ hasText: className })
    .getByRole("button", { name: "Quản lý link" })
    .click();
  const detail = page.getByRole("dialog");
  for (const title of [
    "Synthetic linear equations · v1",
    "Synthetic practice sheet · v1",
  ]) {
    await detail
      .getByRole("combobox", { name: "Tài liệu", exact: true })
      .selectOption({ label: title });
    await detail
      .getByRole("button", { name: "Gắn tài liệu", exact: true })
      .click();
    await expect(
      detail.getByRole("listitem").filter({ hasText: title }),
    ).toBeVisible();
  }
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ff0000");
  const student = await seat(browser, baseURL!, links.studentPath, "#00ff00");
  const select = ({ page }: Seat) =>
    page.getByRole("combobox", { name: "Tài liệu của lớp" });
  const answer = ({ page }: Seat) =>
    page.getByRole("textbox", { name: "Câu q1 · q1-solution" });
  const save = async (value: string) => {
    await answer(student).fill(value);
    await answer(student).blur();
    await expect(answer(teacher)).toHaveValue(value);
  };
  try {
    await Promise.all([join(teacher), join(student)]);
    await expect(select(student)).toBeDisabled();
    await expect(select(teacher)).toBeEnabled();
    await save("Bài làm trong sách đầu");
    await select(teacher).selectOption({
      label: "Synthetic practice sheet · v1",
    });
    await expect(select(student)).toHaveValue(
      await select(teacher).inputValue(),
    );
    await expect(answer(student)).toHaveValue("");
    await save("Bài làm trong sách thứ hai");
    await teacher.page
      .getByRole("textbox", { name: "Nhập tin nhắn" })
      .fill("Xem lại bài trong sách thứ hai");
    await teacher.page
      .getByRole("button", { name: "Gửi", exact: true })
      .click();
    const link = student.page
      .getByRole("article")
      .filter({ hasText: "Xem lại bài trong sách thứ hai" });
    await expect(link.getByRole("button")).toBeVisible();
    const draft = "Bài làm mới trong sách thứ hai";
    await answer(student).fill(draft);
    await select(teacher).selectOption({
      label: "Synthetic linear equations · v1",
    });
    await expect(answer(student)).toHaveValue("Bài làm trong sách đầu");
    await link.getByRole("button").click();
    await expect(answer(student)).toHaveValue(draft);
    await select(teacher).selectOption({
      label: "Synthetic practice sheet · v1",
    });
    await teacher.page.reload();
    await expect(answer(teacher)).toHaveValue(draft);
  } finally {
    await Promise.all([teacher.context.close(), student.context.close()]);
  }
});

test("plays a lesson track on both devices and grades saved answers as the teacher", async ({
  browser,
  baseURL,
  admin,
}) => {
  const links = await createRoom(admin);
  for (const lessonId of ["lesson-001", "lesson-002"]) {
    expect(
      (
        await admin.post(`/api/v1/workspaces/${links.workspaceId}/documents`, {
          data: { lessonId, version: 1 },
        })
      ).status(),
    ).toBe(204);
  }
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ff0000");
  const student = await seat(browser, baseURL!, links.studentPath, "#00ff00");
  try {
    for (const { context } of [teacher, student]) {
      await context.route(
        "**/lessons/lesson-002/v1/manifest.json",
        async (route) => {
          const response = await route.fetch();
          const manifest = await response.json();
          manifest.pages[0].audio[0].region = {
            x: 0.14,
            y: 0.15,
            width: 0.12,
            height: 0.04,
          };
          await route.fulfill({ response, json: manifest });
        },
      );
    }
    await Promise.all([join(teacher), join(student)]);
    await connected(teacher, student);
    await student.page.getByRole("radio", { name: "Câu q1 · B" }).check();
    const answer = student.page.getByRole("textbox", {
      name: "Câu q1 · q1-solution",
    });
    await answer.fill("Giải thích bài làm.");
    await answer.blur();
    await expect(
      teacher.page.getByRole("textbox", { name: "Câu q1 · q1-solution" }),
    ).toHaveValue("Giải thích bài làm.");
    await student.page.evaluate(() =>
      (window as FixtureWindow).testDropLearning!(),
    );
    await student.page.getByRole("radio", { name: "Câu q1 · A" }).check();
    await teacher.page
      .getByRole("button", { name: "Chấm bài", exact: true })
      .click();
    const grade = teacher.page.getByRole("complementary", {
      name: "Kết quả chấm bài",
    });
    await expect(grade.getByText("Đúng · 1/1")).toBeVisible();
    await expect(grade.getByText("Cần chấm tay")).toBeVisible();
    await expect(grade.getByText("Bỏ trống · 0/1")).toHaveCount(2);
    await expect(
      student.page.getByRole("button", { name: "Chấm bài" }),
    ).toHaveCount(0);
    await grade
      .getByText("Cần chấm tay")
      .locator("..")
      .getByRole("button")
      .click();
    await expect(
      teacher.page.getByRole("heading", {
        name: "Tiến độ và nhận xét · Câu 1",
      }),
    ).toBeVisible();
    await teacher.page
      .getByRole("combobox", { name: "Tài liệu của lớp" })
      .selectOption({ label: "Synthetic practice sheet · v1" });
    const playOnPage = teacher.page.getByRole("button", {
      name: "Phát Synthetic listening sample",
      exact: true,
    });
    await expect(playOnPage).toHaveAttribute("data-audio-region", "true");
    await playOnPage.click();
    const audio = ({ page }: Seat) => page.locator("audio[data-lesson-audio]");
    for (const side of [teacher, student])
      await expect
        .poll(() =>
          audio(side).evaluate(
            (element: HTMLAudioElement) =>
              !element.paused && element.currentTime > 0,
          ),
        )
        .toBe(true);
    await student.page.reload();
    await expect
      .poll(() =>
        audio(student).evaluate(
          (element: HTMLAudioElement) =>
            !element.paused && element.currentTime > 0,
        ),
      )
      .toBe(true);
    const [left, right] = await Promise.all(
      [teacher, student].map((side) =>
        audio(side).evaluate(
          (element: HTMLAudioElement) => element.currentTime,
        ),
      ),
    );
    expect(Math.abs(left - right)).toBeLessThan(0.8);
    await teacher.page
      .getByRole("button", {
        name: "Tạm dừng Synthetic listening sample",
        exact: true,
      })
      .click();
    await expect
      .poll(() =>
        audio(student).evaluate((element: HTMLAudioElement) => element.paused),
      )
      .toBe(true);
    await teacher.page
      .getByRole("button", { name: "Rời phòng", exact: true })
      .click();
    await student.page
      .getByRole("button", {
        name: "Phát Synthetic listening sample",
        exact: true,
      })
      .click();
    await expect
      .poll(() =>
        audio(student).evaluate((element: HTMLAudioElement) => !element.paused),
      )
      .toBe(true);
  } finally {
    await Promise.all([teacher.context.close(), student.context.close()]);
  }
});

test("shares repeated audio markers and checks only saved answers for the selected exercise", async ({
  browser,
  baseURL,
  admin,
}) => {
  const links = await createRoom(admin);
  const attached = await admin.post(
    `/api/v1/workspaces/${links.workspaceId}/documents`,
    {
      data: { lessonId: "lesson-002", version: 2 },
    },
  );
  expect(attached.status()).toBe(204);
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ef1020");
  const student = await seat(browser, baseURL!, links.studentPath, "#14ef25");
  const { page } = student;
  const choice = (id: string) =>
    page.getByRole("radio", { name: `Lựa chọn mẫu · ${id}`, exact: true });
  const check = page.getByRole("button", {
    name: "Kiểm tra · Bài 2",
    exact: true,
  });
  const correct = page.getByRole("img", { name: "Đúng", exact: true });
  const incorrect = page.getByRole("img", { name: "Sai", exact: true });
  try {
    await Promise.all([join(teacher), join(student)]);
    const first = teacher.page.getByRole("button", {
      name: "Phát Track 003 · Bài 1",
      exact: true,
    });
    await expect(first).toHaveText("03");
    await first.click();
    const second = teacher.page.getByRole("button", {
      name: "Tạm dừng Track 003 · Bài 2",
      exact: true,
    });
    await expect(
      page.getByRole("button", {
        name: "Tạm dừng Track 003 · Bài 2",
        exact: true,
      }),
    ).toHaveAttribute("aria-pressed", "true");
    await second.click();
    await expect(
      page.getByRole("button", { name: "Phát Track 003 · Bài 1", exact: true }),
    ).toHaveAttribute("aria-pressed", "false");

    await page.setViewportSize({ width: 1100, height: 640 });
    const zoom = { name: "Thu phóng", exact: true };
    await teacher.page.getByRole("combobox", zoom).selectOption({ value: "1" });
    await expect(page.getByRole("combobox", zoom)).toHaveValue("1");
    await expect(check).toBeVisible();
    await expect(
      check.getByText("Kiểm tra", { exact: true }),
    ).not.toBeVisible();
    await expect
      .poll(() =>
        check.evaluate((button) => {
          const region = button.parentElement!.getBoundingClientRect();
          return button.getBoundingClientRect().right <= region.right + 0.5;
        }),
      )
      .toBe(true);

    await choice("A").check();
    await check.click();
    await expect(incorrect).toBeVisible();
    await expect(correct).toHaveCount(0);
    await choice("B").check();
    await expect(incorrect).toHaveCount(0);
    await check.click();
    await expect(correct).toBeVisible();
    await expect(check.getByText("1/1", { exact: true })).toBeVisible();
    const response = page.getByRole("textbox", {
      name: "Câu q1 · q1-solution",
    });
    await expect(response).toHaveCSS("border-bottom-style", "solid");
    const checkWriting = page.getByRole("button", {
      name: "Kiểm tra · Bài 1",
      exact: true,
    });
    await checkWriting.click();
    await expect(checkWriting).toHaveAttribute("title", /Chưa trả lời/);
    await response.fill("A sample response");
    await checkWriting.click();
    await expect(checkWriting).toHaveAttribute("title", /cần chấm tay/);
    await expect(checkWriting.getByText("GV", { exact: true })).toBeVisible();
    await expect(checkWriting).not.toContainText("0/1");
    await expect(page.getByText("Explain the reasoning")).toHaveCount(0);
    await expect(correct).toHaveCount(1);
  } finally {
    await Promise.all([teacher.context.close(), student.context.close()]);
  }
});

test("pins one lesson and persists separate, revisioned learning objects", async ({
  baseURL,
  request: anonymous,
  admin,
}) => {
  const first = await createRoom(admin);
  const second = await createRoom(admin);
  const content = { lessonId: "lesson-001", version: 1 };
  const bind = (id: string) => "/api/v1/workspaces/" + id + "/lesson";
  expect(
    (await anonymous.put(bind(first.workspaceId), { data: content })).status(),
  ).toBe(401);
  expect(
    (
      await admin.put(bind(first.workspaceId), {
        data: { ...content, version: 99 },
      })
    ).status(),
  ).toBe(404);
  for (const id of [first.workspaceId, first.workspaceId, second.workspaceId]) {
    expect((await admin.put(bind(id), { data: content })).status()).toBe(204);
  }

  const token = (path: string) => new URL(path, baseURL).hash.slice(1);
  const snapshot = (workspace: string, path: string, page: string) =>
    anonymous.get(`/api/v1/workspaces/${workspace}/snapshot?page=${page}`, {
      headers: { Authorization: "Bearer " + token(path) },
    });
  expect(
    (await snapshot(second.workspaceId, first.studentPath, "p001")).status(),
  ).toBe(401);
  expect(
    (await snapshot(first.workspaceId, first.teacherPath, "missing")).status(),
  ).toBe(404);
  const initial = await snapshot(first.workspaceId, first.studentPath, "p001");
  expect(initial.status()).toBe(200);
  expect(await initial.json()).toMatchObject({
    lesson: {
      id: "lesson-001",
      version: 1,
      manifestPath: "/lessons/lesson-001/v1/manifest.json",
    },
    workspaceRevision: 1,
    pageId: "p001",
    objects: [],
  });

  const createHub = () =>
    new HubConnectionBuilder()
      .withUrl(new URL("/hubs/classroom", baseURL).href, {
        skipNegotiation: true,
        transport: HttpTransportType.WebSockets,
      })
      .configureLogging(LogLevel.None)
      .build();
  const teacher = createHub();
  const student = createHub();
  type Op = {
    schemaVersion: number;
    workspaceId: string;
    sessionId: string;
    operationId: string;
    kind: string;
    expectedObjectRevision: number;
    payload: object;
  };
  type Result = {
    status: string;
    workspaceRevision: number;
    value: { revision: number };
  };
  const apply = (hub: typeof teacher, op: Op) =>
    hub.invoke<Result>("ApplyLearningOperation", op);
  const joinHub = (hub: typeof teacher, path: string) =>
    hub.invoke<{ state: { sessionId: string } }>(
      "Join",
      token(path),
      crypto.randomUUID(),
      null,
    );

  try {
    await Promise.all([teacher.start(), student.start()]);
    const [, admitted] = await Promise.all([
      joinHub(teacher, first.teacherPath),
      joinHub(student, first.studentPath),
    ]);
    const chatId = crypto.randomUUID();
    const anchor = { pageId: "p001", questionId: "q1" };
    await expect(
      student.invoke("SendAnchoredChat", chatId, "Câu hỏi", {
        ...anchor,
        pageId: "p002",
      }),
    ).rejects.toThrow(/Invalid chat location/);
    const sent = await student.invoke(
      "SendAnchoredChat",
      chatId,
      "Câu hỏi",
      anchor,
    );
    expect(
      await student.invoke("SendAnchoredChat", chatId, "Câu hỏi", anchor),
    ).toEqual(sent);
    await expect(
      student.invoke("SendAnchoredChat", chatId, "Câu hỏi", {
        ...anchor,
        questionId: null,
      }),
    ).rejects.toThrow(/Invalid chat message ID/);
    const compose = (
      kind: string,
      payload: object,
      expectedObjectRevision = 0,
    ): Op => ({
      kind,
      payload,
      expectedObjectRevision,
      schemaVersion: 1,
      workspaceId: first.workspaceId,
      sessionId: admitted.state.sessionId,
      operationId: crypto.randomUUID(),
    });
    const response = compose("response.upsert", {
      fieldId: "q1-answer",
      value: "B",
    });
    await expect(apply(teacher, response)).rejects.toThrow(
      /unavailable to this role/,
    );
    await expect(
      apply(student, { ...response, workspaceId: second.workspaceId }),
    ).rejects.toThrow(/Invalid learning operation/);
    await expect(
      apply(student, {
        ...response,
        payload: { fieldId: "q1-answer", value: "Z" },
      }),
    ).rejects.toThrow(/Invalid learning object/);
    const event = new Promise<Result>((resolve) =>
      teacher.on("LearningChanged", (_id, value: Result) => resolve(value)),
    );
    const commit = await apply(student, response);
    expect(commit).toMatchObject({ status: "committed", workspaceRevision: 2 });
    expect(await event).toEqual(commit);
    expect(await apply(student, response)).toMatchObject({
      status: "duplicate",
      workspaceRevision: 2,
    });
    await expect(
      apply(student, {
        ...response,
        payload: { fieldId: "q1-answer", value: "A" },
      }),
    ).rejects.toThrow(/already used/);
    expect(
      await apply(
        student,
        compose("response.upsert", { fieldId: "q1-answer", value: "A" }),
      ),
    ).toMatchObject({
      status: "conflict",
      workspaceRevision: 2,
      value: { payload: { value: "B" } },
    });

    const review = compose("review.upsert", {
      questionId: "q1",
      status: "complete",
      comment: "Tốt",
    });
    await expect(apply(student, review)).rejects.toThrow(
      /unavailable to this role/,
    );
    expect((await apply(teacher, review)).status).toBe("committed");
    const noteId = crypto.randomUUID();
    const note = await apply(
      student,
      compose("note.upsert", { noteId, body: "Ghi chú thử", pageId: "p001" }),
    );
    const noteDelete = compose("note.delete", { noteId }, note.value.revision);
    await expect(apply(teacher, noteDelete)).rejects.toThrow(
      /belongs to the other role/,
    );
    const annotationId = crypto.randomUUID();
    const stroke = compose("annotation.upsert", {
      annotationId,
      pageId: "p002",
      fieldId: "q2-work",
      kind: "pen",
      points: [{ x: 0.2, y: 0.5 }],
      style: { color: "#000000", width: 0.005, opacity: 1 },
    });
    await expect(
      apply(
        student,
        compose("response.upsert", {
          fieldId: "q2-work",
          value: [annotationId],
        }),
      ),
    ).rejects.toThrow(/Ink references/);
    expect((await apply(student, stroke)).status).toBe("committed");
    expect(
      (
        await apply(
          student,
          compose("response.upsert", {
            fieldId: "q2-work",
            value: [annotationId],
          }),
        )
      ).status,
    ).toBe("committed");

    await Promise.all([teacher.invoke("Leave"), student.invoke("Leave")]);
    expect(
      await (
        await snapshot(first.workspaceId, first.teacherPath, "p001")
      ).json(),
    ).toMatchObject({
      objects: [
        { kind: "responses", authorRole: "student", payload: { value: "B" } },
        { kind: "reviews", authorRole: "teacher", payload: { comment: "Tốt" } },
        {
          kind: "notes",
          authorRole: "student",
          payload: { body: "Ghi chú thử" },
        },
      ],
    });
    expect(
      await (
        await snapshot(first.workspaceId, first.studentPath, "p002")
      ).json(),
    ).toMatchObject({
      objects: [
        { kind: "annotations", id: annotationId },
        { kind: "responses", payload: { value: [annotationId] } },
      ],
    });
    expect(
      await (
        await snapshot(second.workspaceId, second.studentPath, "p001")
      ).json(),
    ).toMatchObject({ objects: [] });
    const resumed = await joinHub(student, first.studentPath);
    expect(
      await apply(student, { ...response, sessionId: resumed.state.sessionId }),
    ).toMatchObject({ status: "duplicate", workspaceRevision: 2 });
    const cleared = await apply(student, {
      ...noteDelete,
      sessionId: resumed.state.sessionId,
    });
    expect(cleared).toMatchObject({
      status: "committed",
      value: { deleted: true },
    });
    expect(
      await (
        await snapshot(first.workspaceId, first.teacherPath, "p001")
      ).json(),
    ).toMatchObject({
      objects: [{ kind: "responses" }, { kind: "reviews" }],
    });
    expect(
      (
        await admin.patch(`/api/v1/workspaces/${first.workspaceId}/links`, {
          data: { enabled: false },
        })
      ).status(),
    ).toBe(204);
    expect(
      (await snapshot(first.workspaceId, first.teacherPath, "p001")).status(),
    ).toBe(401);
    expect(
      await student.invoke("ReadLearningPage", "p001", null),
    ).toMatchObject({
      objects: [{ kind: "responses" }, { kind: "reviews" }],
    });
  } finally {
    await Promise.all([teacher.stop(), student.stop()]);
  }
});

test("keeps the stage tall and shows the actual local and remote audio levels", async ({
  browser,
  baseURL,
  admin: request,
}) => {
  const links = await createRoom(request);
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ef1020");
  const student = await seat(browser, baseURL!, links.studentPath, "#14ef25");
  try {
    const page = teacher.page;
    await page.evaluate(() => {
      const fixture = window as FixtureWindow;
      const media = navigator.mediaDevices;
      const nativeCapture = media.getUserMedia.bind(media);
      media.getUserMedia = async (constraints) => {
        if (!constraints?.audio) return nativeCapture(constraints);
        const context = new AudioContext();
        const oscillator = context.createOscillator();
        const volume = context.createGain();
        const destination = context.createMediaStreamDestination();
        oscillator.frequency.value = 370;
        volume.gain.value = 0;
        oscillator.connect(volume).connect(destination);
        oscillator.start();
        fixture.testSetSignalGain = (gain) => {
          volume.gain.value = gain;
        };
        await context.resume();
        return destination.stream;
      };
    });

    await Promise.all([join(teacher), join(student)]);
    await connected(teacher, student);
    const people = page.getByRole("complementary", { name: "Người tham gia" });
    await expect(people.getByRole("status")).toHaveText("Đã kết nối");
    await expect(
      page.getByRole("heading", { name: "Phòng học 1–1" }),
    ).toHaveCount(0);
    const stage = await page
      .getByLabel("Màn hình chia sẻ", { exact: true })
      .boundingBox();
    const toolbar = await page
      .getByRole("navigation", { name: "Điều khiển phòng học" })
      .boundingBox();
    expect(stage!.height).toBeGreaterThan(page.viewportSize()!.height * 0.95);
    expect(toolbar!.width).toBeLessThan(stage!.width * 0.65);
    expect(toolbar!.y + toolbar!.height).toBeLessThanOrEqual(
      stage!.y + stage!.height,
    );

    const local = people.getByRole("meter", {
      name: "Mức âm thanh của teacher1",
    });
    const remote = student.page.getByRole("meter", {
      name: "Mức âm thanh của teacher1",
    });
    await expect(
      page.getByRole("button", { name: "Tắt mic", exact: true }),
    ).toBeEnabled();
    await expect(local).toHaveAttribute("aria-valuenow", "0");
    await expect(remote).toHaveAttribute("aria-valuenow", "0");
    const gain = (level: number) =>
      page.evaluate(
        (level) => (window as FixtureWindow).testSetSignalGain!(level),
        level,
      );
    await page.waitForFunction(
      () => !!(window as FixtureWindow).testSetSignalGain,
    );
    await gain(0.028);
    await expect(local).toHaveAttribute("aria-valuenow", "2");
    await expect
      .poll(async () => Number(await remote.getAttribute("aria-valuenow")))
      .toBeGreaterThan(0);
    const remoteQuiet = Number(await remote.getAttribute("aria-valuenow"));
    await gain(0.34);
    await expect(local).toHaveAttribute("aria-valuenow", "4");
    await expect
      .poll(async () => Number(await remote.getAttribute("aria-valuenow")))
      .toBeGreaterThan(remoteQuiet);
    await page.getByRole("button", { name: "Tắt mic", exact: true }).click();
    await expect(local).toHaveAttribute("aria-valuenow", "0");
    await expect(remote).toHaveAttribute("aria-valuenow", "0");

    await people.getByRole("button", { name: "Ngôn ngữ", exact: true }).click();
    await people.getByRole("button", { name: "English", exact: true }).click();
    await expect(
      page
        .getByRole("complementary", { name: "Participants" })
        .getByRole("status"),
    ).toHaveText("Connected");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await page.getByRole("button", { name: "Select microphone" }).click();
    await expect(
      page
        .getByRole("group", { name: "Choose microphone input" })
        .getByRole("button", { name: "System default" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await page.evaluate(() => (window as FixtureWindow).testPicker!("reject"));
    await page
      .getByRole("button", { name: "Share screen", exact: true })
      .click();
    await expect(
      page.getByText("You canceled or declined screen sharing."),
    ).toBeVisible();
    await page.reload();
    await expect(page.getByText("Connected", { exact: true })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  } finally {
    await Promise.all([teacher.context.close(), student.context.close()]);
  }
});

test("switches inputs in a live call and preserves mute and screen sharing", async ({
  browser,
  baseURL,
  admin: request,
}) => {
  const links = await createRoom(request);
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ef1020");
  const student = await seat(browser, baseURL!, links.studentPath, "#14ef25");
  const page = teacher.page;
  try {
    await page.evaluate(() => {
      const fixture = window as FixtureWindow;
      const sources = [
        { deviceId: "mic-internal", kind: "audioinput", label: "Mic tích hợp" },
        { deviceId: "mic-usb", kind: "audioinput", label: "Mic USB" },
        {
          deviceId: "mic-unavailable",
          kind: "audioinput",
          label: "Mic đang bận",
        },
        {
          deviceId: "camera-internal",
          kind: "videoinput",
          label: "Camera tích hợp",
        },
        { deviceId: "camera-usb", kind: "videoinput", label: "Camera USB" },
      ] as const;
      const permitted = new Set<MediaDeviceKind>();
      const initialRequests = new Set<MediaDeviceKind>();
      const opened: MediaStreamTrack[] = [];
      const media = navigator.mediaDevices;
      const nativeCapture = media.getUserMedia.bind(media);
      media.enumerateDevices = async () =>
        sources
          .filter((source) => permitted.has(source.kind))
          .map((source) => ({
            ...source,
            groupId: source.deviceId,
            toJSON: () => source,
          }));
      media.getUserMedia = async (constraints) => {
        const kind = constraints?.audio ? "audioinput" : "videoinput";
        if (!initialRequests.has(kind)) {
          initialRequests.add(kind);
          throw new DOMException("Input not yet granted", "NotAllowedError");
        }
        const wanted =
          kind === "audioinput" ? constraints?.audio : constraints?.video;
        const selector =
          typeof wanted === "object" ? wanted.deviceId : undefined;
        const id =
          typeof selector === "object" && !Array.isArray(selector)
            ? selector.exact
            : undefined;
        if (id === "mic-unavailable")
          throw new DOMException(
            "Synthetic input unavailable",
            "NotReadableError",
          );
        const source = sources.find(
          (device) => device.kind === kind && (!id || device.deviceId === id),
        );
        const stream =
          kind === "audioinput"
            ? await nativeCapture({ audio: true })
            : document.createElement("canvas").captureStream(15);
        const track = stream.getTracks()[0];
        Object.defineProperty(track, "label", { value: source?.label });
        permitted.add(kind);
        opened.push(track);
        return stream;
      };
      fixture.testLiveInputs = () =>
        opened
          .filter((track) => track.readyState === "live")
          .map((track) => track.label);
    });

    await Promise.all([join(teacher), join(student)]);
    await connected(teacher, student);
    const outgoing = (kind: "audio" | "video") =>
      page.evaluate(
        (kind) => (window as FixtureWindow).testOutgoing!(kind),
        kind,
      );
    const receiveAudio = () =>
      student.page.evaluate(() =>
        (window as FixtureWindow).testAudioPackets!(),
      );
    const mic = page.getByRole("group", { name: "Thiết bị mic", exact: true });

    await page.getByRole("button", { name: "Chọn mic", exact: true }).click();
    await mic
      .getByRole("button", { name: "Cho phép xem danh sách mic" })
      .click();
    await expect(mic.getByRole("button", { name: "Mic USB" })).toBeEnabled();
    expect(
      await page.evaluate(() => (window as FixtureWindow).testLiveInputs!()),
    ).toEqual([]);
    await mic.getByRole("button", { name: "Mic tích hợp" }).click();
    await page.keyboard.press("Escape");
    await expect(mic).toBeHidden();
    await page.getByRole("button", { name: "Bật mic", exact: true }).click();
    await expect
      .poll(() => outgoing("audio"))
      .toEqual({ label: "Mic tích hợp", enabled: true });
    await expect.poll(receiveAudio).toBeGreaterThan(0);
    const audioBefore = await receiveAudio();
    await page.getByRole("button", { name: "Chọn mic", exact: true }).click();
    await mic.getByRole("button", { name: "Mic đang bận" }).click();
    await expect(mic.getByText(/Không thể đổi mic/)).toBeVisible();
    expect(await outgoing("audio")).toEqual({
      label: "Mic tích hợp",
      enabled: true,
    });
    await mic.getByRole("button", { name: "Mic USB" }).click();
    await expect
      .poll(() => outgoing("audio"))
      .toEqual({ label: "Mic USB", enabled: true });
    await expect(mic.getByRole("button", { name: "Mic USB" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect.poll(receiveAudio).toBeGreaterThan(audioBefore);
    expect(
      await page.evaluate(() => (window as FixtureWindow).testLiveInputs!()),
    ).toEqual(["Mic USB"]);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Tắt mic", exact: true }).click();
    await page.getByRole("button", { name: "Chọn mic", exact: true }).click();
    await mic.getByRole("button", { name: "Mic tích hợp" }).click();
    await expect
      .poll(() => outgoing("audio"))
      .toEqual({ label: "Mic tích hợp", enabled: false });
    await page.keyboard.press("Escape");

    const camera = page.getByRole("group", {
      name: "Thiết bị camera",
      exact: true,
    });
    await page
      .getByRole("button", { name: "Chọn camera", exact: true })
      .click();
    await camera
      .getByRole("button", { name: "Cho phép xem danh sách camera" })
      .click();
    await camera.getByRole("button", { name: "Camera USB" }).click();
    expect(await outgoing("video")).toBeNull();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Bật camera", exact: true }).click();
    await expect
      .poll(() => outgoing("video"))
      .toEqual({ label: "Camera USB", enabled: true });
    await page.getByRole("button", { name: "Chia sẻ màn hình" }).click();
    await seesColor(student.page, "red");
    await page
      .getByRole("button", { name: "Chọn camera", exact: true })
      .click();
    await camera.getByRole("button", { name: "Camera tích hợp" }).click();
    await expect(
      camera.getByRole("button", { name: "Camera tích hợp" }),
    ).toHaveAttribute("aria-pressed", "true");
    await seesColor(student.page, "red");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Dừng chia sẻ" }).click();
    await expect
      .poll(() => outgoing("video"))
      .toEqual({ label: "Camera tích hợp", enabled: true });
    for (const seat of [teacher, student])
      expect(
        await seat.page.evaluate(() =>
          (window as FixtureWindow).testConnectedPeers!(),
        ),
      ).toBe(1);
  } finally {
    await Promise.all([teacher.context.close(), student.context.close()]);
  }
});

test("both roles transmit real WebRTC video in turn while audio keeps flowing", async ({
  browser,
  baseURL,
  admin: request,
}) => {
  const links = await createRoom(request);
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ef1020");
  const student = await seat(browser, baseURL!, links.studentPath, "#14ef25");
  try {
    await join(teacher);
    await expect(
      teacher.page.getByText("Đang chờ người còn lại"),
    ).toBeVisible();
    await join(student);
    await connected(teacher, student);
    const count = (p: Page) =>
      p.evaluate(() => (window as FixtureWindow).testAudioPackets!());
    await expect.poll(() => count(student.page)).toBeGreaterThan(0);
    await expect.poll(() => count(teacher.page)).toBeGreaterThan(0);
    const before = await count(student.page);
    await teacher.page
      .getByRole("button", { name: "Chia sẻ màn hình" })
      .click();
    await expect(student.page.getByText("teacher1 đang chia sẻ")).toBeVisible();
    await expect(
      student.page.getByRole("button", { name: "Chia sẻ màn hình" }),
    ).toBeDisabled();
    await seesColor(student.page, "red");
    await expect.poll(() => count(student.page)).toBeGreaterThan(before);
    await teacher.page.getByRole("button", { name: "Dừng chia sẻ" }).click();
    await student.page
      .getByRole("button", { name: "Chia sẻ màn hình" })
      .click();
    await seesColor(teacher.page, "green");
    await student.page.evaluate(() =>
      (window as FixtureWindow).testEndShare!(),
    );
    await expect(
      teacher.page.getByRole("button", { name: "Chia sẻ màn hình" }),
    ).toBeEnabled();
    await expect(
      teacher.page.getByRole("button", { name: "Tắt mic" }),
    ).toBeEnabled();
  } finally {
    await Promise.all([teacher.context.close(), student.context.close()]);
  }
});

test("uses authenticated relay for both room directions and rejects invalid credentials", async ({
  browser,
  baseURL,
  admin: request,
}) => {
  test.skip(
    process.env.ILW_FORCE_RELAY !== "1",
    "Run against a test host configured with authenticated TURN.",
  );
  const shape = process.env.ILW_SHAPE_RELAY === "1";
  if (shape) test.setTimeout(105_000);
  const links = await createRoom(request);
  const delayed = shape
    ? await delayLocalTurn(process.env.Turn__Urls__0!)
    : undefined;
  const teacher = await seat(
    browser,
    baseURL!,
    links.teacherPath,
    "#ef1020",
    false,
    true,
    delayed?.port,
  );
  const student = await seat(
    browser,
    baseURL!,
    links.studentPath,
    "#14ef25",
    false,
    true,
    delayed?.port,
  );
  const peers = [teacher, student];
  const getSample = ({ page }: Seat) =>
    page.evaluate(() => (window as FixtureWindow).testMediaSample!());
  try {
    await Promise.all(peers.map(join));
    await Promise.all(
      peers.map(({ page }) =>
        expect(page.getByText("Đã kết nối", { exact: true })).toBeVisible({
          timeout: 12_000,
        }),
      ),
    );
    await teacher.page
      .getByRole("button", { name: "Chia sẻ màn hình", exact: true })
      .click();
    await seesColor(student.page, "red");
    for (const side of peers) {
      await expect
        .poll(() => getSample(side))
        .toMatchObject({ local: "relay", remote: "relay" });
      await expect
        .poll(async () => (await getSample(side))?.audioPackets ?? 0)
        .toBeGreaterThan(0);
    }
    console.log(
      "Sanitized TURN samples",
      JSON.stringify(await Promise.all(peers.map(getSample))),
    );
    const rejected = await teacher.page.evaluate(() =>
      (window as FixtureWindow).testRejectedRelay!(),
    );
    expect(rejected).toEqual({ completed: true, allocations: 0 });
    if (delayed) {
      delayed.setDelay(220);
      await expect
        .poll(async () => (await getSample(teacher))?.rttMs ?? 0, {
          timeout: 25_000,
        })
        .toBeGreaterThan(650);
      await expect
        .poll(() => getSample(teacher), { timeout: 15_000 })
        .toMatchObject({
          sendingVideo: true,
          videoCap: 8,
        });
      await expect
        .poll(() => getSample(teacher), { timeout: 15_000 })
        .toMatchObject({
          sendingVideo: false,
        });
      const during = await Promise.all(peers.map(getSample));
      for (const [index, side] of peers.entries()) {
        await expect
          .poll(async () => (await getSample(side))?.audioPackets ?? 0)
          .toBeGreaterThan(during[index]!.audioPackets);
      }
      console.log("Delayed TURN samples", JSON.stringify(during));
      delayed.setDelay(0);
      await expect
        .poll(() => getSample(teacher), { timeout: 35_000 })
        .toMatchObject({
          sendingVideo: true,
          videoCap: 24,
        });
      await seesColor(student.page, "red");
      expect(delayed.hasError()).toBe(false);
      console.log(
        "Recovered TURN samples",
        JSON.stringify(await Promise.all(peers.map(getSample))),
      );
    }
  } catch (error) {
    const failures = await Promise.allSettled(
      peers.map(({ page }) =>
        page.evaluate(() => (window as FixtureWindow).testIceDiagnostics!()),
      ),
    );
    console.log(
      "Sanitized ICE diagnostics",
      JSON.stringify(
        failures.flatMap((result) =>
          result.status === "fulfilled" ? [result.value] : [],
        ),
      ),
    );
    throw error;
  } finally {
    try {
      await Promise.all(peers.map(({ context }) => context.close()));
    } finally {
      delayed?.close();
    }
  }
});

test("rejects a duplicate seat and arbitrates simultaneous share requests", async ({
  browser,
  baseURL,
  admin: request,
}) => {
  const links = await createRoom(request);
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ef1020");
  const student = await seat(browser, baseURL!, links.studentPath, "#14ef25");
  const duplicate = await seat(browser, baseURL!, links.teacherPath, "#1510ef");
  try {
    await Promise.all([join(teacher), join(student)]);
    await connected(teacher, student);
    await join(duplicate);
    await expect(
      duplicate.page.getByText(
        /Link này đang mở trong tab hoặc trình duyệt khác/,
      ),
    ).toBeVisible();
    const participants = [teacher, student];
    await Promise.all(
      participants.map(async ({ page }) => {
        await page.evaluate(() =>
          (window as FixtureWindow).testPicker!("hold"),
        );
        await page.getByRole("button", { name: "Chia sẻ màn hình" }).click();
        await page.waitForFunction(
          () => !!(window as FixtureWindow).testChoose,
        );
      }),
    );
    await Promise.all(
      participants.map(({ page }) =>
        page.evaluate(() => (window as FixtureWindow).testChoose!()),
      ),
    );
    await expect
      .poll(async () => {
        const counts = await Promise.all(
          participants.map(({ page }) =>
            page.getByRole("button", { name: "Dừng chia sẻ" }).count(),
          ),
        );
        return counts.reduce((sum, count) => sum + count, 0);
      })
      .toBe(1);
    await expect
      .poll(async () => {
        const counts = await Promise.all(
          participants.map(({ page }) =>
            page.getByText("Người còn lại đã bắt đầu chia sẻ.").count(),
          ),
        );
        return counts.reduce((sum, count) => sum + count, 0);
      })
      .toBe(1);
    await teacher.context.close();
    await expect(
      student.page.getByText("Đang chờ người còn lại", { exact: true }),
    ).toBeVisible();
    await join(duplicate);
    await connected(duplicate, student);
  } finally {
    await Promise.all([
      teacher.context.close(),
      student.context.close(),
      duplicate.context.close(),
    ]);
  }
});

test("clears the media recovery notice when the peer connection recovers and after teacher rejoin", async ({
  browser,
  baseURL,
  admin,
}) => {
  const links = await createRoom(admin);
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ef1020");
  const student = await seat(browser, baseURL!, links.studentPath, "#14ef25");
  try {
    await Promise.all([join(teacher), join(student)]);
    await connected(teacher, student);
    const recovering = "Đang thử nối lại âm thanh và hình ảnh.";
    await student.page.evaluate((message) => {
      const observer = new MutationObserver(() => {
        if (document.body.textContent?.includes(message)) {
          document.body.dataset.recoveryNoticeSeen = "true";
          observer.disconnect();
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      (window as FixtureWindow).testFailMedia!();
    }, recovering);
    await expect(student.page.locator("body")).toHaveAttribute(
      "data-recovery-notice-seen",
      "true",
      { timeout: 11000 },
    );
    await connected(teacher, student);
    await expect(student.page.getByText(recovering)).toHaveCount(0);
    await teacher.page
      .getByRole("button", { name: "Rời phòng", exact: true })
      .click();
    await expect(
      student.page.getByText("Đang chờ người còn lại", { exact: true }),
    ).toBeVisible();
    await join(teacher);
    await connected(teacher, student);
    await expect(student.page.getByText(recovering)).toHaveCount(0);
  } finally {
    await Promise.all([teacher.context.close(), student.context.close()]);
  }
});

test("opening a different link in the same tab uses that link's seat", async ({
  browser,
  baseURL,
  admin: request,
}) => {
  const links = await createRoom(request);
  const initial = await seat(browser, baseURL!, links.teacherPath, "#ef1020");
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ee1020");
  try {
    await join(initial);
    await expect(
      initial.page.locator("footer").getByText("teacher1"),
    ).toBeVisible();
    await initial.page.evaluate((path) => {
      location.hash = new URL(path, location.href).hash;
    }, links.studentPath);
    await join(initial);
    await expect(
      initial.page.locator("footer").filter({ hasText: "student1 (bạn)" }),
    ).toBeVisible();
    await join(teacher);
    await connected(teacher, initial);
  } finally {
    await Promise.all([initial.context.close(), teacher.context.close()]);
  }
});

test("cancel and reconnect return the screen slot to both roles", async ({
  browser,
  baseURL,
  admin: request,
}) => {
  const links = await createRoom(request);
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ef1020");
  const student = await seat(browser, baseURL!, links.studentPath, "#14ef25");
  try {
    await Promise.all([join(teacher), join(student)]);
    await connected(teacher, student);
    const share = teacher.page.getByRole("button", {
      name: "Chia sẻ màn hình",
    });
    await teacher.page.evaluate(() =>
      (window as FixtureWindow).testPicker!("reject"),
    );
    await share.click();
    await expect(
      teacher.page.getByText("Bạn đã hủy hoặc từ chối chia sẻ."),
    ).toBeVisible();
    await teacher.page.evaluate(() =>
      (window as FixtureWindow).testPicker!("window"),
    );
    await share.click();
    await expect(
      teacher.page.getByText(/Hãy chọn một màn hình trong mục Toàn màn hình/),
    ).toBeVisible();
    expect(
      await teacher.page.evaluate(
        () => (window as FixtureWindow).testDisplayTrack?.readyState,
      ),
    ).toBe("ended");
    await expect(
      student.page.getByRole("button", { name: "Chia sẻ màn hình" }),
    ).toBeEnabled();
    await teacher.page.evaluate(() =>
      (window as FixtureWindow).testPicker!("normal"),
    );
    await share.click();
    await seesColor(student.page, "red");
    const incoming = () =>
      student.page.evaluate(() =>
        (window as FixtureWindow).testAudioPackets!(),
      );
    await expect.poll(incoming).toBeGreaterThan(0);
    const before = await incoming();
    await teacher.page.evaluate(() =>
      (window as FixtureWindow).testCloseSocket!(),
    );
    await expect(student.page.getByText("teacher1 đang chia sẻ")).toHaveCount(
      0,
    );
    await connected(teacher, student);
    for (const { page } of [teacher, student]) {
      expect(
        await page.evaluate(() =>
          (window as FixtureWindow).testConnectedPeers!(),
        ),
      ).toBe(1);
    }
    await expect.poll(incoming).toBeGreaterThan(before);
    await student.page
      .getByRole("button", { name: "Chia sẻ màn hình" })
      .click();
    await seesColor(teacher.page, "green");
  } finally {
    await Promise.all([teacher.context.close(), student.context.close()]);
  }
});

test("opens a lesson video on demand and locks authored hints when the teacher joins", async ({
  browser,
  baseURL,
  admin,
}) => {
  const links = await createRoom(admin);
  expect(
    (
      await admin.put(`/api/v1/workspaces/${links.workspaceId}/lesson`, {
        data: { lessonId: "lesson-surfaces", version: 1 },
      })
    ).status(),
  ).toBe(204);
  const videoPath = "/lessons/lesson-surfaces/v1/sample-video.mp4";
  const partial = await admin.get(videoPath, {
    headers: { Range: "bytes=0-31" },
  });
  expect(partial.status()).toBe(206);
  expect(partial.headers()["content-type"]).toBe("video/mp4");
  expect(partial.headers()["content-range"]).toMatch(/^bytes 0-31\/\d+$/);
  expect(partial.headers()["cache-control"]).toContain("immutable");
  expect((await partial.body()).length).toBe(32);
  expect(
    (await admin.get("/lessons/lesson-surfaces/v1/v1.hints.json")).status(),
  ).toBe(404);

  const contexts = await Promise.all([
    browser.newContext({ baseURL }),
    browser.newContext({ baseURL }),
  ]);
  try {
    const student = await contexts[0].newPage();
    const teacher = await contexts[1].newPage();
    let requests = 0;
    student.on("request", (request) => {
      if (request.url().endsWith(videoPath)) requests++;
    });
    await student.goto(links.studentPath);
    await join({ page: student, context: contexts[0] });
    await student
      .getByRole("combobox", { name: "Trang tài liệu" })
      .selectOption("1");
    const hint = student.getByRole("button", {
      name: "Gợi ý · Picture practice",
    });
    await hint.click();
    await expect(
      student.getByText("Quan sát hình rồi mô tả một chi tiết em thấy."),
    ).toBeVisible();
    expect(requests).toBe(0);
    await student
      .getByRole("button", { name: "Xem video · Synthetic video" })
      .click();
    const panel = student.getByRole("dialog", { name: "Synthetic video" });
    await expect(panel).toBeVisible();
    await panel.locator("video").evaluate(async (video: HTMLVideoElement) => {
      video.muted = true;
      await video.play();
    });
    await expect
      .poll(() =>
        panel
          .locator("video")
          .evaluate((video: HTMLVideoElement) => video.videoWidth),
      )
      .toBe(64);
    expect(requests).toBeGreaterThan(0);
    await expect(student.locator("[data-pdf-page=p002]")).toBeVisible();
    await panel.locator("video").evaluate((video) => {
      video.dataset.fixture = "same-player";
    });
    await student
      .getByRole("combobox", { name: "Trang tài liệu" })
      .selectOption("2");
    await expect(student.locator("[data-pdf-page=p003]")).toBeVisible();
    await expect(panel.locator("video")).toHaveAttribute(
      "data-fixture",
      "same-player",
    );
    await panel.getByRole("button", { name: "Đóng video" }).click();
    await expect(panel).toBeHidden();
    await student
      .getByRole("combobox", { name: "Trang tài liệu" })
      .selectOption("1");
    await hint.click();
    await expect(
      student.getByText("Quan sát hình rồi mô tả một chi tiết em thấy."),
    ).toBeVisible();
    await teacher.goto(links.teacherPath);
    await join({ page: teacher, context: contexts[1] });
    await expect(hint).toBeHidden();
    await expect(
      student.getByText("Quan sát hình rồi mô tả một chi tiết em thấy."),
    ).toBeHidden();
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("rejects direct hint calls while the teacher is present or reserved", async ({
  baseURL,
  admin,
}) => {
  const links = await createRoom(admin);
  expect(
    (
      await admin.put(`/api/v1/workspaces/${links.workspaceId}/lesson`, {
        data: { lessonId: "lesson-surfaces", version: 1 },
      })
    ).status(),
  ).toBe(204);
  const createHub = () =>
    new HubConnectionBuilder()
      .withUrl(new URL("/hubs/classroom", baseURL).href, {
        skipNegotiation: true,
        transport: HttpTransportType.WebSockets,
      })
      .configureLogging(LogLevel.None)
      .build();
  const student = createHub();
  const teacher = createHub();
  const keys = { student: crypto.randomUUID(), teacher: crypto.randomUUID() };
  const roleJoin = (hub: typeof student, role: keyof typeof keys) =>
    hub.invoke(
      "Join",
      new URL(links[`${role}Path`], baseURL).hash.slice(1),
      keys[role],
      null,
    );
  const readHint = () =>
    student.invoke("ReadStudyHint", links.workspaceId, "p002", "practice");
  let reserved: boolean | undefined;
  student.on(
    "RoomChanged",
    (state: { teacherReserved: boolean; teacherOnline: boolean }) => {
      if (!state.teacherOnline) reserved = state.teacherReserved;
    },
  );
  try {
    await Promise.all([student.start(), teacher.start()]);
    await roleJoin(student, "student");
    expect(await readHint()).toHaveProperty("vi");
    await roleJoin(teacher, "teacher");
    await expect(readHint()).rejects.toThrow(/teacher seat is active/);
    await teacher.stop();
    await expect.poll(() => reserved).toBe(true);
    await expect(readHint()).rejects.toThrow(/teacher seat is active/);
    await teacher.start();
    await roleJoin(teacher, "teacher");
    await teacher.invoke("Leave");
    await expect.poll(() => reserved).toBe(false);
    expect(await readHint()).toHaveProperty("vi");
  } finally {
    await Promise.all([student.stop(), teacher.stop()]);
  }
});

test("keeps Tutor answers tied to a saved solo check and carries progress to the teacher", async ({
  browser,
  baseURL,
  admin,
}) => {
  const links = await createRoom(admin);
  const settings = `/api/v1/workspaces/${links.workspaceId}/tutor`;
  const available = await admin.get(settings);
  expect(available.ok()).toBe(true);
  expect((await available.json()).mode).toBe("authored");
  expect(
    (await admin.put(settings, { data: { mode: "invalid" } })).status(),
  ).toBe(400);
  expect(
    (
      await admin.put(`/api/v1/workspaces/${links.workspaceId}/lesson`, {
        data: { lessonId: "lesson-surfaces", version: 1 },
      })
    ).status(),
  ).toBe(204);
  const contexts = await Promise.all([
    browser.newContext({ baseURL }),
    browser.newContext({ baseURL }),
  ]);
  try {
    const student = await contexts[0].newPage();
    const teacher = await contexts[1].newPage();
    await student.goto(links.studentPath);
    await join({ page: student, context: contexts[0] });
    await student
      .getByRole("combobox", { name: "Trang tài liệu" })
      .selectOption("1");
    const launcher = student.getByRole("button", {
      name: "Tutor",
      exact: true,
    });
    await launcher.click();
    const panel = student.getByRole("dialog", { name: "Tutor", exact: true });
    const scenario = panel.getByRole("combobox", { name: "Em muốn học gì?" });
    await scenario.selectOption("vocabulary");
    await panel.getByRole("button", { name: "corner", exact: true }).click();
    await expect(
      panel.getByText("The chair is in the corner of the room."),
    ).toBeVisible();
    await panel.getByRole("button", { name: "Lưu vào sổ ôn" }).click();
    await expect(panel.getByText("Đã lưu vào sổ ôn.")).toBeVisible();
    await scenario.selectOption("spaced");
    await expect(panel.getByText("Hôm nay chưa có thẻ đến hạn.")).toBeVisible();
    await scenario.selectOption("review");
    await expect(
      panel.getByRole("button", { name: "Xem đáp án" }),
    ).toBeDisabled();
    await expect(panel.getByText(/Hãy điền đủ ô/)).toBeVisible();
    await panel.getByRole("button", { name: "Đóng", exact: true }).click();

    const answer = student.locator("[data-field-id=raster-answer]");
    await answer.fill("I see a sign.");
    await answer.press("Tab");
    const check = student.getByRole("button", {
      name: "Kiểm tra · Picture practice",
    });
    await expect(check).toBeEnabled();
    await check.click();
    await expect(check).toContainText("GV");
    await check.click();
    await expect(check).toBeEnabled();
    await launcher.click();
    await scenario.selectOption("review");
    await panel.getByRole("button", { name: "Xem đáp án" }).click();
    await expect(panel.getByText("Describe one visible detail.")).toBeVisible();
    await panel
      .getByRole("button", { name: "The book is on the desk." })
      .click();
    await expect(panel.getByText(/Đúng.*on the desk/)).toBeVisible();

    await panel.getByRole("button", { name: "Đóng", exact: true }).click();
    await answer.fill("I see a sign above the door.");
    await answer.press("Tab");
    await expect(check).toBeEnabled();
    await launcher.click();
    await scenario.selectOption("review");
    await expect(
      panel.getByRole("button", { name: "Xem đáp án" }),
    ).toBeDisabled();
    await expect(panel.getByText(/Hãy điền đủ ô/)).toBeVisible();
    await expect(panel.getByText("Describe one visible detail.")).toHaveCount(
      0,
    );
    expect(
      (await admin.put(settings, { data: { mode: "off" } })).status(),
    ).toBe(204);
    await expect(panel).toBeHidden();
    await expect(launcher).toBeHidden();
    expect(
      (await admin.put(settings, { data: { mode: "authored" } })).status(),
    ).toBe(204);
    await launcher.click();
    await expect(panel).toBeVisible();

    await teacher.goto(links.teacherPath);
    await join({ page: teacher, context: contexts[1] });
    await expect(panel).toBeHidden();
    await teacher
      .getByRole("combobox", { name: "Trang tài liệu" })
      .selectOption("1");
    await teacher.getByRole("button", { name: "Tiến độ tự học" }).click();
    const handoff = teacher.getByRole("dialog", { name: "Tiến độ tự học" });
    await expect(handoff.getByText("p002 · practice · 1 lượt")).toBeVisible();
    await expect(handoff.getByText("1/1", { exact: true })).toBeVisible();
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("keeps a Tutor key on the device and falls back across synthetic Gemini responses", async ({
  browser,
  baseURL,
  admin,
}) => {
  const links = await createRoom(admin);
  const settings = `/api/v1/workspaces/${links.workspaceId}/tutor`;
  const availability = await (await admin.get(settings)).json();
  test.skip(
    !availability.options.includes("browser"),
    "Requires a synthetic deployment with browser Tutor enabled.",
  );
  expect(
    (await admin.put(settings, { data: { mode: "browser" } })).status(),
  ).toBe(204);
  expect(
    (
      await admin.put(`/api/v1/workspaces/${links.workspaceId}/lesson`, {
        data: { lessonId: "lesson-surfaces", version: 1 },
      })
    ).status(),
  ).toBe(204);
  const context = await browser.newContext({ baseURL });
  try {
    const page = await context.newPage();
    const key = "fixture-browser-tutor-key";
    const providerCalls: string[] = [];
    const signaling: string[] = [];
    page.on("websocket", (socket) =>
      socket.on("framesent", ({ payload }) => signaling.push(String(payload))),
    );
    await page.route(
      "https://generativelanguage.googleapis.com/**",
      async (route) => {
        const request = route.request();
        const headers = {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "content-type, x-goog-api-key",
        };
        if (request.method() === "OPTIONS") {
          await route.fulfill({ status: 204, headers });
          return;
        }
        expect(request.headers()["x-goog-api-key"]).toBe(key);
        expect(request.url()).not.toContain(key);
        expect(request.postData()).not.toContain(links.workspaceId);
        expect(request.postData()).not.toContain("student1");
        providerCalls.push(request.url());
        if (providerCalls.length % 2 === 1) {
          await route.fulfill({ status: 429, headers, json: {} });
          return;
        }
        await route.fulfill({
          headers,
          json: {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        replyVi: "Chỉ ra một chi tiết em thấy.",
                        exampleEn: "The bird is above the window.",
                        nextStepVi: "Thử một câu khác.",
                        takeaway: "",
                      }),
                    },
                  ],
                },
              },
            ],
          },
        });
      },
    );
    await page.goto(links.studentPath);
    await join({ page, context });
    await page
      .getByRole("combobox", { name: "Trang tài liệu" })
      .selectOption("1");
    await page.getByRole("button", { name: "Tutor", exact: true }).click();
    const panel = page.getByRole("dialog", { name: "Tutor", exact: true });
    await panel.getByRole("button", { name: "Thiết lập Tutor AI" }).click();
    const options = page.getByRole("dialog", { name: "Cài đặt lớp học" });
    const keyInput = options.getByLabel("Khóa API Gemini");
    await expect(keyInput).toHaveAttribute("type", "text");
    await keyInput.fill(key);
    await options.getByRole("button", { name: "Kiểm tra và lưu" }).click();
    await expect(
      options.getByText("Đã lưu khóa trên thiết bị này."),
    ).toBeVisible();
    await expect(keyInput).toHaveValue(key);
    expect(
      await page.evaluate(() => localStorage.getItem("ilw.tutor.gemini")),
    ).toBe(key);
    await page.keyboard.press("Escape");
    await expect(options).toHaveCount(0);
    await panel.getByRole("button", { name: "Hỏi Tutor AI" }).click();
    await expect(panel.getByText("Chỉ ra một chi tiết em thấy.")).toBeVisible();
    expect(providerCalls).toHaveLength(4);
    expect(providerCalls[0]).not.toBe(providerCalls[1]);
    expect(signaling.some((frame) => frame.includes("PrepareTutor"))).toBe(
      true,
    );
    expect(signaling.every((frame) => !frame.includes(key))).toBe(true);
    await page.getByRole("button", { name: "Cài đặt lớp học" }).click();
    await expect(keyInput).toHaveValue(key);
    await options
      .getByRole("button", { name: "Xóa khóa khỏi thiết bị" })
      .click();
    await expect(keyInput).toHaveValue("");
    expect(
      await page.evaluate(() => localStorage.getItem("ilw.tutor.gemini")),
    ).toBeNull();
    expect(
      (await admin.put(settings, { data: { mode: "authored" } })).status(),
    ).toBe(204);
    await expect(
      options.getByText("Lớp chưa bật kết nối Gemini."),
    ).toBeVisible();
    await keyInput.fill(key);
    await options.getByRole("button", { name: "Lưu trên thiết bị" }).click();
    await expect(
      options.getByText("Đã lưu khóa trên thiết bị này."),
    ).toBeVisible();
    await expect(keyInput).toHaveValue(key);
    expect(providerCalls).toHaveLength(4);
  } finally {
    await context.close();
  }
});

type RecordingFixture = Window & {
  recordingFile?: Blob;
  failRecordingWrite?: boolean;
  failRecordingOpen?: boolean;
  recordingChunks?: number;
  cancelRecordingScreen?: boolean;
  recordingFilePicks?: number;
  recordingScreenPicks?: number;
  recordingTimeslice?: number;
  recordingSurface?: "browser" | "monitor";
  includeSystemAudio?: boolean;
  capturedRecording?: MediaStream;
  mediaRecorder?: MediaRecorder;
  blockRecordingWrite?: boolean;
  unblockRecordingWrite?: () => void;
};

test("keeps recording notifications scoped to the seat that started them", async ({
  baseURL,
  admin,
}) => {
  const links = await createRoom(admin);
  const createHub = () =>
    new HubConnectionBuilder()
      .withUrl(new URL("/hubs/classroom", baseURL).href, {
        skipNegotiation: true,
        transport: HttpTransportType.WebSockets,
      })
      .configureLogging(LogLevel.None)
      .build();
  const teacher = createHub();
  const student = createHub();
  const first = crypto.randomUUID();
  const second = crypto.randomUUID();
  const joinSeat = (hub: typeof teacher, path: string) =>
    hub.invoke<{ state: { recordings: { id: string; role: string }[] } }>(
      "Join",
      new URL(path, baseURL).hash.slice(1),
      crypto.randomUUID(),
      null,
    );
  let active: string[] = [];
  teacher.on("RoomChanged", (state: { recordings: { id: string }[] }) => {
    active = state.recordings.map(({ id }) => id);
  });
  try {
    await Promise.all([teacher.start(), student.start()]);
    await expect(teacher.invoke("StartRecording", first)).rejects.toThrow(
      /Join a room first/,
    );
    await joinSeat(teacher, links.teacherPath);
    await teacher.invoke("StartRecording", first);
    const admission = await joinSeat(student, links.studentPath);
    expect(admission.state.recordings).toEqual([
      { id: first, role: "teacher" },
    ]);
    await student.invoke("StartRecording", second);
    await expect.poll(() => active).toEqual([first, second]);
    await student.invoke("EndRecording", first);
    await student.invoke("Leave");
    await expect.poll(() => active).toEqual([first]);
    await teacher.invoke("StartRecording", first);
    await teacher.invoke("EndRecording", first);
    await expect.poll(() => active).toEqual([]);
  } finally {
    await Promise.all([teacher.stop(), student.stop()]);
  }
});

test("keeps Record unavailable when the classroom server uses the old recording contract", async ({
  browser,
  baseURL,
  admin,
}) => {
  const links = await createRoom(admin);
  const context = await browser.newContext({ baseURL });
  try {
    await context.addInitScript(() => {
      const parse = JSON.parse;
      JSON.parse = (...args: Parameters<typeof parse>) => {
        const message = parse(...args);
        const state =
          message?.target === "RoomChanged"
            ? message.arguments?.[0]
            : message?.result?.state;
        if (state?.independentRecording === true)
          delete state.independentRecording;
        return message;
      };
    });
    const page = await context.newPage();
    await page.goto(links.teacherPath);
    await join({ context, page });
    const record = page.getByRole("button", {
      name: "Ghi hình",
      exact: true,
    });
    await expect(record).toBeDisabled();
    await expect(record).toHaveAttribute(
      "title",
      /Máy chủ lớp đang chạy bản cũ/,
    );
  } finally {
    await context.close();
  }
});

test("enables automatic recording for an open class without rejoining", async ({
  browser,
  baseURL,
  admin,
}) => {
  test.skip(
    !process.env.ILW_TEST_DRIVE_MOCK && process.env.ILW_TEST_LIVE_DRIVE !== "1",
    "Requires an isolated Drive test workspace.",
  );
  const label = `Enable recording during class ${crypto.randomUUID().slice(0, 8)}`;
  const links = await createRoom(admin, label);
  const settings = `/api/v1/recordings/admin/workspaces/${links.workspaceId}/settings`;
  const initial = await (await admin.get(settings)).json();
  expect(initial.enabled).toBe(
    process.env.ILW_TEST_NEW_WORKSPACE_RECORDING === "1",
  );
  await admin.post(settings, { data: { enabled: false } });
  const studentHub = new HubConnectionBuilder()
    .withUrl(new URL("/hubs/classroom", baseURL).href, {
      transport: HttpTransportType.WebSockets,
      skipNegotiation: true,
    })
    .build();
  await studentHub.start();
  try {
    await studentHub.invoke(
      "Join",
      links.studentPath.split("#")[1],
      crypto.randomUUID(),
      null,
    );
    await expect(studentHub.invoke("EnableTeacherRecording")).rejects.toThrow();
    await studentHub.invoke("Leave");
  } finally {
    await studentHub.stop();
  }
  const teacher = await seat(browser, baseURL!, links.teacherPath, "#ea3030");
  const student = await seat(browser, baseURL!, links.studentPath, "#34a853");
  const operator = await browser.newContext({
    baseURL,
    storageState: await admin.storageState(),
  });
  try {
    await teacher.page.evaluate(() => {
      navigator.mediaDevices.getDisplayMedia = async () => {
        throw new DOMException("Picker cancelled", "AbortError");
      };
    });
    await Promise.all([
      teacher.page
        .getByRole("button", { name: "Vào phòng và ghi buổi dạy" })
        .click(),
      join(student),
    ]);
    await connected(teacher, student);
    const activate = teacher.page.getByRole("button", {
      name: "Ghi hình",
      exact: true,
    });
    await expect(activate).toBeEnabled();
    expect((await (await admin.get(settings)).json()).enabled).toBe(false);
    const dashboard = await operator.newPage();
    await dashboard.goto("/admin");
    const row = dashboard.getByRole("listitem").filter({ hasText: label });
    await row.getByRole("button", { name: "Bật ghi tự động" }).click();
    await expect(row.getByText(/Chờ máy giáo viên bắt đầu ghi/)).toBeVisible();
    await expect(activate).toBeEnabled();
    await teacher.page.evaluate(() => {
      navigator.mediaDevices.getDisplayMedia = async () => {
        document.documentElement.dataset.fixturePickerOpened = "true";
        throw new DOMException("Picker cancelled", "AbortError");
      };
    });
    await activate.click();
    await expect(teacher.page.locator("html")).toHaveAttribute(
      "data-fixture-picker-opened",
      "true",
    );
    expect((await (await admin.get(settings)).json()).enabled).toBe(true);
    await admin.post(settings, { data: { enabled: false } });
    await expect(
      row.getByRole("button", { name: "Bật ghi tự động" }),
    ).toBeVisible({ timeout: 12_000 });
    await expect(activate).toBeEnabled();
    await connected(teacher, student);
  } finally {
    await Promise.all([
      teacher.context.close(),
      student.context.close(),
      operator.close(),
    ]);
  }
});

for (const exit of ["close-tab", "power-loss"] as const) {
  test(`recovers a continuous Drive recording after ${exit}`, async ({
    browser,
    baseURL,
    admin,
  }) => {
    test.skip(
      !process.env.ILW_TEST_DRIVE_MOCK &&
        process.env.ILW_TEST_LIVE_DRIVE !== "1",
      "Requires isolated Drive.",
    );
    test.setTimeout(145_000);
    const route = "/api/v1/recordings";
    const room = await createRoom(admin, "Continuous recording fixture");
    const teacher = await browser.newContext({ baseURL });
    const student = await browser.newContext({ baseURL });
    const from = await teacher.newPage();
    const to = await student.newPage();
    const headers = {
      Authorization: "Bearer " + room.studentPath.split("#")[1],
    };
    type Entry = {
      id: string;
      parts: { id: string; status: string; bytes: number }[];
    };
    const history = async () => {
      const response = await student.request.get(route + "/history", {
        headers,
      });
      expect(response.status()).toBe(200);
      return (await response.json()) as Entry[];
    };
    let recordedSession: string | undefined;
    try {
      const useSyntheticScreen = () => {
        navigator.mediaDevices.getDisplayMedia = async () => {
          if (!navigator.userActivation.isActive)
            throw new Error("Expected a teacher gesture.");
          const canvas = document.createElement("canvas");
          canvas.width = 480;
          canvas.height = 270;
          const context = canvas.getContext("2d")!;
          const stream = canvas.captureStream(10);
          const video = stream.getVideoTracks()[0];
          const settings = video.getSettings.bind(video);
          video.getSettings = () => ({
            ...settings(),
            displaySurface: "monitor",
          });
          const pixels = context.createImageData(canvas.width, canvas.height);
          const colors = new Uint32Array(pixels.data.buffer);
          const seed = new Uint32Array(4096);
          const draw = () => {
            crypto.getRandomValues(seed);
            for (let i = 0; i < colors.length; i++)
              colors[i] = seed[i % seed.length] | 0xff000000;
            context.putImageData(pixels, 0, 0);
          };
          draw();
          const timer = window.setInterval(() => {
            if (video.readyState === "ended") window.clearInterval(timer);
            else draw();
          }, 100);
          return stream;
        };
      };
      await from.addInitScript(useSyntheticScreen);
      await Promise.all([
        from.goto(room.teacherPath),
        to.goto(room.studentPath),
      ]);
      await from
        .getByRole("button", { name: "Vào phòng và ghi buổi dạy" })
        .click();
      const record = from.getByRole("button", {
        name: "Ghi hình",
        exact: true,
      });
      await expect(record).toBeDisabled();
      await to.getByRole("button", { name: "Vào phòng", exact: true }).click();
      await expect(from.getByText(/Đang ghi buổi dạy/)).toBeVisible();
      const driveProgress = from.getByText(/Drive đã nhận/);
      await expect(driveProgress).toBeVisible({ timeout: 42_000 });
      const first = (await history())[0];
      recordedSession = first.id;
      expect(first.parts).toHaveLength(1);
      expect(first.parts[0].status).toBe("uploading");
      expect(
        (
          await student.request.post(
            `${route}/segments/${first.parts[0].id}/close`,
            {
              headers,
              data: { bytes: 0, seconds: 0 },
            },
          )
        ).status(),
      ).toBe(403);
      if (exit === "close-tab") {
        // A second local checkpoint must not reserve another file, even if
        // connection adaptation temporarily delays the next Drive upload.
        const localProgress = from.getByText(/Đang ghi buổi dạy · Máy /);
        const localBytes = async () =>
          (await localProgress.innerText()).split(" · ")[1];
        const initialBytes = await localBytes();
        await expect
          .poll(localBytes, { timeout: 35_000 })
          .not.toBe(initialBytes);
        expect((await history())[0].parts).toHaveLength(1);
      }
      await expect(record).toBeDisabled();
      if (exit === "power-loss") {
        await teacher.setOffline(true);
        await teacher.close();
      } else {
        await from.close({ runBeforeUnload: true });
        // Browser tools can detach from a closing tab before reporting its
        // beacon. Observe the state change committed by the server.
        await expect
          .poll(async () => (await history())[0].parts[0]?.status, {
            timeout: 9_000,
          })
          .toBe("closing");
      }
      await expect
        .poll(async () => (await history())[0].parts[0]?.status, {
          timeout: exit === "close-tab" ? 30_000 : 105_000,
        })
        .toBe("ready");
      const ready = (await history())[0].parts;
      expect(ready).toHaveLength(1);
      expect(ready[0].bytes).toBeGreaterThan(0);
      await to.getByRole("button", { name: "Cài đặt lớp học" }).click();
      await to.getByText("Các buổi học gần đây (30 ngày)").click();
      await to.getByRole("button", { name: "Xem lại buổi học" }).click();
      const player = to.locator("video[src*='/stream']:visible");
      await player.evaluate(async (video: HTMLVideoElement) => {
        video.muted = true;
        await video.play();
      });
      await expect
        .poll(() =>
          player.evaluate((video: HTMLVideoElement) => video.currentTime),
        )
        .toBeGreaterThan(0);
      await expect
        .poll(() =>
          player.evaluate((video: HTMLVideoElement) => video.videoWidth),
        )
        .toBe(480);
      if (exit === "power-loss") {
        const nextTeacher = await browser.newContext({ baseURL });
        try {
          const next = await nextTeacher.newPage();
          await next.addInitScript(useSyntheticScreen);
          await next.goto(room.teacherPath);
          await next
            .getByRole("button", { name: "Vào phòng và ghi buổi dạy" })
            .click();
          await expect(next.getByText(/Đang ghi buổi dạy/)).toBeVisible();
          await expect
            .poll(async () => (await history())[0].parts.length)
            .toBe(2);
          // Leave before the next periodic flush so the browser sends the tail.
          await next.getByRole("button", { name: "Rời phòng" }).click();
          await expect(next.getByText("Đã lưu bản ghi lên Drive.")).toBeVisible(
            {
              timeout: 25_000,
            },
          );
          const entries = await history();
          expect(entries).toHaveLength(1);
          expect(entries[0].id).toBe(recordedSession);
          expect(entries[0].parts.map((part) => part.status)).toEqual([
            "ready",
            "ready",
          ]);
        } finally {
          await nextTeacher.close();
        }
      }
    } finally {
      recordedSession ??= (await history().catch(() => []))[0]?.id;
      await Promise.all([teacher.close(), student.close()]);
      if (recordedSession)
        await admin.delete(
          `${route}/admin/workspaces/${room.workspaceId}/history/${recordedSession}`,
        );
    }
  });
}

test("uploads a teacher recording directly and recovers its Drive checkpoint after reload", async ({
  browser,
  baseURL,
  admin,
}) => {
  const liveDrive = process.env.ILW_TEST_LIVE_DRIVE === "1";
  test.skip(
    !process.env.ILW_TEST_DRIVE_MOCK && !liveDrive,
    "Use the loopback fixture or a dedicated live Drive test workspace.",
  );
  test.setTimeout(liveDrive ? 145_000 : 65_000);
  const index = "/api/v1/recordings";
  const room = await createRoom(admin, "Drive fixture");
  const other = await createRoom(admin, "Other Drive fixture");
  const settings = await admin.post(
    `${index}/admin/workspaces/${room.workspaceId}/settings`,
    { data: { enabled: false } },
  );
  expect(settings.status()).toBe(204);
  const teacher = await browser.newContext({ baseURL });
  const student = await browser.newContext({ baseURL });
  const operator = await browser.newContext({
    baseURL,
    storageState: await admin.storageState(),
  });
  try {
    const token = (link: string) => ({
      Authorization: "Bearer " + link.split("#")[1],
    });
    const start = (headers: Record<string, string>) =>
      admin.post(index + "/segments/start", {
        headers,
        data: { segment: crypto.randomUUID(), seat: crypto.randomUUID() },
      });
    expect((await start(token(room.studentPath))).status()).toBe(403);
    expect((await start(token(room.teacherPath))).status()).toBe(403);
    await teacher.addInitScript(() => {
      const NativeRecorder = window.MediaRecorder;
      window.MediaRecorder = class extends NativeRecorder {
        start() {
          super.start(350);
          Object.assign(window, {
            fixturePadRecording: () =>
              this.dispatchEvent(
                new BlobEvent("dataavailable", {
                  data: new Blob([new Uint8Array(256 * 1024 + 1024)]),
                }),
              ),
          });
        }
      };
      navigator.mediaDevices.getDisplayMedia = async () => {
        if (!navigator.userActivation.isActive)
          throw new Error("Missing teacher gesture");
        const canvas = document.createElement("canvas");
        canvas.width = 320;
        canvas.height = 180;
        const context = canvas.getContext("2d")!;
        context.fillStyle = "#126c56";
        context.fillRect(0, 0, 320, 180);
        const stream = canvas.captureStream(10);
        const track = stream.getVideoTracks()[0];
        const settings = track.getSettings.bind(track);
        track.getSettings = () => ({
          ...settings(),
          displaySurface: "monitor",
        });
        let ticks = 0;
        const paint = window.setInterval(() => {
          if (track.readyState === "ended") {
            clearInterval(paint);
            return;
          }
          context.fillRect((ticks++ % 50) + 2, 10, 5, 50);
        }, 100);
        return stream;
      };
    });
    const from = await teacher.newPage();
    const to = await student.newPage();
    from.setDefaultTimeout(8000);
    to.setDefaultTimeout(8000);
    let downloads = 0;
    from.on("download", () => downloads++);
    await Promise.all([from.goto(room.teacherPath), to.goto(room.studentPath)]);
    await from
      .getByRole("button", { name: "Vào phòng và ghi buổi dạy" })
      .click();
    await expect(
      from.getByText("Đã chọn màn hình. Ghi tự động khi học sinh vào lớp."),
    ).toBeVisible();
    expect(
      (
        await (
          await admin.get(
            `${index}/admin/workspaces/${room.workspaceId}/settings`,
          )
        ).json()
      ).enabled,
    ).toBe(true);
    await expect(from.getByText(/Đang ghi buổi dạy/)).toHaveCount(0);
    await to.getByRole("button", { name: "Vào phòng", exact: true }).click();
    await expect(
      to.getByRole("button", { name: "Ghi hình", exact: true }),
    ).toHaveCount(0);
    await expect(from.getByText(/Đang ghi buổi dạy/)).toBeVisible();
    await expect
      .poll(async () => {
        const response = await admin.get(index + "/admin/live");
        const live = await response.json();
        return live.classes.some(
          (entry: {
            workspaceId: string;
            teacherOnline: boolean;
            studentOnline: boolean;
          }) =>
            entry.workspaceId === room.workspaceId &&
            entry.teacherOnline &&
            entry.studentOnline,
        );
      })
      .toBe(true);
    const dashboardPage = await operator.newPage();
    await dashboardPage.goto("/admin");
    const savedRow = dashboardPage.getByRole("row").filter({
      has: dashboardPage.getByText("Drive fixture", { exact: true }),
    });
    await expect(savedRow.getByText("Đang học", { exact: true })).toBeVisible();
    const overview = dashboardPage.getByRole("region", {
      name: "Lớp đang học ngay lúc này",
    });
    await expect(
      overview.getByText("Drive fixture", { exact: true }),
    ).toBeVisible();
    await expect(
      overview.getByText(
        liveDrive ? /Kho Drive đã dùng/ : /5120 MiB.*10240 MiB/,
      ),
    ).toBeVisible();
    const folderResponse = dashboardPage.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === index + "/admin/folder",
    );
    await overview
      .getByRole("button", { name: "Kiểm tra thư mục ghi" })
      .click();
    const folderProbe = await folderResponse;
    expect(folderProbe.status()).toBe(200);
    expect((await folderProbe.json()).writable).toBe(true);
    await expect(overview.getByText(/ · Có quyền ghi$/)).toBeVisible();
    const destination = overview.getByRole("link", { name: "Mở thư mục gốc" });
    if (process.env.ILW_EXPECT_DRIVE_ROOT) {
      await expect(destination).toHaveAttribute(
        "href",
        "https://drive.google.com/drive/folders/" +
          process.env.ILW_EXPECT_DRIVE_ROOT,
      );
    }
    const liveRow = overview.getByRole("listitem").filter({
      has: dashboardPage.getByText("Drive fixture", { exact: true }),
    });
    const earlierClock = await liveRow.innerText();
    await expect.poll(() => liveRow.innerText()).not.toBe(earlierClock);
    await to.getByRole("button", { name: "Rời phòng" }).click();
    await expect(
      from.getByText("Đã tạm dừng ghi. Ghi tiếp khi cả hai kết nối lại."),
    ).toBeVisible();
    await to.getByRole("button", { name: "Vào phòng", exact: true }).click();
    await expect(from.getByText(/Đang ghi buổi dạy/)).toBeVisible();
    const checkpointedChunk = from.waitForResponse(
      (response) =>
        response.url().includes("upload_id=") &&
        response.request().method() === "PUT" &&
        response.status() === (liveDrive ? 308 : 503),
      { timeout: liveDrive ? 40_000 : 15_000 },
    );
    await from.evaluate(() =>
      (
        window as Window & { fixturePadRecording?: () => void }
      ).fixturePadRecording?.(),
    );
    await checkpointedChunk;
    await expect(
      from.getByRole("button", { name: "Ghi hình", exact: true }),
    ).toBeDisabled();
    await expect(
      from.getByRole("button", { name: "Lưu tạm", exact: true }),
    ).toHaveCount(0);
    await expect(from.getByText(/Đang ghi buổi dạy/)).toBeVisible();
    from.once("dialog", (dialog) => void dialog.accept());
    await from.reload();
    await expect(from.getByText("Đã lưu bản ghi lên Drive.")).toBeVisible({
      timeout: liveDrive ? 40_000 : 20_000,
    });
    await admin.post(`${index}/admin/workspaces/${room.workspaceId}/settings`, {
      data: { enabled: false },
    });
    const recordAgain = from.getByRole("button", {
      name: "Ghi hình",
      exact: true,
    });
    await expect(recordAgain).toHaveAttribute(
      "title",
      "Bật ghi cho lớp và chọn Toàn màn hình",
    );
    await recordAgain.click();
    await expect(from.getByText(/Đang ghi buổi dạy/)).toBeVisible();
    expect(
      (
        await (
          await admin.get(
            `${index}/admin/workspaces/${room.workspaceId}/settings`,
          )
        ).json()
      ).enabled,
    ).toBe(true);
    const seat = await from.evaluate(() =>
      sessionStorage.getItem(
        "ilw.seat." + sessionStorage.getItem("ilw.invite"),
      ),
    );
    const extraSegment = crypto.randomUUID();
    const teacherAccess = token(room.teacherPath);
    const mock = process.env.ILW_TEST_DRIVE_ENDPOINT ?? "http://127.0.0.1:5156";
    let initialDeletes = 0;
    if (!liveDrive) {
      const issued = await from.request.post(index + "/segments/start", {
        headers: teacherAccess,
        data: { segment: extraSegment, seat },
      });
      expect(issued.status()).toBe(200);
      const ticket = await issued.json();
      expect(Object.keys(ticket).sort()).toEqual([
        "maxBytes",
        "ready",
        "segmentId",
        "sessionId",
        "uploadUri",
      ]);
      initialDeletes = (await (await admin.get(mock + "/stats")).json())
        .deletes;
      expect(
        (
          await admin.post(mock + "/fixture-size", {
            data: {
              ticket: new URL(ticket.uploadUri).searchParams.get("upload_id"),
              bytes: 601 * 1024 * 1024,
            },
          })
        ).status(),
      ).toBe(204);
      expect(
        (
          await from.request.post(
            `${index}/segments/${extraSegment}/complete`,
            {
              headers: teacherAccess,
              data: { bytes: 601 * 1024 * 1024, seconds: 1 },
            },
          )
        ).status(),
      ).toBe(409);
      expect((await (await admin.get(mock + "/stats")).json()).deletes).toBe(
        initialDeletes + 1,
      );
    }
    await from.waitForTimeout(1400);
    await from.getByRole("button", { name: "Rời phòng" }).click();
    await expect(from.getByText("Đã lưu bản ghi lên Drive.")).toBeVisible({
      timeout: liveDrive ? 40_000 : 15_000,
    });
    console.log("Both recording parts were uploaded");
    expect(downloads).toBe(0);
    const history = await admin.get(index + "/history", {
      headers: token(room.studentPath),
    });
    expect(history.status()).toBe(200);
    const sessions = await history.json();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].parts.length).toBeGreaterThanOrEqual(2);
    expect(sessions[0].parts[0].bytes).toBeGreaterThan(256 * 1024);
    expect(
      sessions[0].parts.every(
        (part: { status: string }) => part.status === "ready",
      ),
    ).toBe(true);
    const resource = `${index}/segments/${sessions[0].parts[1].id}`;
    const outsider = await admin.post(resource + "/play", {
      headers: token(other.studentPath),
      data: {},
    });
    // Use the student browser for the cross-workspace check, without an administrator cookie.
    expect(
      (
        await student.request.post(resource + "/play", {
          headers: token(other.studentPath),
          data: {},
        })
      ).status(),
    ).toBe(404);
    expect(outsider.status()).toBe(204);
    const play = await student.request.post(resource + "/play", {
      headers: token(room.studentPath),
      data: {},
    });
    expect(play.status()).toBe(204);
    const bytes = await student.request.get(resource + "/stream", {
      headers: { Range: "bytes=0-15" },
      timeout: liveDrive ? 20_000 : 8_000,
    });
    expect(bytes.status()).toBe(206);
    expect((await bytes.body()).subarray(0, 4)).toEqual(
      Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
    );
    console.log("Private playback range verified");
    await to.getByRole("button", { name: "Cài đặt lớp học" }).click();
    await to.getByText("Các buổi học gần đây (30 ngày)").click();
    await to.getByRole("button", { name: "Xem lại buổi học" }).click();
    await to.getByRole("combobox", { name: "Phần bản ghi" }).selectOption("1");
    await expect
      .poll(() =>
        to
          .locator("video[src*='/stream']:visible")
          .evaluate((video: HTMLVideoElement) => video.videoWidth),
      )
      .toBe(320);
    expect(
      (
        await admin.delete(
          `${index}/admin/workspaces/${room.workspaceId}/history/${sessions[0].id}`,
        )
      ).status(),
    ).toBe(204);
    expect((await student.request.get(resource + "/stream")).status()).toBe(
      404,
    );
    await to.getByRole("button", { name: "Đóng bản ghi" }).click();
    await to
      .getByRole("dialog", { name: "Cài đặt lớp học" })
      .getByRole("button", { name: "Đóng", exact: true })
      .click();
    await to.getByRole("button", { name: "Rời phòng" }).click();
    await expect
      .poll(async () => {
        const dashboard = await (await admin.get(index + "/admin/live")).json();
        return dashboard.classes.some(
          (entry: { workspaceId: string }) =>
            entry.workspaceId === room.workspaceId,
        );
      })
      .toBe(false);
    await expect(savedRow.getByText("Đã dừng", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await from.evaluate(() => {
      navigator.mediaDevices.getDisplayMedia = async () => {
        throw new DOMException("Picker cancelled", "AbortError");
      };
    });
    await from
      .getByRole("button", { name: "Vào phòng và ghi buổi dạy" })
      .click();
    await expect(
      from.getByText("Chọn Toàn màn hình trên Chrome để ghi tự động."),
    ).toBeVisible();
    await expect(
      from.getByRole("button", { name: "Ghi hình", exact: true }),
    ).toBeEnabled();
    if (!liveDrive) {
      const fullSessionParts = [crypto.randomUUID(), crypto.randomUUID()];
      const syntheticSize = 401 * 1024 * 1024;
      const reserved = await Promise.all(
        fullSessionParts.map(async (segment) => {
          const response = await from.request.post(index + "/segments/start", {
            headers: teacherAccess,
            data: { segment, seat },
          });
          expect(response.status()).toBe(200);
          const part = await response.json();
          expect(
            (
              await admin.post(mock + "/fixture-size", {
                data: {
                  ticket: new URL(part.uploadUri).searchParams.get("upload_id"),
                  bytes: syntheticSize,
                },
              })
            ).status(),
          ).toBe(204);
          return part.sessionId as string;
        }),
      );
      expect(reserved[0]).toBe(reserved[1]);
      const completions = await Promise.all(
        fullSessionParts.map((segment) =>
          from.request.post(`${index}/segments/${segment}/complete`, {
            headers: teacherAccess,
            data: { bytes: syntheticSize, seconds: 3600 },
          }),
        ),
      );
      expect(completions.map((response) => response.status()).sort()).toEqual([
        204, 409,
      ]);
      expect(
        (await (await admin.get(mock + "/stats")).json()).deletes,
      ).toBeGreaterThan(initialDeletes + 1);
    }
    await from.getByRole("button", { name: "Rời phòng" }).click();
  } finally {
    await teacher.close();
    await student.close();
    await operator.close();
  }
});

test("records a playable screen with microphone, system audio or classroom audio", async ({
  browser,
  baseURL,
  admin: request,
}) => {
  const longSample = process.env.ILW_RECORDING_SAMPLE === "1";
  test.setTimeout(longSample ? 165_000 : 90_000);
  const links = await createRoom(request);
  expect(
    (
      await request.put(`/api/v1/workspaces/${links.workspaceId}/lesson`, {
        data: { lessonId: "lesson-001", version: 1 },
      })
    ).status(),
  ).toBe(204);
  const teacher = await browser.newContext({ baseURL });
  const student = await browser.newContext({ baseURL });
  try {
    const sampleCount = 48_000;
    const lessonWav = Buffer.alloc(44 + sampleCount * 2);
    lessonWav.write("RIFF", 0);
    lessonWav.writeUInt32LE(lessonWav.length - 8, 4);
    lessonWav.write("WAVEfmt ", 8);
    lessonWav.writeUInt32LE(16, 16);
    lessonWav.writeUInt16LE(1, 20);
    lessonWav.writeUInt16LE(1, 22);
    lessonWav.writeUInt32LE(48_000, 24);
    lessonWav.writeUInt32LE(96_000, 28);
    lessonWav.writeUInt16LE(2, 32);
    lessonWav.writeUInt16LE(16, 34);
    lessonWav.write("data", 36);
    lessonWav.writeUInt32LE(sampleCount * 2, 40);
    for (let i = 0; i < sampleCount; i++)
      lessonWav.writeInt16LE(
        Math.round(Math.sin((2 * Math.PI * 970 * i) / 48_000) * 4500),
        44 + i * 2,
      );
    await teacher.route(
      "**/lessons/lesson-001/v1/manifest.json",
      async (route) => {
        const response = await route.fetch();
        const manifest = await response.json();
        delete manifest.pages[0].pdf;
        manifest.pages[0].image = "recording-page.svg";
        manifest.pages[0].audio = [
          {
            id: "recording-tone",
            label: "Synthetic lesson audio",
            file: "recording-tone.mp3",
          },
        ];
        await route.fulfill({ response, json: manifest });
      },
    );
    await teacher.route(
      "**/lessons/lesson-001/v1/recording-page.svg",
      (route) =>
        route.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"/>',
        }),
    );
    await teacher.route(
      "**/lessons/lesson-001/v1/recording-tone.mp3",
      (route) => route.fulfill({ contentType: "audio/wav", body: lessonWav }),
    );
    for (const [context, frequency] of [
      [teacher, 370],
      [student, 690],
    ] as const) {
      await context.addInitScript(
        ({ frequency, systemFrequency, longSample }) => {
          const fixture = window as RecordingFixture;
          const NativeRecorder = window.MediaRecorder;
          window.MediaRecorder = class extends NativeRecorder {
            constructor(stream: MediaStream, options?: MediaRecorderOptions) {
              super(stream, options);
              fixture.mediaRecorder = this;
            }
            start(timeslice?: number) {
              const longCheckpoint =
                longSample &&
                frequency === 370 &&
                fixture.recordingTimeslice === undefined;
              fixture.recordingTimeslice = timeslice;
              super.start(longCheckpoint ? timeslice : 350);
            }
          };
          type DraftMessage = { id: number; action: { kind: string } };
          const NativeWorker = window.Worker;
          window.Worker = class extends NativeWorker {
            private readonly appends = new Set<number>();
            constructor(url: string | URL, options?: WorkerOptions) {
              super(url, options);
              this.addEventListener("message", ({ data }) => {
                if (this.appends.delete(data.id) && !data.failed)
                  fixture.recordingChunks = (fixture.recordingChunks ?? 0) + 1;
              });
            }
            postMessage(message: DraftMessage) {
              const { id, action } = message;
              if (action.kind === "open") fixture.recordingChunks = 0;
              if (
                (action.kind === "open" && fixture.failRecordingOpen) ||
                (action.kind === "append" && fixture.failRecordingWrite)
              ) {
                queueMicrotask(() =>
                  this.dispatchEvent(
                    new MessageEvent("message", { data: { id, failed: true } }),
                  ),
                );
                return;
              }
              if (action.kind === "append") {
                this.appends.add(id);
                if (fixture.blockRecordingWrite) {
                  fixture.unblockRecordingWrite = () =>
                    super.postMessage(message);
                  return;
                }
              }
              super.postMessage(message);
            }
          };
          const query = navigator.permissions.query.bind(navigator.permissions);
          navigator.permissions.query = async (descriptor) =>
            ["microphone", "camera"].includes(descriptor.name)
              ? (Object.assign(new EventTarget(), {
                  state: "prompt",
                  name: descriptor.name,
                  onchange: null,
                }) as PermissionStatus)
              : query(descriptor);
          const media = navigator.mediaDevices;
          const capture = media.getUserMedia.bind(media);
          media.getUserMedia = async (constraints) => {
            if (!constraints?.audio) return capture(constraints);
            const audio = new AudioContext();
            const oscillator = audio.createOscillator();
            const volume = audio.createGain();
            const destination = audio.createMediaStreamDestination();
            oscillator.frequency.value = frequency;
            volume.gain.value = 0.12;
            oscillator.connect(volume).connect(destination);
            oscillator.start();
            await audio.resume();
            return destination.stream;
          };
          function syntheticScreen(recording: boolean) {
            const canvas = document.createElement("canvas");
            canvas.width = 320;
            canvas.height = 180;
            const ctx = canvas.getContext("2d")!;
            const stream = canvas.captureStream(12);
            const [track] = stream.getVideoTracks();
            const displaySurface = recording
              ? (fixture.recordingSurface ?? "monitor")
              : "monitor";
            Object.assign(track, { getSettings: () => ({ displaySurface }) });
            const timer = window.setInterval(() => {
              if (track.readyState === "ended") {
                window.clearInterval(timer);
                return;
              }
              ctx.fillStyle = recording ? "#253961" : "#ef1020";
              ctx.fillRect(0, 0, canvas.width, canvas.height);
            }, 50);
            return stream;
          }
          media.getDisplayMedia = async (options) => {
            if (
              typeof options?.video !== "object" ||
              options.video.displaySurface !== "monitor"
            )
              throw new Error("Expected a monitor capture request");
            if (options.audio !== true) return syntheticScreen(false);
            if (
              !("systemAudio" in options) ||
              options.systemAudio !== "include"
            )
              throw new Error("Expected an option to include system audio");
            fixture.recordingScreenPicks =
              (fixture.recordingScreenPicks ?? 0) + 1;
            if (fixture.cancelRecordingScreen)
              throw new DOMException("Picker cancelled", "AbortError");
            const screen = syntheticScreen(true);
            fixture.capturedRecording = screen;
            if (fixture.includeSystemAudio) {
              const audio = new AudioContext();
              const oscillator = audio.createOscillator();
              const volume = audio.createGain();
              const destination = audio.createMediaStreamDestination();
              oscillator.frequency.value = systemFrequency;
              volume.gain.value = 0.12;
              oscillator.connect(volume).connect(destination);
              oscillator.start();
              await audio.resume();
              screen.addTrack(destination.stream.getAudioTracks()[0]);
            }
            return screen;
          };
          Object.assign(window, {
            showSaveFilePicker: () => {
              fixture.recordingFilePicks =
                (fixture.recordingFilePicks ?? 0) + 1;
              throw new Error("Recording must open the screen picker directly");
            },
          });
        },
        { frequency, systemFrequency: 1170, longSample },
      );
    }
    const from = await teacher.newPage();
    const to = await student.newPage();
    let interruptSignal: (() => Promise<void>) | undefined;
    let restoreSignal: (() => void) | undefined;
    let pausedSignal = false;
    await from.routeWebSocket("**/hubs/classroom", async (route) => {
      if (pausedSignal)
        await new Promise<void>((resolve) => {
          restoreSignal = resolve;
        });
      route.connectToServer();
      interruptSignal = () => route.close({ code: 1012 });
    });
    await Promise.all([
      from.goto(links.teacherPath),
      to.goto(links.studentPath),
    ]);
    const seats = [
      { context: teacher, page: from },
      { context: student, page: to },
    ];
    await Promise.all(seats.map(join));
    await connected(...seats);
    await Promise.all(
      [from, to].map((page) =>
        expect(
          page.getByRole("button", { name: "Tắt mic", exact: true }),
        ).toBeEnabled(),
      ),
    );
    const record = from.getByRole("button", { name: "Ghi hình", exact: true });
    const stop = from.getByRole("button", {
      name: "Dừng ghi hình",
      exact: true,
    });
    const peerIcon = to.getByRole("img", { name: "teacher1 đang ghi hình" });
    const lessonAudio = from.getByRole("button", {
      name: "Phát Synthetic lesson audio",
      exact: true,
    });
    await lessonAudio.click({ timeout: 8000 });
    await from
      .locator("audio[data-lesson-audio]")
      .evaluate(async (player: HTMLAudioElement) => {
        player.loop = true;
        await player.play();
      });
    await from.evaluate(() => {
      (window as RecordingFixture).cancelRecordingScreen = true;
    });
    await record.click();
    await expect(record).toBeEnabled();
    expect(
      await from.evaluate(() => {
        const fixture = window as RecordingFixture;
        return [fixture.recordingFilePicks ?? 0, fixture.recordingScreenPicks];
      }),
    ).toEqual([0, 1]);
    await expect(peerIcon).toHaveCount(0);
    await from.evaluate(() => {
      (window as RecordingFixture).cancelRecordingScreen = false;
      (window as RecordingFixture).recordingSurface = "browser";
    });
    await record.click();
    await expect(
      from.getByText(/Hãy chọn một màn hình trong mục Toàn màn hình/),
    ).toBeVisible();
    await expect(peerIcon).toHaveCount(0);
    expect(
      await from.evaluate(() => {
        const fixture = window as RecordingFixture;
        fixture.recordingSurface = "monitor";
        return fixture.capturedRecording?.active;
      }),
    ).toBe(false);

    async function startRecording() {
      await from.bringToFront();
      await record.click();
      await expect(stop).toHaveAttribute("data-recording", "true");
      await expect(peerIcon).toHaveAttribute("title", "teacher1 đang ghi hình");
    }

    await startRecording();
    expect(
      await from.evaluate(() => {
        const fixture = window as RecordingFixture;
        return [
          fixture.recordingFilePicks ?? 0,
          fixture.recordingScreenPicks,
          fixture.recordingTimeslice,
        ];
      }),
    ).toEqual([0, 3, 15_000]);
    await expect(
      to.getByRole("button", { name: "Đồng ý ghi hình" }),
    ).toHaveCount(0);
    const sampleStarted = Date.now();
    await from.waitForFunction(
      () => ((window as RecordingFixture).recordingChunks ?? 0) >= 2,
    );
    expect(
      await from.evaluate(() => (window as RecordingFixture).recordingFile),
    ).toBeUndefined();
    await expect(stop).toBeEnabled();
    if (longSample) {
      await from.waitForFunction(
        (started) => Date.now() - started >= 90_000,
        sampleStarted,
        { timeout: 110_000 },
      );
    }
    const downloadText =
      "Đã yêu cầu tải bản ghi. Kiểm tra mục Tải xuống của Chrome.";
    async function loadDownload(download: Download, page = from) {
      const clip = await readFile(await download.path());
      const encoded = clip.toString("base64");
      await page.evaluate((value) => {
        (window as RecordingFixture).recordingFile = new Blob(
          [Uint8Array.from(atob(value), (char) => char.charCodeAt(0))],
          { type: "video/webm" },
        );
      }, encoded);
    }
    const firstDownload = from.waitForEvent("download");
    await stop.click();
    await loadDownload(await firstDownload);
    await expect(peerIcon).toHaveCount(0);
    await expect(from.getByText(downloadText)).toBeVisible();
    const inspectRecording = (
      wanted: number[],
      unwanted: number[] = [],
      page = from,
    ) =>
      page.evaluate(
        async ({ wanted, unwanted }) => {
          const clip = (window as RecordingFixture).recordingFile!;
          if (!clip.size) return null;
          const player = document.createElement("video");
          player.src = URL.createObjectURL(clip);
          document.body.append(player);
          const audio = new AudioContext();
          const analyser = audio.createAnalyser();
          const inaudible = audio.createGain();
          inaudible.gain.value = 0;
          audio
            .createMediaElementSource(player)
            .connect(analyser)
            .connect(inaudible)
            .connect(audio.destination);
          await audio.resume();
          await player.play();
          const frame = document.createElement("canvas");
          frame.width = frame.height = 1;
          const pixels = frame.getContext("2d")!;
          const data = new Float32Array(analyser.frequencyBinCount);
          const tone = (frequency: number) => {
            const index = Math.round(
              (frequency / audio.sampleRate) * analyser.fftSize,
            );
            return (
              Math.max(data[index - 1], data[index], data[index + 1]) > -50
            );
          };
          let result = null;
          for (let attempt = 0; attempt < 25; attempt++) {
            await new Promise((resolve) => setTimeout(resolve, 32));
            analyser.getFloatFrequencyData(data);
            if (
              player.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
              wanted.every(tone) &&
              !unwanted.some(tone)
            ) {
              pixels.drawImage(player, 0, 0, 1, 1);
              const [red, green, blue] = pixels.getImageData(0, 0, 1, 1).data;
              if (blue <= red + 25 || green <= red + 8) continue;
              result = {
                bytes: clip.size,
                width: player.videoWidth,
                height: player.videoHeight,
              };
              break;
            }
          }
          await audio.close();
          player.pause();
          URL.revokeObjectURL(player.src);
          player.remove();
          return result;
        },
        { wanted, unwanted },
      );
    const sample = await inspectRecording([370, 690, 970]);
    expect(sample).toMatchObject({ width: 320, height: 180 });
    if (longSample)
      console.log(
        JSON.stringify({
          ...sample,
          activeSeconds: (Date.now() - sampleStarted) / 1000,
        }),
      );

    await from.evaluate(() => {
      (window as RecordingFixture).includeSystemAudio = true;
    });
    await startRecording();
    await from.waitForFunction(
      () => ((window as RecordingFixture).recordingChunks ?? 0) > 0,
    );
    const endedDownload = from.waitForEvent("download");
    await from.evaluate(() => {
      const fixture = window as RecordingFixture;
      fixture.includeSystemAudio = false;
      const [video] = fixture.capturedRecording!.getVideoTracks();
      video.stop();
      video.dispatchEvent(new Event("ended"));
    });
    await loadDownload(await endedDownload);
    await expect(from.getByText(downloadText)).toBeVisible();
    await expect(peerIcon).toHaveCount(0);
    expect(await inspectRecording([370, 1170], [690, 970])).toMatchObject({
      width: 320,
      height: 180,
    });
    expect(
      await from.evaluate(
        () => (window as RecordingFixture).capturedRecording?.active,
      ),
    ).toBe(false);
    await from
      .getByRole("button", {
        name: "Tạm dừng Synthetic lesson audio",
        exact: true,
      })
      .click();

    const share = from.getByRole("button", {
      name: "Chia sẻ màn hình",
      exact: true,
    });
    const stopShare = from.getByRole("button", {
      name: "Dừng chia sẻ",
      exact: true,
    });
    await share.click();
    await expect(
      to.getByRole("button", { name: "Về sách", exact: true }),
    ).toBeVisible();
    await seesColor(to, "red");
    const origins = await Promise.all(
      [from, to].map((page) => page.evaluate(() => performance.timeOrigin)),
    );
    const studentRecord = to.getByRole("button", {
      name: "Ghi hình",
      exact: true,
    });
    const studentStop = to.getByRole("button", {
      name: "Dừng ghi hình",
      exact: true,
    });
    const otherIcon = from.getByRole("img", { name: "student1 đang ghi hình" });
    await Promise.all([from.bringToFront(), to.bringToFront()]);
    await Promise.all([record.click(), studentRecord.click()]);
    await expect(stop).toBeEnabled();
    await expect(studentStop).toBeEnabled();
    await expect(peerIcon).toBeVisible();
    await expect(otherIcon).toBeVisible();
    const prefix =
      "Lớp " +
      links.workspaceId.slice(0, 8).toUpperCase() +
      " - teacher1 - student1 - ";
    await Promise.all(
      [from, to].map((page) =>
        page.waitForFunction(
          () => ((window as RecordingFixture).recordingChunks ?? 0) > 0,
        ),
      ),
    );
    const teacherDownload = from.waitForEvent("download");
    await stop.click();
    const teacherFile = await teacherDownload;
    expect(teacherFile.suggestedFilename()).toMatch(
      new RegExp("^" + prefix + ".* - Bản giáo viên\\.webm$"),
    );
    expect(await teacherFile.failure()).toBeNull();
    await expect(from.getByText(downloadText)).toBeVisible();
    await expect(peerIcon).toHaveCount(0);
    await expect(studentStop).toBeEnabled();
    const studentChunks = () =>
      to.evaluate(() => (window as RecordingFixture).recordingChunks!);
    const nextChunk = await studentChunks();
    await expect.poll(studentChunks).toBeGreaterThan(nextChunk);
    await seesColor(to, "red");
    const studentDownload = to.waitForEvent("download");
    await studentStop.click();
    const studentFile = await studentDownload;
    expect(studentFile.suggestedFilename()).toMatch(
      new RegExp("^" + prefix + ".* - Bản học sinh\\.webm$"),
    );
    expect(await studentFile.failure()).toBeNull();
    await expect(to.getByText(downloadText)).toBeVisible();
    await expect(otherIcon).toHaveCount(0);
    expect(
      await Promise.all(
        [from, to].map((page) => page.evaluate(() => performance.timeOrigin)),
      ),
    ).toEqual(origins);
    await stopShare.click();

    await from.evaluate(() => {
      (window as RecordingFixture).failRecordingWrite = true;
    });
    await startRecording();
    await expect(from.getByText(/Không thể ghi tiếp/)).toBeVisible({
      timeout: 8000,
    });
    await expect(from.getByText(downloadText)).toHaveCount(0);
    await expect(peerIcon).toHaveCount(0);
    await connected(...seats);
    for (const { blobBytes, waiting } of [
      { blobBytes: 8 * 1024 * 1024, waiting: 1 },
      { blobBytes: 1, waiting: 8 },
    ]) {
      await from.evaluate(() => {
        const fixture = window as RecordingFixture;
        fixture.failRecordingWrite = false;
        fixture.blockRecordingWrite = true;
      });
      await startRecording();
      await from.waitForFunction(
        () => !!(window as RecordingFixture).unblockRecordingWrite,
      );
      await from.evaluate(
        ({ addBytes, addWaiting }) => {
          const fixture = window as RecordingFixture;
          const recorder = fixture.mediaRecorder!;
          const data = new Blob([new Uint8Array(addBytes)]);
          for (let i = 0; i < addWaiting; i++)
            recorder.dispatchEvent(new BlobEvent("dataavailable", { data }));
          if (recorder.state !== "recording")
            throw new Error("Recording stopped before the backlog limit");
          recorder.dispatchEvent(new BlobEvent("dataavailable", { data }));
        },
        { addBytes: blobBytes, addWaiting: waiting },
      );
      await expect(stop).toHaveCount(0);
      await expect(peerIcon).toHaveCount(0);
      expect(
        await from.evaluate(() => {
          const fixture = window as RecordingFixture;
          fixture.blockRecordingWrite = false;
          fixture.unblockRecordingWrite!();
          fixture.unblockRecordingWrite = undefined;
          return fixture.capturedRecording?.active;
        }),
      ).toBe(false);
      await expect(from.getByText(/Không thể ghi tiếp/)).toBeVisible();
      await expect(record).toBeEnabled();
      expect(
        await from.evaluate(() => (window as RecordingFixture).recordingChunks),
      ).toBe(1);
    }
    if (!longSample) {
      await startRecording();
      await from.waitForFunction(
        () => ((window as RecordingFixture).recordingChunks ?? 0) > 0,
      );
      await from.evaluate(() => {
        (window as RecordingFixture).blockRecordingWrite = true;
      });
      await from.waitForFunction(
        () => !!(window as RecordingFixture).unblockRecordingWrite,
      );
      await stop.click();
      await expect(peerIcon).toHaveCount(0);
      await expect(from.getByText(/Không thể ghi tiếp/)).toBeVisible({
        timeout: 25_000,
      });
      await expect(
        from.getByRole("link", { name: "Tải từ bản tạm" }),
      ).toBeVisible();
      await expect(record).toBeEnabled();
      await from.evaluate(() => {
        const fixture = window as RecordingFixture;
        fixture.blockRecordingWrite = false;
        fixture.unblockRecordingWrite = undefined;
      });
    }
    await startRecording();
    await from.waitForFunction(
      () => ((window as RecordingFixture).recordingChunks ?? 0) > 0,
    );
    const chunksBeforeNetworkLoss = await from.evaluate(
      () => (window as RecordingFixture).recordingChunks!,
    );
    pausedSignal = true;
    await interruptSignal!();
    try {
      await expect(peerIcon).toHaveCount(0);
      await expect(stop).toBeEnabled();
      await expect
        .poll(() =>
          from.evaluate(() => (window as RecordingFixture).recordingChunks!),
        )
        .toBeGreaterThan(chunksBeforeNetworkLoss);
      await expect.poll(() => !!restoreSignal).toBe(true);
    } finally {
      pausedSignal = false;
      restoreSignal?.();
    }
    await connected(...seats);
    await expect(peerIcon).toBeVisible();
    await to.getByRole("button", { name: "Rời phòng", exact: true }).click();
    await expect(
      to.getByRole("button", { name: "Vào phòng", exact: true }),
    ).toBeVisible();
    await expect(stop).toBeEnabled();
    const before = await from.evaluate(
      () => (window as RecordingFixture).recordingChunks!,
    );
    await expect
      .poll(() =>
        from.evaluate(() => (window as RecordingFixture).recordingChunks!),
      )
      .toBeGreaterThan(before);
    await join(seats[1]);
    await expect(peerIcon).toBeVisible();
    const leaveDownload = from.waitForEvent("download");
    await from.getByRole("button", { name: "Rời phòng", exact: true }).click();
    expect(await (await leaveDownload).failure()).toBeNull();
    await expect(peerIcon).toHaveCount(0);
    await expect(from.getByText(downloadText)).toBeVisible();
    await from.reload();
    await join(seats[0]);
    await from.evaluate(() => {
      (window as RecordingFixture).failRecordingOpen = true;
    });
    await record.click();
    await expect(from.getByText(/Không thể ghi tiếp/)).toBeVisible();
    await expect(peerIcon).toHaveCount(0);
    await from.evaluate(() => {
      (window as RecordingFixture).failRecordingOpen = false;
    });
    await startRecording();
    await from.waitForFunction(
      () => ((window as RecordingFixture).recordingChunks ?? 0) >= 3,
    );
    const sessionEntries = await from.evaluate(() =>
      Object.entries(sessionStorage).filter(
        ([key]) => !key.startsWith("ilw.room-tab."),
      ),
    );
    const cdp = await teacher.newCDPSession(from);
    const crash = from.waitForEvent("crash");
    void cdp.send("Page.crash").catch(() => undefined);
    await crash;
    const reopened = await teacher.newPage();
    await reopened.addInitScript((entries) => {
      for (const [key, value] of entries) sessionStorage.setItem(key, value);
    }, sessionEntries);
    await reopened.goto(links.teacherPath);
    const recoveredDownload = reopened.waitForEvent("download");
    await join({ context: teacher, page: reopened });
    const recovered = await recoveredDownload;
    expect(recovered.suggestedFilename()).toMatch(/ - Bản tự lưu\.webm$/);
    await loadDownload(recovered, reopened);
    expect(await inspectRecording([370], [], reopened)).toMatchObject({
      width: 320,
      height: 180,
    });
    const backup = reopened.getByRole("link", { name: "Tải từ bản tạm" });
    const retry = reopened.waitForEvent("download", { timeout: 8000 });
    await backup.click();
    expect(await (await retry).failure()).toBeNull();
    await reopened
      .getByRole("button", { name: "Rời phòng", exact: true })
      .click();
    const duplicate = reopened
      .waitForEvent("download", { timeout: 900 })
      .catch(() => null);
    await join({ context: teacher, page: reopened });
    expect((await duplicate)?.suggestedFilename()).not.toBe(
      recovered.suggestedFilename(),
    );
    await expect(backup).toBeVisible();
  } finally {
    await Promise.all([teacher.close(), student.close()]);
  }
});

test("rejects a native Chrome tab selection before sharing", async ({
  baseURL,
  admin: request,
}) => {
  test.skip(
    process.env.ILW_NATIVE_CAPTURE !== "1",
    "Run with desktop Chrome installed and ILW_NATIVE_CAPTURE=1.",
  );
  const links = await createRoom(request);
  const native = await chromium.launch({
    channel: "chrome",
    args: ["--auto-select-tab-capture-source-by-title=ILW Synthetic Share"],
  });
  try {
    const teacher = await native.newContext({ baseURL });
    const student = await native.newContext({ baseURL });
    await teacher.route("**/synthetic-capture", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: '<title>ILW Synthetic Share</title><body style="background:#ef1020"><h1>ILW sample tab</h1></body>',
      }),
    );
    const source = await teacher.newPage();
    await source.goto("/synthetic-capture");
    const from = await teacher.newPage();
    const to = await student.newPage();
    await Promise.all([
      from.goto(links.teacherPath),
      to.goto(links.studentPath),
    ]);
    const seats = [
      { context: teacher, page: from },
      { context: student, page: to },
    ];
    await Promise.all(seats.map(join));
    await connected(...seats);
    await from.bringToFront();
    await from.getByRole("button", { name: "Chia sẻ màn hình" }).click();
    await expect(
      from.getByText(/Hãy chọn một màn hình trong mục Toàn màn hình/),
    ).toBeVisible();
    await expect(to.getByText("teacher1 đang chia sẻ")).toHaveCount(0);
    await expect(
      to.getByRole("button", { name: "Chia sẻ màn hình" }),
    ).toBeEnabled();
  } finally {
    await native.close();
  }
});
