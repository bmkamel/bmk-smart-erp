#!/usr/bin/env python3
"""Regression tests for structural RTM acceptance evidence validation."""
import runpy
import unittest
from pathlib import Path

validate = runpy.run_path(str(Path(__file__).with_name("check_rtm.py")))["validate"]

SOURCE_SHA = "a" * 40
EVIDENCE_SHA = "b" * 40


def row(*, accepted=False):
    return {
        "id": "GOV-001",
        "domain": "governance",
        "source": "approved source",
        "evidence": "implementation evidence",
        "acceptance": "testable acceptance criteria",
        "priority": "P0",
        "scope": "R1",
        "owner": "Owner",
        "code": "partial",
        "tests": "reported",
        "ui": "unknown",
        "live": "unknown",
        "accepted": accepted,
        "pkg001_id": None,
        "acceptance_evidence": None,
    }


def accepted_row():
    item = row(accepted=True)
    item.update({"code": "implemented", "tests": "verified", "ui": "na", "live": "na"})
    item["acceptance_evidence"] = {
        "commit": EVIDENCE_SHA,
        "review": "https://github.com/bmkamel/bmk-smart-erp/pull/123#pullrequestreview-456",
        "test_result": "https://github.com/bmkamel/bmk-smart-erp/actions/runs/789",
        "deployment_or_na": "Not deployed: this evidence-only change has no UI impact.",
        "date": "2026-12-17",
    }
    return item


def document(item):
    return {"schema_version": 1, "source_commit": SOURCE_SHA, "requirements": [item]}


class RTMAcceptanceEvidenceTests(unittest.TestCase):
    def test_unaccepted_partial_row_does_not_need_acceptance_evidence(self):
        self.assertEqual(validate(document(row())), [])

    def test_structurally_valid_accepted_row_passes(self):
        self.assertEqual(validate(document(accepted_row())), [])

    def test_accepted_row_requires_evidence_object(self):
        errors = validate(document(row(accepted=True)))
        self.assertIn("GOV-001: accepted without evidence object", errors)

    def test_evidence_requires_full_lowercase_commit_sha(self):
        item = accepted_row()
        item["acceptance_evidence"]["commit"] = "not-a-sha"
        errors = validate(document(item))
        self.assertIn("GOV-001: acceptance SHA invalid", errors)

    def test_evidence_requires_valid_iso_date(self):
        for date in ("yesterday", "2026-02-30", "20261217"):
            with self.subTest(date=date):
                item = accepted_row()
                item["acceptance_evidence"]["date"] = date
                errors = validate(document(item))
                self.assertIn("GOV-001: acceptance evidence date must be a valid YYYY-MM-DD date", errors)

    def test_review_must_be_an_https_link(self):
        for review in ("Baz approved", "http://github.com/org/repo/pull/1", "https:///pull/1", "https://["):
            with self.subTest(review=review):
                item = accepted_row()
                item["acceptance_evidence"]["review"] = review
                errors = validate(document(item))
                self.assertIn("GOV-001: acceptance review must be an HTTPS URL", errors)

    def test_test_result_must_be_a_link_or_reproducible_transcript(self):
        for result in ("passed", "http://ci.example/run/1", "transcript: passed"):
            with self.subTest(result=result):
                item = accepted_row()
                item["acceptance_evidence"]["test_result"] = result
                errors = validate(document(item))
                self.assertIn(
                    "GOV-001: acceptance test_result must be an HTTPS URL or a reproducible transcript with command and output",
                    errors,
                )

    def test_command_and_output_transcript_is_valid_test_evidence(self):
        item = accepted_row()
        item["acceptance_evidence"]["test_result"] = (
            "transcript:\ncommand: python3 -m unittest\noutput: Ran 8 tests; OK"
        )
        self.assertEqual(validate(document(item)), [])

    def test_acceptance_requires_implemented_code_verified_tests_and_applicable_ui_live(self):
        cases = (("code", "partial"), ("tests", "reported"), ("ui", "partial"), ("live", "partial"))
        for field, value in cases:
            with self.subTest(field=field):
                item = accepted_row()
                item[field] = value
                errors = validate(document(item))
                self.assertTrue(any("accepted without verified implementation/tests" in e or
                                    "accepted without applicable UI/live verification" in e
                                    for e in errors))


if __name__ == "__main__":
    unittest.main()
