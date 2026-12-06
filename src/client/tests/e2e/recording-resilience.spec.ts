import { readFile } from "node:fs/promises";
import { expect, type Download } from "@playwright/test";
import {
  HubConnectionBuilder,
  HttpTransportType,
  LogLevel,
} from "@microsoft/signalr";
import {
  connected,
  createRoom,
  join,
  seesColor,
  test,
} from "./classroomFixtures";
import { RecordingUploadPacer } from "../../src/features/recording/RecordingUploadPacer";
import type { RecordingNetworkSample } from "../../src/features/media/Peer";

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
  recordingNetwork?: { rtt: number; loss: number };
  recordingStarts?: number;
  fixtureBlockedRecordingAudio?: boolean;
};

test("paces single Drive PUTs with fresh media stats and releases the limit after class", () => {
  let now = 0;
  let inCall = true;
  let sample: RecordingNetworkSample | undefined;
  const pacer = new RecordingUploadPacer(
    () => ({ inCall, protectedMedia: false, sample }),
    () => now,
  );
  const measure = (rttMs: number, loss: number, relay = false) => {
    sample = {
      time: now,
      pairId: "selected",
      relay,
      rttMs,
      loss,
      sharingScreen: false,
    };
  };
  measure(380, 0.05);
  expect(pacer.begin()).toBe(false);
  for (now = 2_000; now < 12_000; now += 2_000) {
    measure(60, 0);
    expect(pacer.begin()).toBe(false);
  }
  measure(60, 0);
  expect(pacer.begin()).toBe(true);
  expect(pacer.begin()).toBe(false);
  pacer.end();
  now += 399;
  expect(pacer.begin()).toBe(false);
  now++;
  expect(pacer.begin()).toBe(true);
  pacer.end();
  now += 5_001;
  expect(pacer.begin()).toBe(true);
  pacer.end();
  expect(pacer.begin()).toBe(false);
  inCall = false;
  expect(pacer.begin()).toBe(true);
  pacer.end();
  inCall = true;
  for (let index = 0; index < 9; index++) {
    now += 2_000;
    measure(380, 0, true);
    expect(pacer.begin()).toBe(index === 7);
    if (index === 7) pacer.end();
  }
});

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
  const openSeat = async (path: string) => {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    await page.goto(path);
    return { context, page };
  };
  const teacher = await openSeat(links.teacherPath);
  const student = await openSeat(links.studentPath);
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

for (const exit of [
  "close-tab",
  "power-loss",
  "admin-salvage",
  "drive-offline",
  "media-priority",
  "capture-guard",
  "storage-recovery",
  "storage-reload",
  "opaque-checkpoint",
] as const) {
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
    const injectQuotaFailure =
      exit === "storage-recovery" || exit === "storage-reload";
    test.skip(
      (injectQuotaFailure || exit === "opaque-checkpoint") &&
        !process.env.ILW_TEST_DRIVE_MOCK,
      "Inject the ticket or checkpoint fault only on the isolated Drive double.",
    );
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
    const transferLog: string[] = [];
    from.on("response", (response) => {
      const url = new URL(response.url());
      if (url.searchParams.has("upload_id"))
        transferLog.push(
          `${response.status()} ${response.request().headers()["content-range"] ?? ""}`,
        );
      if (url.pathname.startsWith(route + "/segments/"))
        transferLog.push(
          `${response.status()} ${url.pathname.split("/").at(-1)}`,
        );
    });
    try {
      let blockTicket = injectQuotaFailure;
      if (blockTicket)
        await teacher.route(
          "**/api/v1/recordings/segments/start",
          async (request) => {
            if (blockTicket)
              await request.fulfill({
                status: 507,
                json: { status: "quota_exceeded" },
              });
            else await request.continue();
          },
        );
      const useSyntheticScreen = (testCaptureGuard: boolean) => {
        const fixture = window as RecordingFixture;
        if (testCaptureGuard) {
          fixture.recordingSurface = "browser";
          fixture.fixtureBlockedRecordingAudio = true;
          const connect = AudioNode.prototype.connect;
          AudioNode.prototype.connect = function (
            this: AudioNode,
            target: AudioNode | AudioParam,
            ...ports: number[]
          ) {
            if (
              fixture.fixtureBlockedRecordingAudio &&
              this instanceof DynamicsCompressorNode &&
              target instanceof AnalyserNode
            ) {
              const silence = this.context.createGain();
              silence.gain.value = 0;
              Reflect.apply(connect, this, [silence, ...ports]);
              Reflect.apply(connect, silence, [target]);
              return target;
            }
            return Reflect.apply(connect, this, [target, ...ports]);
          } as typeof AudioNode.prototype.connect;
        }
        const nativeStats = RTCPeerConnection.prototype.getStats;
        RTCPeerConnection.prototype.getStats = async function (selector) {
          const real = await nativeStats.call(this, selector);
          const fixture = (window as RecordingFixture).recordingNetwork;
          if (!fixture) return real;
          const stats = new Map(real.entries());
          const reports = [...stats.values()];
          for (const item of reports) {
            if (item.type === "candidate-pair" && item.state === "succeeded")
              stats.set(item.id, {
                ...item,
                currentRoundTripTime: fixture.rtt / 1000,
              });
          }
          const audio = reports.find(
            (item) => item.type === "outbound-rtp" && item.kind === "audio",
          );
          if (audio)
            stats.set("fixture-remote-audio", {
              id: "fixture-remote-audio",
              type: "remote-inbound-rtp",
              kind: "audio",
              localId: audio.id,
              roundTripTimeMeasurements: Math.floor(performance.now() / 1_000),
              fractionLost: fixture.loss,
            });
          return stats as unknown as RTCStatsReport;
        };
        const NativeRecorder = window.MediaRecorder;
        window.MediaRecorder = class extends NativeRecorder {
          constructor(stream: MediaStream, options?: MediaRecorderOptions) {
            super(stream, options);
            if (testCaptureGuard && !fixture.recordingStarts)
              this.addEventListener("dataavailable", (event) =>
                event.stopImmediatePropagation(),
              );
          }
          start(timeslice?: number) {
            fixture.recordingTimeslice = timeslice;
            fixture.recordingStarts = (fixture.recordingStarts ?? 0) + 1;
            super.start(timeslice);
          }
        };
        navigator.mediaDevices.getDisplayMedia = async () => {
          if (!navigator.userActivation.isActive)
            throw new Error("Expected a teacher gesture.");
          const canvas = document.createElement("canvas");
          canvas.width = 480;
          canvas.height = 270;
          const context = canvas.getContext("2d")!;
          const stream = canvas.captureStream(10);
          const video = stream.getVideoTracks()[0];
          let audio: AudioContext | undefined;
          if (testCaptureGuard && fixture.recordingSurface === "monitor") {
            audio = new AudioContext();
            await audio.resume();
            const destination = audio.createMediaStreamDestination();
            const tone = audio.createOscillator();
            tone.connect(destination);
            tone.start();
            stream.addTrack(destination.stream.getAudioTracks()[0]);
          }
          const settings = video.getSettings.bind(video);
          video.getSettings = () => ({
            ...settings(),
            displaySurface: fixture.recordingSurface ?? "monitor",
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
            if (video.readyState === "ended") {
              window.clearInterval(timer);
              void audio?.close();
            } else draw();
          }, 100);
          return stream;
        };
      };
      await from.addInitScript(useSyntheticScreen, exit === "capture-guard");
      if (exit === "opaque-checkpoint") {
        await from.addInitScript(() => {
          (window as RecordingFixture).recordingNetwork = { rtt: 60, loss: 0 };
        });
      }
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
      if (exit === "capture-guard") {
        await expect(
          from.getByText(/Hãy chọn một màn hình trong mục Toàn màn hình/),
        ).toBeVisible();
        expect(await history()).toHaveLength(0);
        await from.evaluate(() => {
          (window as RecordingFixture).recordingSurface = "monitor";
        });
        await record.click();
      }
      await expect(record).toBeDisabled();
      let blockDrive = false;
      const ranges: string[] = [];
      let liveRangeCount: number | undefined;
      await teacher.route(
        (url) => url.searchParams.has("upload_id"),
        async (request) => {
          const headers = request.request().headers();
          if (headers["content-range"]) ranges.push(headers["content-range"]);
          if (blockDrive) await request.abort("internetdisconnected");
          else await request.continue();
        },
      );
      const reservation = from.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === route + "/segments/start" &&
          response.ok(),
      );
      await to.getByRole("button", { name: "Vào phòng", exact: true }).click();
      if (injectQuotaFailure) {
        await expect(from.getByText(/Kho Drive đã đầy/)).toBeVisible();
        await expect(from.getByText(/Đang ghi buổi dạy · Máy /)).toBeVisible();
        expect(await history()).toHaveLength(0);
        await expect
          .poll(async () => {
            const response = await admin.get(route + "/admin/live");
            const live = await response.json();
            return live.classes.find(
              (entry: { workspaceId: string }) =>
                entry.workspaceId === room.workspaceId,
            )?.recordingStorageIssue;
          })
          .toBe("quota_exceeded");
        await expect(to.getByText("Đã kết nối", { exact: true })).toBeVisible();
        blockTicket = false;
        if (exit === "storage-reload") {
          await from.reload();
          await expect(from.getByText("Đã lưu bản ghi lên Drive.")).toBeVisible(
            {
              timeout: 35_000,
            },
          );
          const sessions = await history();
          expect(sessions).toHaveLength(1);
          recordedSession = sessions[0].id;
          expect(sessions[0].parts).toHaveLength(1);
          expect(sessions[0].parts[0]).toMatchObject({ status: "ready" });
          expect(sessions[0].parts[0].bytes).toBeGreaterThan(0);
          return;
        }
      }
      expect(Object.keys(await (await reservation).json()).sort()).toEqual([
        "maxBytes",
        "ready",
        "segmentId",
        "sessionId",
        "uploadUri",
      ]);
      await expect(from.getByText(/Đang ghi buổi dạy/)).toBeVisible();
      if (exit === "capture-guard") {
        const warning = from
          .getByRole("alert")
          .filter({ hasText: /Bản ghi chưa nhận được tiếng/ });
        await expect(warning).toBeVisible({ timeout: 12_000 });
        await from.evaluate(() => {
          (window as RecordingFixture).fixtureBlockedRecordingAudio = false;
        });
        await warning
          .getByRole("button", { name: "Kết nối lại tiếng bản ghi" })
          .click();
        await expect(warning).toHaveCount(0);
      }
      expect(
        await from.evaluate(
          () => (window as RecordingFixture).recordingTimeslice,
        ),
      ).toBe(2_000);
      await expect(from.getByText(/Đang ghi buổi dạy · Máy /)).toBeVisible({
        timeout: exit === "capture-guard" ? 16_000 : 10_000,
      });
      const driveProgress = from.getByText(/Drive đã nhận/);
      await expect(driveProgress).toBeVisible({ timeout: 42_000 });
      if (exit === "opaque-checkpoint") {
        // The provider commits the first PUT before returning 503. Chrome can
        // surface each later 308 as status 0. Neither should stall the next PUTs.
        await expect
          .poll(() => ranges.length, { timeout: 16_000 })
          .toBeGreaterThanOrEqual(5);
        await expect(from.getByText(/Chưa tải được lên Drive/)).toHaveCount(0);
      }
      if (exit === "storage-recovery")
        await expect(from.getByText(/Kho Drive đã đầy/)).toHaveCount(0);
      if (exit === "capture-guard")
        expect(
          await from.evaluate(
            () => (window as RecordingFixture).recordingStarts,
          ),
        ).toBe(2);
      const first = (await history())[0];
      recordedSession = first.id;
      expect(first.parts).toHaveLength(1);
      expect(first.parts[0].status).toBe("uploading");
      expect(
        (
          await admin.post(
            `${route}/admin/workspaces/${room.workspaceId}/segments/${first.parts[0].id}/salvage`,
          )
        ).status(),
      ).toBe(409);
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
      if (
        exit === "drive-offline" ||
        exit === "media-priority" ||
        exit === "opaque-checkpoint"
      ) {
        const localProgress = from.getByText(/Đang ghi buổi dạy · Máy /);
        const localBytes = async () =>
          (await localProgress.innerText()).split(" · ")[1];
        let previous = await localBytes();
        if (exit === "drive-offline") blockDrive = true;
        else if (exit === "media-priority") {
          await from.evaluate(() => {
            (window as RecordingFixture).recordingNetwork = {
              rtt: 380,
              loss: 0.05,
            };
          });
          await expect(
            from.getByText(/Đang hoãn tải lên để ưu tiên âm thanh/),
          ).toBeVisible();
        }
        const countBefore = ranges.length;
        for (let checkpoint = 0; checkpoint < 3; checkpoint++) {
          await expect.poll(localBytes, { timeout: 26_000 }).not.toBe(previous);
          previous = await localBytes();
        }
        if (exit === "drive-offline")
          await expect(from.getByText(/Chưa tải được lên Drive/)).toBeVisible({
            timeout: 35_000,
          });
        else if (exit === "media-priority") {
          expect(ranges).toHaveLength(countBefore);
          await from.evaluate(() => {
            (window as RecordingFixture).recordingNetwork = {
              rtt: 60,
              loss: 0,
            };
          });
          await expect
            .poll(() => ranges.length, { timeout: 24_000 })
            .toBeGreaterThan(countBefore);
          const endBefore = Number(
            /^bytes \d+-(\d+)\//.exec(ranges[countBefore - 1])?.[1],
          );
          expect(ranges[countBefore]).toMatch(
            new RegExp(`^bytes ${endBefore + 1}-`),
          );
        }
        await expect(from.getByText(/Đang ghi buổi dạy/)).toBeVisible();
        blockDrive = false;
        liveRangeCount = ranges.length;
        await from.getByRole("button", { name: "Rời phòng" }).click();
        await expect(from.getByText("Đã lưu bản ghi lên Drive.")).toBeVisible({
          timeout: 25_000,
        });
        expect(
          ranges.filter((range) => /^bytes \d+-\d+\/\d+$/.test(range)),
        ).toHaveLength(1);
      } else if (exit === "power-loss" || exit === "admin-salvage") {
        await teacher.setOffline(true);
        await teacher.close();
        if (exit === "admin-salvage")
          await expect
            .poll(
              async () =>
                (
                  await admin.post(
                    `${route}/admin/workspaces/${room.workspaceId}/segments/${first.parts[0].id}/salvage`,
                  )
                ).status(),
              { timeout: 27_000 },
            )
            .toBe(202);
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
      if (
        exit === "drive-offline" ||
        exit === "media-priority" ||
        exit === "opaque-checkpoint"
      )
        expect(ready[0].bytes).toBe(
          Number(
            ranges
              .findLast((range) => /^bytes \d+-\d+\/\d+$/.test(range))
              ?.split("/")[1],
          ),
        );
      const intermediate = ranges.slice(0, liveRangeCount).flatMap((range) => {
        const match = /^bytes (\d+)-(\d+)\/\*$/.exec(range);
        return match ? [Number(match[2]) - Number(match[1]) + 1] : [];
      });
      expect(intermediate.length).toBeGreaterThan(0);
      expect(
        intermediate.every((bytes) => bytes === 262_144 || bytes === 524_288),
      ).toBe(true);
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
      await expect(
        to.getByRole("link", { name: "Tải bản ghi về máy" }),
      ).toHaveAttribute("download", /\.webm$/);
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
      await test.info().attach("recording-transfer", {
        body: transferLog.join("\n"),
        contentType: "text/plain",
      });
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
    const firstUpload = await checkpointedChunk;
    expect(firstUpload.request().headers()["content-range"]).toBe(
      "bytes 0-262143/*",
    );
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
      from.getByText(
        /Bạn đã đóng hộp chọn màn hình hoặc Chrome chưa được cấp quyền/,
      ),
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
