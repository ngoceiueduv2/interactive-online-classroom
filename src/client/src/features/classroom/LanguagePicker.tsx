import { useRef } from "react";
import styles from "../../classroom.module.css";
import type { RoomLanguage } from "./roomLanguage";

const languages: [RoomLanguage, string][] = [
  ["vi", "Tiếng Việt"],
  ["en", "English"],
];

export function LanguagePicker({
  language,
  label,
  onChange,
}: {
  language: RoomLanguage;
  label: string;
  onChange: (language: RoomLanguage) => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  return (
    <div className={styles.language}>
      <button
        type="button"
        className={styles.languageButton}
        popoverTarget="room-language-picker"
        aria-label={label}
        title={label}
      >
        <i className={styles.globe} aria-hidden="true" />
        {language.toUpperCase()}
      </button>
      <div
        id="room-language-picker"
        ref={menu}
        popover="auto"
        role="group"
        aria-label={label}
        className={styles.languageMenu}
      >
        {languages.map(([value, name]) => (
          <button
            key={value}
            type="button"
            lang={value}
            aria-pressed={language === value}
            onClick={() => {
              onChange(value);
              menu.current?.hidePopover();
            }}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
