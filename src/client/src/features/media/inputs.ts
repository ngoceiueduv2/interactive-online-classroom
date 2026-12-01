export type InputKind = "mic" | "camera";
export type InputAction = "list" | "switch" | "enable";
export type InputOption = { id: string; label: string };

export type InputChoice = {
  options: InputOption[];
  selected: string;
  label: string;
  busy: boolean;
  error: "" | InputAction;
};

export const defaultInput: InputChoice = {
  options: [],
  selected: "",
  label: "",
  busy: false,
  error: "",
};

export async function hasInputPermission(kind: InputKind) {
  try {
    const name = (kind === "mic" ? "microphone" : "camera") as PermissionName;
    return (await navigator.permissions.query({ name })).state === "granted";
  } catch {
    return false;
  }
}

export async function listInputs(): Promise<Record<InputKind, InputOption[]>> {
  const result: Record<InputKind, InputOption[]> = { mic: [], camera: [] };
  for (const device of await navigator.mediaDevices.enumerateDevices()) {
    if (!device.deviceId || device.deviceId === "default") continue;
    if (device.kind !== "audioinput" && device.kind !== "videoinput") continue;
    const kind = device.kind === "audioinput" ? "mic" : "camera";
    result[kind].push({
      id: device.deviceId,
      label:
        device.label ||
        (kind === "mic" ? "Mic " : "Camera ") + (result[kind].length + 1),
    });
  }
  return result;
}

export function captureInput(kind: InputKind, id: string) {
  const deviceId = id ? { exact: id } : undefined;
  return navigator.mediaDevices.getUserMedia(
    kind === "mic"
      ? {
          audio: {
            deviceId,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        }
      : {
          video: {
            deviceId,
            width: { ideal: 640 },
            height: { ideal: 360 },
            frameRate: { ideal: 15, max: 15 },
          },
        },
  );
}
