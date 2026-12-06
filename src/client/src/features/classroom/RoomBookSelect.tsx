import type { LessonReference } from "../document/contracts";
import type { RoomLanguage } from "./roomLanguage";
export const documentKey = (book: LessonReference) =>
  book.documentId ?? `${book.id}/v${book.version}`;

export function RoomBookSelect({
  books,
  book,
  language,
  bookKey,
  choose,
  locked,
}: {
  books: LessonReference[];
  book: LessonReference;
  language: RoomLanguage;
  bookKey: string;
  choose: (value: string) => void;
  locked: boolean;
}) {
  return (
    <select
      aria-label={language === "vi" ? "Tài liệu của lớp" : "Class documents"}
      value={bookKey}
      disabled={locked}
      title={book.title}
      onChange={(event) => choose(event.currentTarget.value)}
    >
      {books.map((item) => (
        <option key={documentKey(item)} value={documentKey(item)}>
          {item.title} · v{item.version}
        </option>
      ))}
    </select>
  );
}
