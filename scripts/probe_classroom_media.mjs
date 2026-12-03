import { createRequire } from "node:module";
import { parseArgs } from "node:util";
import { setTimeout as delay } from "node:timers/promises";

const { values } = parseArgs({
  options: {
    role: { type: "string" },
    mode: { type: "string", default: "normal" },
    seconds: { type: "string", default: "120" },
    synthetic: { type: "boolean", default: false },
  },
});
const { role, mode, synthetic } = values;
const seconds = Number(values.seconds);
let room;
try {
  room = new URL(process.env.ILW_TEST_ROOM_URL ?? "");
} catch {
  console.error(
    "Set ILW_TEST_ROOM_URL to the disposable classroom's seat link.",
  );
  process.exit(2);
}
const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(room.hostname);
if (
  room.username ||
  room.password ||
  !(room.protocol === "https:" || (room.protocol === "http:" && loopback)) ||
  !["teacher", "student"].includes(role) ||
  !["normal", "relay"].includes(mode) ||
  !Number.isInteger(seconds) ||
  seconds < 4
) {
  console.error(
    "Expected a secure seat link, a valid role and mode, and at least four seconds.",
  );
  process.exit(2);
}

const require = createRequire(
  new URL("../src/client/package.json", import.meta.url),
);
const { chromium } = require("@playwright/test");
const browser = await chromium.launch({
  channel: "chrome",
  headless: synthetic,
  args: synthetic
    ? ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]
    : [],
});
function emit(event, fields) {
  console.log(JSON.stringify({ event, role, mode, synthetic, ...fields }));
}

try {
  const page = await browser.newPage();
  await page.addInitScript((forceRelay) => {
    const NativePeer = window.RTCPeerConnection;
    const connections = [];
    window.RTCPeerConnection = class extends NativePeer {
      constructor(configuration) {
        super(
          forceRelay
            ? { ...configuration, iceTransportPolicy: "relay" }
            : configuration,
        );
        connections.push(this);
      }
    };
    window.readTestMedia = async () => {
      const peer = connections.findLast(
        ({ connectionState }) => connectionState === "connected",
      );
      if (!peer) return { connected: false };
      const reports = await peer.getStats();
      const list = [...reports.values()];
      const transport = list.find(
        (item) => item.type === "transport" && item.selectedCandidatePairId,
      );
      const pair = reports.get(transport?.selectedCandidatePairId);
      const audio = list.find(
        ({ type, kind }) => type === "inbound-rtp" && kind === "audio",
      );
      const video = list.find(
        ({ type, kind }) => type === "inbound-rtp" && kind === "video",
      );
      const track = peer
        .getSenders()
        .find(({ track }) => track?.kind === "video")?.track;
      return {
        connected: true,
        local: reports.get(pair?.localCandidateId)?.candidateType ?? null,
        remote: reports.get(pair?.remoteCandidateId)?.candidateType ?? null,
        rttMs:
          pair?.currentRoundTripTime == null
            ? null
            : Math.round(pair.currentRoundTripTime * 1000),
        audioPackets: audio?.packetsReceived ?? 0,
        audioLoss: audio?.packetsLost ?? null,
        jitterMs:
          audio?.jitter == null ? null : Math.round(audio.jitter * 1000),
        receivedBytes: transport?.bytesReceived ?? 0,
        sentBytes: transport?.bytesSent ?? 0,
        videoSize: video?.frameWidth
          ? [video.frameWidth, video.frameHeight]
          : null,
        videoFps: video?.framesPerSecond ?? null,
        outgoingSurface: track?.getSettings().displaySurface ?? null,
      };
    };
  }, mode === "relay");
  emit("opening", { os: process.platform, chrome: browser.version() });
  await page.goto(room.href);
  await page
    .getByRole("button", {
      name: /^(Vào phòng|Join classroom|Join room|Join)$/,
    })
    .click();
  await page.waitForFunction(
    async () => (await window.readTestMedia()).local,
    undefined,
    {
      timeout: 120_000,
    },
  );
  const started = Date.now();
  let previous;
  let audioAdvanced = false;
  for (;;) {
    const sample = await page.evaluate(() => window.readTestMedia());
    const elapsedSeconds = Math.floor((Date.now() - started) / 1000);
    emit("sample", { elapsedSeconds, ...sample });
    if (
      sample.local &&
      sample.remote &&
      mode === "relay" &&
      (sample.local !== "relay" || sample.remote !== "relay")
    )
      throw new Error("Forced mode selected an unexpected candidate pair.");
    if (sample.audioPackets > (previous?.audioPackets ?? Infinity))
      audioAdvanced = true;
    previous = sample;
    if (elapsedSeconds >= seconds) break;
    await delay(2_000);
  }
  if (!audioAdvanced) throw new Error("No increase in received audio packets.");
  emit("finished", { audioAdvanced });
} catch (error) {
  const known = [
    "Forced mode selected an unexpected candidate pair.",
    "No increase in received audio packets.",
  ];
  console.error(
    known.includes(error.message)
      ? error.message
      : "The classroom did not finish the probe. Check the seat link, browser permissions, and peer connection.",
  );
  process.exitCode = 1;
} finally {
  await browser.close();
}
