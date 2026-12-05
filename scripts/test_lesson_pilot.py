from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from check_project import EXAMPLES, load
from audit_lesson_pack import audit
from grade_lesson import accepted, accepted_text_groups, grade, text_aliases
from pack_lesson import pack, write_json
from tutor_corpus import MAX_TUTOR_ASSET_BYTES, audit_tutor, scaffold


class LessonPilotTest(TestCase):
    def test_tutor_corpus_scaffold_and_stable_field_validation(self):
        manifest = EXAMPLES / "lesson-surfaces/v1/manifest.json"
        rubric = EXAMPLES / "rubrics/lesson-surfaces/v1.json"
        with TemporaryDirectory() as temporary:
            corpus, tutor = scaffold(manifest, rubric, Path(temporary), 2, 2)
            self.assertEqual(audit_tutor(manifest, rubric, corpus, tutor)["exercises"], 1)
            data = load(tutor)
            data["pages"]["p002"]["practice"]["fieldIds"] = ["unrelated-field"]
            write_json(tutor, data)
            with self.assertRaisesRegex(ValueError, "fields or rubric mismatch"):
                audit_tutor(manifest, rubric, corpus, tutor)
            data["version"] = 2
            write_json(tutor, data)
            with self.assertRaisesRegex(ValueError, "version mismatch"):
                audit_tutor(manifest, rubric, corpus, tutor)

    def test_tutor_audit_rejects_assets_over_the_server_limit(self):
        manifest = EXAMPLES / "lesson-surfaces/v1/manifest.json"
        rubric = EXAMPLES / "rubrics/lesson-surfaces/v1.json"
        with TemporaryDirectory() as temporary:
            corpus, tutor = scaffold(manifest, rubric, Path(temporary), 2, 2)
            with tutor.open("ab") as stream:
                stream.write(b" " * MAX_TUTOR_ASSET_BYTES)
            with self.assertRaisesRegex(ValueError, "server size limit"):
                audit_tutor(manifest, rubric, corpus, tutor)

    def test_pack_copies_referenced_local_video(self):
        source = EXAMPLES / "lesson-surfaces/v1"
        with TemporaryDirectory() as temporary:
            work = Path(temporary)
            layout = work / "layout.json"
            clips = [{"id": "sample", "label": "Sample clip", "file": "sample-video.mp4"}]
            write_json(layout, {"lessonId": "pilot", "version": 1, "title": "Video test",
                                "pages": [{"sourcePage": 1, "video": clips}]})
            target, _, _ = pack(source / "page-001.pdf", layout, work / "content", video_source=source)
            self.assertEqual(load(target / "manifest.json")["pages"][0]["video"], clips)
            self.assertEqual((target / clips[0]["file"]).read_bytes(), (source / clips[0]["file"]).read_bytes())

    def test_pack_preserves_source_geometry_and_keeps_a_version_immutable(self):
        source = EXAMPLES / "lesson-001/v1"
        with TemporaryDirectory() as temporary:
            work = Path(temporary)
            layout = work / "layout.json"
            fields = load(source / "page-001.json")["fields"]
            write_json(layout, {
                "lessonId": "pilot", "version": 1, "title": "Test",
                "pages": [{"sourcePage": 1, "label": "8", "fields": fields}],
            })
            target, pages, count = pack(source / "page-001.pdf", layout, work / "content")
            self.assertEqual((pages, count), (1, len(fields)))
            self.assertEqual(load(target / "manifest.json")["pages"][0]["label"], "8")
            with self.assertRaisesRegex(ValueError, "version already exists"):
                pack(source / "page-001.pdf", layout, work / "content")

    def test_grade_uses_stable_field_ids_and_flags_manual_items(self):
        manifest = EXAMPLES / "lesson-001/v1/manifest.json"
        rubric = {"lessonId": "lesson-001", "version": 1, "items": [
            {"fieldId": "q1-answer", "points": 1, "accepted": ["B"]},
            {"fieldId": "q1-solution", "points": 2, "criteria": [{"label": "Clear steps", "points": 2}]},
        ]}
        snapshot = {
            "lesson": {"id": "lesson-001", "version": 1},
            "pageId": "p001", "workspaceRevision": 3, "nextAfter": None,
            "objects": [{"id": "q1-answer", "kind": "responses", "payload": {"value": "B"}}],
        }
        result = grade(manifest, rubric, [snapshot])
        self.assertEqual(result["objectivePoints"], 1)
        self.assertEqual(result["manualMaximum"], 2)
        self.assertEqual(result["items"][1]["status"], "manual")
        with self.assertRaisesRegex(ValueError, "workspace changed"):
            grade(manifest, rubric, [snapshot, {**snapshot, "pageId": "p002", "workspaceRevision": 4}])

    def test_normalization_and_choice_comparison(self):
        self.assertTrue(accepted("text", "  I’m   here.! ", ["I'm here"]))
        self.assertTrue(accepted("number", "3,50", ["3.5"]))
        self.assertFalse(accepted("number", "NaN", ["3.5"]))
        self.assertTrue(accepted("multiple-choice", ["B", "A"], [["A", "B"]]))
        self.assertFalse(accepted("multiple-choice", ["B", "B", "A"], [["A", "B"]]))

    def test_grouped_text_requires_one_alias_for_each_distinct_item(self):
        aliases = text_aliases([["a", "first phrase"], ["b", "second phrase"]])
        self.assertTrue(accepted_text_groups("Second phrase; A.", 2, aliases))
        self.assertTrue(accepted_text_groups("b a", 2, aliases))
        self.assertTrue(accepted_text_groups("First phrase\nsecond phrase", 2, aliases))
        self.assertFalse(accepted_text_groups("a, first phrase", 2, aliases))
        self.assertFalse(accepted_text_groups("a", 2, aliases))
        self.assertFalse(accepted_text_groups("a, b, c", 2, aliases))
        with self.assertRaisesRegex(ValueError, "duplicate text answer alias"):
            text_aliases([["a"], ["A."]])

    def test_pack_keeps_image_pages_and_maps_contents_to_ordered_pages(self):
        source = EXAMPLES / "lesson-surfaces/v1"
        with TemporaryDirectory() as temporary:
            work = Path(temporary)
            layout = work / "layout.json"
            write_json(layout, {
                "lessonId": "mixed", "version": 1, "title": "Mixed example",
                "sections": [{"id": "one", "label": "First", "sourcePage": 2},
                             {"id": "two", "label": "Second", "sourcePage": 3}],
                "pages": [{"sourcePage": 2, "sourceFile": "page-002.png"},
                          {"sourcePage": 3, "sourceFile": "page-003.svg"}],
            })
            target, pages, fields = pack(source, layout, work / "content", keep_images=True)
            self.assertEqual((pages, fields), (2, 0))
            self.assertEqual((target / "p003.svg").read_bytes(), (source / "page-003.svg").read_bytes())
            self.assertEqual([item["pageId"] for item in load(target / "manifest.json")["sections"]], ["p002", "p003"])

    def test_book_audit_requires_the_private_key_for_every_check(self):
        manifest = EXAMPLES / "lesson-002/v2/manifest.json"
        rubric = EXAMPLES / "rubrics/lesson-002/v2.json"
        self.assertEqual(audit(manifest, rubric)["exerciseChecks"], 2)
        self.assertEqual(audit(manifest, rubric)["printedMarkers"], 2)
        with self.assertRaisesRegex(ValueError, "private rubric does not cover"):
            audit(manifest)
