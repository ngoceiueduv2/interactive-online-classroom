"""Build the one-page synthetic lesson PDFs from the versioned layout fixture."""
from __future__ import annotations

import argparse
from io import BytesIO

from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from check_project import EXAMPLES, load

WIDTH, HEIGHT = 612, 792
LESSON = EXAMPLES / "lesson-001/v1"
QUESTIONS = {
    "p001": ("Solve 3x + 4 = 19", "Explain each step before choosing an answer.", ("3", "5", "7")),
    "p002": ("Solve 5x - 8 = 27", "Enter the value of x. Use the space below to show your work.", ()),
    "p003": ("Choose the true equations for x = 4", "Select all that apply and explain one of your choices.", ("x + 2 = 6", "2x = 9", "3x - 2 = 10")),
}


def label(x: float, top: float, size: int, value: str) -> str:
    value = value.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    return f"BT /F1 {size} Tf {x:.2f} {HEIGHT - top:.2f} Td ({value}) Tj ET"


def outline(region: dict) -> str:
    x = WIDTH * region["x"]
    y = HEIGHT * (1 - region["y"] - region["height"])
    return f"{x:.2f} {y:.2f} {WIDTH * region['width']:.2f} {HEIGHT * region['height']:.2f} re B"


def make_pdf(page: dict, index: int, count: int) -> bytes:
    question, directions, options = QUESTIONS[page["pageId"]]
    content = [
        "0.08 0.15 0.28 rg",
        "0 700 612 92 re f",
        "1 1 1 rg",
        label(48, 43, 12, "INTERACTIVE CLASSROOM  /  PRACTICE"),
        label(48, 72, 22, "Linear equations"),
        "0.08 0.15 0.28 rg",
        label(61, 151, 22, question),
        label(61, 181, 12, directions),
    ]
    for field in page["fields"]:
        content.append("0.72 0.78 0.86 RG 0.96 0.97 0.99 rg 0.9 w")
        if "region" in field:
            rect = field["region"]
            content.append(outline(rect))
            caption = {
                "number": "Value of x",
                "ink": "Show your work",
                "text": "Your explanation",
            }[field["type"]]
            content.extend(["0.26 0.33 0.46 rg", label(rect["x"] * WIDTH, rect["y"] * HEIGHT - 10, 11, caption)])
        descriptions = options if "options" in field else ()
        for option, description in zip(field.get("options", []), descriptions, strict=True):
            rect = option["region"]
            content.extend([
                "0.72 0.78 0.86 RG 0.96 0.97 0.99 rg",
                outline(rect),
                "0.08 0.15 0.28 rg",
                label((rect["x"] + rect["width"]) * WIDTH + 8, (rect["y"] + rect["height"] * 0.61) * HEIGHT, 11, description),
            ])
    content.extend([
        "0.72 0.78 0.86 RG 0.5 w 48 40 m 564 40 l S",
        "0.26 0.33 0.46 rg",
        label(48, 772, 10, "SYNTHETIC LESSON"),
        label(530, 772, 10, f"{index} / {count}"),
    ])
    writer = PdfWriter()
    target = writer.add_blank_page(WIDTH, HEIGHT)
    target[NameObject("/Resources")] = DictionaryObject({
        NameObject("/Font"): DictionaryObject({
            NameObject("/F1"): DictionaryObject({
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
            }),
        }),
    })
    stream = DecodedStreamObject()
    stream.set_data("\n".join(content).encode("ascii"))
    target.replace_contents(stream)
    writer.add_metadata({"/Title": f"Synthetic linear equations - page {index}"})
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="check the committed fixtures without writing them")
    args = parser.parse_args()
    manifest = load(LESSON / "manifest.json")
    pages = manifest["pages"]
    for index, reference in enumerate(pages, 1):
        pdf = make_pdf(load(LESSON / reference["metadata"]), index, len(pages))
        path = LESSON / reference["pdf"]
        if args.check:
            if not path.is_file() or path.read_bytes() != pdf:
                raise SystemExit(f"Fixture differs from the generator: {path.name}")
        else:
            path.write_bytes(pdf)
    print(f"PASS: {len(pages)} synthetic PDF fixtures")


if __name__ == "__main__":
    main()
