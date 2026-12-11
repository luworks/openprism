import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


SCANNER = Path(__file__).with_name("check-privacy.py").resolve()


class PrivacyTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.repo = Path(directory.name)
        self.git("init", "-q")
        self.git("config", "user.name", "Example Release")
        self.git("config", "user.email", "release@example.test")
        self.git("config", "commit.gpgSign", "false")
        self.git("config", "core.hooksPath", ".git/hooks")

    def git(self, *args):
        subprocess.run(["git", *args], cwd=self.repo, check=True, capture_output=True)

    def commit(self, message="Add an example"):
        self.git("add", "--all")
        self.git("commit", "-qm", message)

    def scan(self, *args):
        return subprocess.run([sys.executable, str(SCANNER), *args], cwd=self.repo,
                              text=True, capture_output=True)

    def test_accepts_reserved_addresses_and_multiple_refs(self):
        (self.repo / "README.md").write_text("release@example.test 192.0.2.1 2001:db8::2\n")
        self.commit()
        result = self.scan("HEAD", "--ref-name", "refs/heads/preview", "HEAD")
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_detects_private_content_even_after_removal(self):
        file = self.repo / "README.md"
        address = ".".join(("100", "100", "1", "2"))
        email = "someone@" + "mail.example.com"
        file.write_text(f"{address} {email}\n")
        self.commit()
        file.unlink()
        self.commit("Remove the fixture")
        result = self.scan("HEAD")
        self.assertEqual(result.returncode, 1)
        self.assertIn("non-example IP address", result.stderr)
        self.assertIn("non-example email", result.stderr)
        self.assertNotIn(address, result.stderr)
        self.assertNotIn(email, result.stderr)

    def test_checks_ref_names_and_private_literals(self):
        (self.repo / "README.md").write_text("OpenPrism\n")
        self.commit()
        with tempfile.NamedTemporaryFile() as literals:
            literals.write(b"private-example-marker\n")
            literals.flush()
            result = self.scan("--literals-file", literals.name, "--ref-name", "refs/heads/private-example-marker", "HEAD")
        self.assertEqual(result.returncode, 1)
        self.assertIn("outgoing ref name", result.stderr)
        self.assertNotIn("private-example-marker", result.stderr)

    def test_rejects_unapproved_media_data_dumps_and_links(self):
        (self.repo / "capture.jsonl.gz").write_bytes(b"\0")
        (self.repo / "preview.png").write_bytes(b"\0")
        (self.repo / "shortcut").symlink_to("preview.png")
        self.commit()
        result = self.scan("HEAD")
        self.assertEqual(result.returncode, 1)
        for reason in ("private file type", "image needs visual review", "symbolic link or submodule"):
            with self.subTest(reason=reason):
                self.assertIn(reason, result.stderr)


if __name__ == "__main__":
    unittest.main()
