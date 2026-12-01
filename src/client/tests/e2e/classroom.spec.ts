import {
  chromium,
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

type Seat = { context: BrowserContext; page: Page };
type FixtureWindow = Window & {
  testPicker?: (mode: "hold" | "reject" | "normal") => void;
  testChoose?: () => void;
  testCloseSocket?: () => void;
  testEndShare?: () => void;
  testAudioPackets?: () => Promise<number>;
  testConnectedPeers?: () => number;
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

async function createRoom(request: APIRequestContext) {
  const login = await request.post("/api/v1/login", {
    data: adminCredentials(),
  });
  expect(login.status()).toBe(200);
  const participants = await request.get("/api/v1/accounts");
  expect(participants.status()).toBe(200);
  const accounts = (await participants.json()) as {
    id: string;
    username: string;
  }[];
  const response = await request.post("/api/v1/workspaces", {
    data: {
      teacherId: accounts.find((account) => account.username === "teacher1")
        ?.id,
      studentId: accounts.find((account) => account.username === "student1")
        ?.id,
    },
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as {
    teacherPath: string;
    studentPath: string;
  };
}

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
    page.getByRole("heading", { name: "Quản trị lớp học" }),
  ).toBeVisible();
  await expect(page.getByLabel("Mật khẩu")).toHaveCount(0);
  await expect(
    page.getByRole("option", { name: "teacher2", exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("option", { name: "student2", exact: true }),
  ).toHaveCount(1);

  const suffix = Date.now().toString(36);
  const teacher = "teacher-" + suffix;
  const student = "student-" + suffix;
  const add = async (role: "teacher" | "student", username: string) => {
    await page.getByLabel("Vai trò").selectOption(role);
    await page.getByLabel("Mã hồ sơ").fill(username);
    await page.getByLabel("Tên hiển thị").fill(username);
    await page.getByRole("button", { name: "Thêm hồ sơ" }).click();
    await expect(
      page.getByRole("option", { name: username, exact: true }),
    ).toHaveCount(1);
  };
  await add("teacher", teacher);
  await add("student", student);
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
  expect((await teacherLink.inputValue()) === paths[0]).toBe(true);
  expect((await studentLink.inputValue()) === paths[1]).toBe(true);
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(
    page.getByRole("heading", { name: "Đăng nhập quản trị" }),
  ).toBeVisible();
  expect((await page.request.get("/api/v1/workspaces")).status()).toBe(401);
});

async function seat(
  browser: Browser,
  baseURL: string,
  path: string,
  color: string,
): Promise<Seat> {
  const context = await browser.newContext({ baseURL });
  await context.addInitScript(
    ({ color }) => {
      const fixture = window as FixtureWindow;
      const sockets = new Set<WebSocket>();
      const peers = new Set<RTCPeerConnection>();
      const NativeSocket = window.WebSocket;
      const NativePeer = window.RTCPeerConnection;
      window.WebSocket = class extends NativeSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          sockets.add(this);
        }
      };
      window.RTCPeerConnection = class extends NativePeer {
        constructor(configuration?: RTCConfiguration) {
          super(configuration);
          peers.add(this);
        }
      };
      fixture.testCloseSocket = () =>
        sockets.forEach((socket) => {
          if (socket.readyState === NativeSocket.OPEN) socket.close();
        });
      fixture.testConnectedPeers = () => peers.size;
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
      let mode: "hold" | "reject" | "normal" = "normal";
      fixture.testPicker = (value) => {
        mode = value;
      };
      navigator.mediaDevices.getDisplayMedia = async () => {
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
    { color },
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

test("both roles transmit real WebRTC video in turn while audio keeps flowing", async ({
  browser,
  baseURL,
  request,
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
    await teacher.page.getByRole("button", { name: "Bật mic" }).click();
    await student.page.getByRole("button", { name: "Bật mic" }).click();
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

test("rejects a duplicate seat and arbitrates simultaneous share requests", async ({
  browser,
  baseURL,
  request,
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
      duplicate.page.getByText(/Vị trí này đang có người sử dụng/),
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
  } finally {
    await Promise.all([
      teacher.context.close(),
      student.context.close(),
      duplicate.context.close(),
    ]);
  }
});

test("cancel and reconnect return the screen slot to both roles", async ({
  browser,
  baseURL,
  request,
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
      (window as FixtureWindow).testPicker!("normal"),
    );
    await share.click();
    await seesColor(student.page, "red");
    await teacher.page.getByRole("button", { name: "Bật mic" }).click();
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

test("Chrome captures a real tab and delivers it to the other seat", async ({
  baseURL,
  request,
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
    await seesColor(to, "red");
    await from.getByRole("button", { name: "Dừng chia sẻ" }).click();
    await expect(
      to.getByRole("button", { name: "Chia sẻ màn hình" }),
    ).toBeEnabled();
  } finally {
    await native.close();
  }
});
