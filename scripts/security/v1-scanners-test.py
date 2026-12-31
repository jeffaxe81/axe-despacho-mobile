import importlib.util
import json
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("scanners", Path(__file__).with_name("v1-scanners.py"))
scanners = importlib.util.module_from_spec(spec)
spec.loader.exec_module(scanners)


class SanitizationTests(unittest.TestCase):
    def test_gitleaks_does_not_expose_secret(self):
        data = [{"RuleID": "generic-api-key", "File": "server/config.ts", "StartLine": 7,
                 "Secret": "synthetic-sensitive-content", "Match": "synthetic-sensitive-content",
                 "Commit": "a" * 40}]
        report = scanners.summarize("gitleaks", data, 42)
        self.assertEqual(report["state"], "FINDINGS")
        self.assertEqual(report["locations"][0]["commit"], "a" * 40)
        self.assertNotIn("synthetic-sensitive-content", json.dumps(report))

    def test_clean_gitleaks_and_failed_process(self):
        self.assertEqual(scanners.summarize("gitleaks", [], 0)["state"], "PASS")
        self.assertEqual(scanners.summarize("gitleaks", None, 0)["state"], "PASS")
        self.assertEqual(scanners.summarize("gitleaks", [], 42)["state"], "ERROR")
        self.assertEqual(scanners.summarize("gitleaks", [], 1)["state"], "ERROR")

    def test_semgrep_no_source_and_no_false_pass(self):
        data = {"results": [{"check_id": "rule", "path": "server/a.ts",
                             "start": {"line": 3}, "extra": {"lines": "synthetic-sensitive-content"}}],
                "errors": [], "paths": {"scanned": ["server/a.ts"]}}
        self.assertNotIn("synthetic-sensitive-content", json.dumps(scanners.summarize("semgrep", data, 1)))
        self.assertEqual(scanners.summarize("semgrep", data, 1)["state"], "FINDINGS")
        self.assertEqual(scanners.summarize("semgrep", {"results": [], "errors": [], "paths": {"scanned": []}}, 0)["state"], "ERROR")

    def test_semgrep_prioritizes_security_and_reports_safe_error_codes(self):
        data = {"results": [
            {"check_id": "rules.portability.example", "path": "a.ts", "start": {"line": 1},
             "extra": {"metadata": {"category": "portability"}}},
            {"check_id": "rules.security.example", "path": "b.ts", "start": {"line": 2},
             "extra": {"metadata": {"category": "security"}}}],
            "errors": [{"code": 2, "type": "Parse error", "message": "synthetic-sensitive-content", "path": "server/b.ts", "start": {"line": 9}}],
            "paths": {"scanned": ["a.ts", "b.ts"]}}
        report = scanners.summarize("semgrep", data, 2)
        self.assertEqual(report["locations"][0]["rule"], "rules.security.example")
        self.assertEqual(report["categories"], {"portability": 1, "security": 1})
        self.assertEqual(report["diagnostic_codes"], {"2": 1})
        self.assertEqual(report["diagnostic_locations"], [{"rule": "diagnostic", "file": "server/b.ts", "line": 9}])
        self.assertNotIn("synthetic-sensitive-content", json.dumps(report))

    def test_semgrep_reports_partial_parse_spans_without_source(self):
        data = {"results": [], "paths": {"scanned": ["a.js"]}, "errors": [{
            "code": 3, "type": ["PartialParsing", [
                {"path": "a.js", "start": {"line": 14}, "end": {"line": 15}},
                {"path": "a.js", "start": {"line": 27}, "snippet": "synthetic-sensitive-content"}]],
            "message": "synthetic-sensitive-content", "path": "a.js"}]}
        report = scanners.summarize("semgrep", data, 2)
        self.assertEqual(report["state"], "ERROR")
        self.assertEqual(report["diagnostic_locations"], [
            {"rule": "diagnostic", "file": "a.js", "line": 14},
            {"rule": "diagnostic", "file": "a.js", "line": 27}])
        self.assertNotIn("synthetic-sensitive-content", json.dumps(report))

    def test_checkov_requires_mobile_workflow_framework_and_no_raw_report(self):
        docker = {"check_type": "dockerfile", "summary": {"passed": 1, "failed": 0, "parsing_errors": 0},
                  "results": {"failed_checks": []}}
        workflow = {"check_type": "github_actions", "summary": {"passed": 1, "failed": 1, "parsing_errors": 0},
                    "results": {"failed_checks": [{"check_id": "CKV_GHA_1", "file_path": "/.github/workflows/a.yml",
                                            "file_line_range": [5, 6], "code_block": ["synthetic-sensitive-content"]}]}}
        self.assertEqual(scanners.summarize("checkov", docker, 0)["state"], "ERROR")
        report = scanners.summarize("checkov", workflow, 1)
        self.assertEqual(report["state"], "FINDINGS")
        self.assertNotIn("synthetic-sensitive-content", json.dumps(report))
        self.assertEqual(report["coverage"], 2)
        self.assertEqual(scanners.summarize("checkov", [docker, workflow], 1)["state"], "ERROR")
        clean = {"check_type": "github_actions", "summary": {"passed": 2, "failed": 0, "parsing_errors": 0}, "results": {"failed_checks": []}}
        self.assertEqual(scanners.summarize("checkov", clean, 0)["state"], "PASS")
        clean["summary"]["passed"] = 0
        self.assertEqual(scanners.summarize("checkov", clean, 0)["state"], "ERROR")

    def test_malformed_and_untrusted_location(self):
        with self.assertRaises(ValueError):
            scanners.summarize("gitleaks", {}, 0)
        self.assertEqual(scanners.safe_path("../../secret"), "unavailable")
        self.assertEqual(scanners.safe_id("::error::value"), "unavailable")


class WorkflowContractTests(unittest.TestCase):
    def test_exact_push_refs_and_no_credential_or_failure_bypass(self):
        workflow = (Path(__file__).resolve().parents[2] /
                    ".github/workflows/v1-security-scanners.yml").read_text(encoding="utf-8")
        # Compare the complete event section: no wildcard, pull_request_target,
        # or unapproved ref can silently enter the scanner trigger.
        event = workflow.split("\non:\n", 1)[1].split("\npermissions:\n", 1)[0].strip()
        self.assertEqual(event, 'push:\n    branches: ["integration/master-30-frentes", '
                         '"release/lote1-mobile-candidate", "release/lote1-f07-mobile-audit", "release/lote3-candidate", "release/mobile-48-57-58-candidate", "main"]')
        self.assertIn("\npermissions:\n  contents: read\n", workflow)
        self.assertIn("scanner: [gitleaks, semgrep, checkov]", workflow)
        self.assertIn("ref: ${{ github.sha }}", workflow)
        self.assertIn("persist-credentials: false", workflow)
        self.assertIn("fetch-depth: 0", workflow)
        self.assertIn("python3 scripts/security/v1-scanners.py", workflow)
        self.assertNotIn("continue-on-error", workflow)
        self.assertNotIn("pull_request_target:", workflow)
        self.assertNotIn("secrets.", workflow)


if __name__ == "__main__":
    unittest.main()
