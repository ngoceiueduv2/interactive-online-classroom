import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Field, Rect } from "./contracts";
import type { AnswerValue, Role } from "./learningTypes";
import styles from "./workbench.module.css";

export const placement = (region: Rect): CSSProperties => ({
  left: region.x * 100 + "%",
  top: region.y * 100 + "%",
  width: region.width * 100 + "%",
  height: region.height * 100 + "%",
});

export function AnswerField({
  field,
  value,
  role,
  writable,
  language,
  submit,
  focus,
  draftPreview,
}: {
  field: Field;
  value: AnswerValue;
  role: Role;
  writable: boolean;
  language: "vi" | "en";
  submit: (value: AnswerValue, debounce?: boolean) => void;
  focus: () => void;
  draftPreview?: (value: string) => void;
}) {
  const label = (language === "vi" ? "Câu " : "Question ") + field.questionId;
  const composing = useRef(false);
  const focused = useRef(false);
  const [draft, setDraft] = useState(typeof value === "string" ? value : "");
  const [selection, setSelection] = useState(value);
  const [error, setError] = useState(false);
  useEffect(() => {
    setSelection(value);
    if (!focused.current && !composing.current)
      setDraft(typeof value === "string" ? value : "");
  }, [value]);
  function send(text: string, delayed: boolean) {
    draftPreview?.(text);
    const number = field.type === "number";
    const converted = number ? text.trim().replace(",", ".") : text;
    if (
      number &&
      converted &&
      !/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(converted)
    ) {
      setError(true);
      return;
    }
    setError(false);
    submit(converted || null, delayed);
  }
  function begin() {
    focused.current = true;
    focus();
  }
  if (field.type === "text" || field.type === "number") {
    const props = {
      className: styles.input,
      style: placement(field.region),
      "aria-label": label + " · " + field.id,
      "aria-invalid": error,
      "data-field-id": field.id,
      value:
        role === "teacher" ? (typeof value === "string" ? value : "") : draft,
      maxLength: field.maxLength,
      readOnly: !writable,
      onFocus: begin,
      onChange: (
        event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => {
        setDraft(event.target.value);
        if (writable && !composing.current) send(event.target.value, true);
      },
      onCompositionStart: () => {
        composing.current = true;
      },
      onCompositionEnd: (
        event: React.CompositionEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => {
        composing.current = false;
        if (writable) send(event.currentTarget.value, true);
      },
      onBlur: (
        event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => {
        focused.current = false;
        if (writable && composing.current) {
          composing.current = false;
          send(event.currentTarget.value, false);
        }
      },
    };
    return field.type === "text" && field.multiline ? (
      <textarea {...props} />
    ) : (
      <input
        {...props}
        inputMode={field.type === "number" ? "decimal" : "text"}
      />
    );
  }
  if (field.type === "ink") {
    return (
      <span
        className={styles.ink}
        style={placement(field.region)}
        data-field-id={field.id}
        aria-label={label}
      />
    );
  }
  if (!("options" in field)) return null;
  return (
    <div role="group" aria-label={label}>
      {field.options.map((option) => {
        const multiple = field.type === "multiple-choice";
        const checked = multiple
          ? Array.isArray(selection) && selection.includes(option.id)
          : selection === option.id;
        return (
          <label
            key={option.id}
            className={styles.option}
            style={placement(option.region)}
          >
            <input
              type={multiple ? "checkbox" : "radio"}
              name={field.id}
              aria-label={label + " · " + option.id}
              disabled={!writable}
              checked={checked}
              onFocus={begin}
              onChange={() => {
                const selected = Array.isArray(selection) ? selection : [];
                const next = multiple
                  ? checked
                    ? selected.filter((id) => id !== option.id)
                    : [...selected, option.id]
                  : option.id;
                setSelection(next);
                submit(next);
              }}
            />
          </label>
        );
      })}
    </div>
  );
}
