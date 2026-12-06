export function formatRecordingSize(bytes: number) {
  return bytes < 1048576
    ? `${Math.round(bytes / 1024)} KiB`
    : `${(bytes / 1048576).toFixed(1)} MiB`;
}
