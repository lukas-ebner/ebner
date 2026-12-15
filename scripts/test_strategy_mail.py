"""Offline delivery checks for the strategy paper."""
import importlib.util
from pathlib import Path
from unittest import TestCase, main
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("pipeline", Path(__file__).resolve().parents[1] / "lib/strategy-pipeline.py")
pipeline = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pipeline)


@patch.object(pipeline, "TEM_KEY", "test-key")
@patch.object(pipeline, "TEM_PROJECT", "test-project")
class StrategyMail(TestCase):
    @patch.object(pipeline, "http_post", return_value={"emails": [{"id": "test-id"}]})
    def test_delivery(self, post):
        self.assertTrue(pipeline.send_paper_email("reader@example.org", "A & B", "report.pdf"))
        url, data, headers = post.call_args.args
        self.assertEqual(url, "https://api.scaleway.com/transactional-email/v1alpha1/regions/fr-par/emails")
        self.assertEqual(headers["X-Auth-Token"], "test-key")
        self.assertEqual(data["project_id"], "test-project")
        self.assertEqual(data["to"], [{"email": "reader@example.org"}])
        self.assertIn("A &amp; B", data["html"])
        for part in (data["html"], data["text"]):
            self.assertIn("https://lukasebner.de/api/papers/report.pdf", part)
            self.assertNotIn("Workshop", part)

    @patch.object(pipeline, "http_post", return_value={"emails": []})
    def test_missing_receipt(self, post):
        self.assertFalse(pipeline.send_paper_email("reader@example.org", "", "report.pdf"))

    @patch.object(pipeline, "http_post", side_effect=TimeoutError)
    def test_failure(self, post):
        self.assertFalse(pipeline.send_paper_email("reader@example.org", "", "report.pdf"))
        post.assert_called_once()


if __name__ == "__main__":
    main()
