export const menu = {
  classes: "Lớp học",
  profiles: "Hồ sơ",
  reports: "Báo cáo",
} as const;
export type Section = keyof typeof menu;
export function NavIcon({ section }: { section: Section }) {
  const paths = {
    classes: "M3 5h18v11H3z M9 20h6m-3-4v4",
    profiles:
      "M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m15 0v-2a4 4 0 0 0-3-4m-6-3a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm6-8a4 4 0 0 1 0 8",
    reports: "M5 3h14v18H5z M8 16v-3m4 3v-6m4 6V7",
  };
  return (
    <svg
      viewBox="0 0 24 24"
      width="19"
      height="19"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[section]} />
    </svg>
  );
}
