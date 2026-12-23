"""Offline updater checks. No user services, repositories, credentials or data."""
from pathlib import Path
import plistlib
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch

from mac.deploy import Blocked, Rollout, Gitea, check_url, same_source, write, git


class Fixture(Rollout):
    def __init__(self, home):
        super().__init__(home, home / "orbit.app", "test.orbit", 47933)
        self.root.mkdir()
        self.base.mkdir(parents=True)
        self.init()
        self.plist.parent.mkdir(parents=True)
        self.plist.write_bytes(plistlib.dumps({
            "Label": self.label, "StandardOutPath": str(self.server_log),
            "ProgramArguments": [str(self.node), str(self.host / "server/main.ts")]
        }))
        self.live = True
        self.busy = False
        self.bad = False
        self.db = self.root / "orbit.sqlite"
        subprocess.run(["/usr/bin/sqlite3", self.db,
                        "create table runs (phase text);insert into runs values ('done');"], check=True)
        for name, path in self.items:
            path.parent.mkdir(parents=True, exist_ok=True)
            (self.stage / name).mkdir(parents=True)
            path.mkdir()
            (path / "version").write_text("original")
            (self.stage / name / "version").write_text("candidate")
        self.host.joinpath("dist").mkdir()
        (self.stage / "host/dist").mkdir()
        write(self.host / "dist/release.json", {"revision": "a" * 40})
        write(self.stage / "host/dist/release.json", {"revision": "b" * 40})
        write(self.stage / "ready.json", {"revision": "b" * 40})

    def idle(self, held=False, legacy=False):
        assert held == self.marker.exists()
        return not self.busy

    def start(self):
        assert not self.live
        self.live = True

    def pid(self):
        return 123 if self.live else None

    def stop(self, recovery=False):
        self.live = False

    def request(self, path):
        assert self.live and self.marker.exists()
        return b'{"mode":"pi"}'

    def healthy(self, revision):
        assert self.marker.exists() and self.live
        assert self.release()["revision"] == revision
        if self.bad:
            subprocess.run(["/usr/bin/sqlite3", self.db, "delete from runs;"], check=True)
            raise Blocked("health")


class RolloutTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.r = Fixture(Path(tmp.name))
        self.b = "b" * 40

    def original(self):
        r = self.r
        self.assertFalse(r.marker.exists())
        self.assertTrue(r.live)
        for _, path in r.items:
            self.assertEqual((path / "version").read_text(), "original")
        self.assertEqual(subprocess.check_output(["/usr/bin/sqlite3", r.db,
                                                  "select phase from runs;"]), b"done\n")

    def test_health_failure_restores_db_host_cli_app_and_exits_hold(self):
        self.r.bad = True
        with self.assertRaisesRegex(Blocked, "health"):
            self.r.apply(self.b)
        self.original()

    def test_wait_then_apply(self):
        r = self.r
        r.busy = True
        self.assertEqual(r.apply(self.b), "waiting-for-idle")
        self.original()
        r.busy = False
        self.assertEqual(r.apply(self.b), "deployed")
        self.assertTrue(r.live and not r.marker.exists())
        self.assertEqual(r.release()["revision"], self.b)
        self.assertEqual(len(list(r.backups.glob("*/verified.json"))), 1)

    def test_late_start_is_not_interrupted(self):
        with patch.object(self.r, "idle", side_effect=[True, False]):
            self.assertEqual(self.r.apply(self.b), "waiting-for-idle")
        self.original()

    def test_recovery_between_renames(self):
        r = self.r
        old = r.backups / "rollout-123"
        old.mkdir()
        r.backup_database(old)
        write(r.marker, {"step": "switch", "backup": old.name})
        r.app.rename(old / "orbit.app")
        (r.stage / "orbit.app").rename(r.app)
        r.host.rename(old / "host")
        r.live = False
        r.recover()
        r.recover()
        self.original()

    def test_invalid_journal_cannot_select_an_arbitrary_path(self):
        write(self.r.marker, {"step": "switch", "backup": "../elsewhere"})
        with self.assertRaisesRegex(Blocked, "invalid-journal"):
            self.r.recover()

    def test_single_writer(self):
        with self.r.exclusive(), self.assertRaisesRegex(Blocked, "already-checking"):
            with self.r.exclusive():
                self.fail()

    def test_build_failure_not_repeated_and_moving_main_not_applied(self):
        origin = Mock()
        origin.tip.return_value = self.b
        shutil.rmtree(self.r.stage)
        with patch.object(self.r, "build", side_effect=Blocked("unit")) as build:
            for _ in range(2):
                with self.assertRaisesRegex(Blocked, "unit"):
                    self.r.sync(origin)
            self.assertEqual(build.call_count, 1)
        (self.r.work / "retry").touch()
        with patch.object(self.r, "build"):
            origin.tip.side_effect = [self.b, "c" * 40]
            with self.assertRaisesRegex(Blocked, "main-moved"):
                self.r.sync(origin)
        self.original()

    def test_remote_and_local_main_must_agree_and_advance(self):
        root = self.r.home
        src = root / "src"
        src.mkdir()
        git(src, "init", "-b", "main")
        def commit(text):
            git(src, "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
                "-c", "commit.gpgsign=false", "commit", "--allow-empty", "-m", text)
            return git(src, "rev-parse", "HEAD")
        base = commit("initial")
        changed = commit("next")
        remote = Gitea(root / "isolated.git", str(src), base, src)
        self.assertEqual(remote.tip(), changed)
        remote.fetch(changed, base)
        with self.assertRaisesRegex(Blocked, "waiting-for-local"):
            remote.fetch(base, base)
        with self.assertRaisesRegex(Blocked, "divergent-history"):
            remote.fetch(changed, "f" * 40)

    def test_urls(self):
        url = "https://example.invalid/a7garden/orbit.git"
        self.assertEqual(check_url(url), url)
        self.assertTrue(same_source("https://example.invalid/garden/orbit.git", url))
        self.assertFalse(same_source("https://elsewhere.invalid/garden/orbit.git", url))
        self.assertFalse(same_source("http://example.invalid/garden/orbit.git", url))
        for invalid in ["file:///a7garden/orbit.git", "https://example.invalid/other/orbit.git",
                        "https://example.invalid/garden/orbit.git",
                        "https://user@example.invalid/a7garden/orbit.git",
                        "https://example.invalid/a7garden/orbit.git?x=1"]:
            with self.assertRaisesRegex(Blocked, "invalid-origin"):
                check_url(invalid)
