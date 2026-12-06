import type { ReactNode } from "react";

const icons = {
  mic: (
    <>
      <rect x="9" y="2" width="6" height="13" rx="3" />
      <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8" />
    </>
  ),
  camera: (
    <>
      <rect x="2" y="5" width="14" height="14" rx="3" />
      <path d="m16 10 6-4v12l-6-4" />
    </>
  ),
  screen: (
    <>
      <rect x="2" y="4" width="20" height="14" rx="2" />
      <path d="M8 22h8m-4-4v4" />
    </>
  ),
  share: (
    <>
      <rect x="2" y="4" width="20" height="15" rx="2" />
      <path d="m8 11 4-4 4 4m-4-4v9" />
    </>
  ),
  hangup: <path d="M3 14v4l5 1v-4a11 11 0 0 1 8 0v4l5-1v-4c0-5-18-5-18 0Z" />,
  book: (
    <path d="M12 5c-3-2-7-2-10-1v15c4-1 7-1 10 1 3-2 6-2 10-1V4c-3-1-7-1-10 1v15" />
  ),
  back: <path d="m15 5-7 7 7 7" />,
  next: <path d="m9 5 7 7-7 7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  select: <path d="m4 3 16 10-7 1-3 7Z" />,
  pen: <path d="m4 20 1-5L17 3l4 4L9 19l-5 1Zm11-15 4 4" />,
  highlight: <path d="m6 15 9-12 5 4-9 12H6v-4Zm-2 5h7" />,
  text: <path d="M4 6V4h16v2m-8-2v16m-4 0h8" />,
  erase: <path d="m9 20-6-6 10-11 8 7-9 10H9Zm-2-9 8 7m-3 2h9" />,
  undo: <path d="M10 5 4 11l6 6m-6-6h10a5 5 0 0 1 5 5v3" />,
  redo: <path d="m14 5 6 6-6 6m6-6H10a5 5 0 0 0-5 5v3" />,
  check: <path d="m5 12 4 4L19 6" />,
  play: <path d="m8 5 12 7-12 7Z" fill="currentColor" stroke="none" />,
  pause: <path d="M9 5v14m6-14v14" strokeWidth="3" />,
  send: <path d="m4 12 16-7-5 15-4-6-7-2Zm7 2 9-9" />,
  chat: (
    <path d="M20 15a2 2 0 0 1-2 2h-8l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2Z" />
  ),
  note: <path d="M20 14V4H4v16h10l6-6Zm0 0h-6v6M7 8h10m-10 4h7" />,
  navigate: (
    <path d="M13 5h6v6m0-6-9 9m7-1v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h5" />
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M9.5 3h5l.5 2.5 2 .9 2.3-1.2 2.5 4.3-1.9 1.6v1.8l1.9 1.6-2.5 4.3-2.3-1.2-2 .9-.5 2.5h-5L9 18.5l-2-.9-2.3 1.2-2.5-4.3L4.1 13v-2L2.2 9.5l2.5-4.3L7 6.4l2-.9Z" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export function ControlIcon({
  name,
  off = false,
}: {
  name: keyof typeof icons;
  off?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icons[name]}
      {off && <path d="m2 2 20 20" />}
    </svg>
  );
}
