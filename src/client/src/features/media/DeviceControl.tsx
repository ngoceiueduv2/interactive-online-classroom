import type { ReactNode } from "react";
import type { RoomWords } from "../classroom/roomLanguage";
import { ControlIcon } from "../classroom/ControlIcon";
import type { InputChoice, InputKind } from "./inputs";
import styles from "./deviceControl.module.css";

type Props = {
  kind: InputKind;
  text: RoomWords;
  input: InputChoice;
  active: boolean;
  disabled: boolean;
  toggleDisabled?: boolean;
  toggle: () => void;
  refresh: () => void;
  meter?: ReactNode;
  allowList: () => void;
  select: (id: string) => void;
};

export function DeviceControl({
  kind,
  text,
  input,
  active,
  disabled,
  toggleDisabled,
  toggle,
  refresh,
  meter,
  allowList,
  select,
}: Props) {
  const name = text.device[kind];
  const menuId = "select-" + kind;
  const title = (active ? text.disable : text.enable) + name;
  const systemDefault = { id: "", label: text.systemDefault };
  const selected = input.options.find((device) => device.id === input.selected);
  const caption =
    input.label ||
    selected?.label ||
    (input.selected ? text.notConnected : systemDefault.label);

  return (
    <div className={[styles.group, active ? styles.active : ""].join(" ")}>
      <button
        className={styles.toggle}
        aria-label={title}
        title={`${title} · ${caption}`}
        disabled={disabled || input.busy || toggleDisabled}
        onClick={toggle}
      >
        <ControlIcon name={kind} off={!active} />
      </button>
      <button
        type="button"
        className={[
          styles.trigger,
          kind === "mic" ? styles.micTrigger : styles.cameraTrigger,
        ].join(" ")}
        aria-label={text.choose + name}
        title={text.choose + name}
        popoverTarget={menuId}
        disabled={disabled}
        onClick={refresh}
      >
        <span className={styles.chevron} aria-hidden="true" />
      </button>
      <div
        id={menuId}
        popover="auto"
        className={[
          styles.menu,
          kind === "mic" ? styles.micMenu : styles.cameraMenu,
        ].join(" ")}
        aria-label={text.deviceMenu(name)}
        role="group"
      >
        <header className={styles.menuHeader}>
          <h2>{text.deviceHeading[kind]}</h2>
          <span className={styles.menuState}>
            {active ? text.inputOn : text.inputOff}
            {meter}
          </span>
        </header>
        {[systemDefault, ...input.options].map((device) => (
          <button
            type="button"
            key={device.id}
            className={styles.option}
            aria-pressed={device.id === input.selected}
            disabled={disabled || input.busy}
            onClick={() => select(device.id)}
          >
            <span className={styles.marker} aria-hidden="true" />
            <span>{device.label}</span>
          </button>
        ))}
        {!input.options.length && (
          <button
            type="button"
            className={styles.allow}
            disabled={disabled || input.busy}
            onClick={allowList}
          >
            {text.allowList + name}
          </button>
        )}
        {input.busy && (
          <p role="status" className={styles.progress}>
            {text.openingInput}
          </p>
        )}
        {input.error && (
          <p className={styles.error}>{text.inputError(name, input.error)}</p>
        )}
      </div>
    </div>
  );
}
