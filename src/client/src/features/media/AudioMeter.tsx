import { useEffect, useRef } from "react";
import type { AudioActivity, AudioSlot } from "./AudioActivity";
import styles from "./audioMeter.module.css";

export function AudioMeter({
  activity,
  slot,
  label,
}: {
  activity: AudioActivity;
  slot: AudioSlot;
  label: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(
    () =>
      activity.subscribe(slot, (level) => {
        ref.current?.setAttribute("aria-valuenow", String(level));
      }),
    [activity, slot],
  );

  return (
    <span
      className={styles.meter}
      ref={ref}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={4}
      aria-valuenow={0}
      title={label}
    >
      <i aria-hidden="true" />
      <i aria-hidden="true" />
      <i aria-hidden="true" />
      <i aria-hidden="true" />
    </span>
  );
}
