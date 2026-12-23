#!/usr/bin/python3
"""Per-user, pull-only deployment for an existing orbit Mac. No HTTP control API."""
import argparse
import contextlib
import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import select
import shutil
import subprocess as sp
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request

LABEL = "local.orbit.update"
MAIN = "refs/heads/main"
GIT = "/usr/bin/git"
DB = ("orbit.sqlite", "orbit.sqlite-wal", "orbit.sqlite-shm")
OID = re.compile(r"[0-9a-f]{40}")


class Blocked(Exception):
    """Contains a fixed reason code, never output from another program."""


def require(condition, reason):
    if not condition:
        raise Blocked(reason)


def save(path, contents):
    """Durable replace, including the crash-recovery journal."""
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(contents)
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name, path)


def write(path, data):
    save(path, (json.dumps(data, ensure_ascii=False) + "\n").encode())


def read(path):
    return json.loads(path.read_bytes())


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as src:
        for block in iter(lambda: src.read(1024 * 1024), b""):
            h.update(block)
    return h.digest()


def run(args, reason, *, cwd=None, output=sp.PIPE, timeout=30, env=None):
    try:
        result = sp.run([str(x) for x in args], cwd=cwd, env=env, stdin=sp.DEVNULL,
                        stdout=output, stderr=sp.DEVNULL if output == sp.PIPE else sp.STDOUT,
                        timeout=timeout)
    except (OSError, sp.TimeoutExpired):
        raise Blocked(reason) from None
    require(result.returncode == 0, reason)
    return result.stdout.decode().strip() if output == sp.PIPE else ""


def git(repo, *args, reason="git", output=sp.PIPE, timeout=40):
    env = {"HOME": str(Path.home()), "PATH": "/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin",
           "GIT_TERMINAL_PROMPT": "0", "GIT_NO_REPLACE_OBJECTS": "1", "LC_ALL": "C"}
    return run([GIT, "-C", repo, "-c", "http.followRedirects=false", *args],
               reason, output=output, timeout=timeout, env=env)


def check_url(url):
    u = urllib.parse.urlsplit(url)
    require(u.scheme in ("http", "https") and u.hostname and not u.username and not u.password
            and not u.query and not u.fragment and u.path == "/a7garden/orbit.git"
            and not re.search(r"[\s@\\]", url), "invalid-origin")
    return url


def same_source(previous, url):
    # Only explicit enrollment can repin the former owner's repository,
    # and only at the same server, port and protocol.
    return previous == url or previous == check_url(url).removesuffix("/a7garden/orbit.git") + "/garden/orbit.git"


class Gitea:
    """The mirror never reads the developer's working tree or updates local branches."""
    def __init__(self, mirror, url, anchor, repo):
        self.repo = repo
        self.mirror, self.url, self.anchor = mirror, url, anchor
        require(OID.fullmatch(anchor), "invalid-anchor")

    def tip(self):
        if not self.mirror.exists():
            git(self.mirror.parent, "init", "--bare", "--quiet", self.mirror)
        require(git(self.mirror, "ls-remote", "--get-url", self.url) == self.url, "redirected-origin")
        response = git(self.mirror, "ls-remote", "--refs", self.url, MAIN, reason="gitea-unavailable")
        require(response, "waiting-for-main")
        oid, ref = response.split("\t")
        require(ref == MAIN and OID.fullmatch(oid), "invalid-main")
        return oid

    def fetch(self, oid, installed):
        # Never execute unreviewed remote code: this Mac's integrated main
        # and Gitea must agree. Only immutable Git objects go into the build.
        require(git(self.repo, "rev-parse", MAIN) == oid, "waiting-for-local-main")
        # No force, tag following, submodules, checkout hooks or credentials in URLs.
        git(self.mirror, "fetch", "--quiet", "--no-tags", "--no-recurse-submodules", self.url,
            MAIN + ":" + MAIN, reason="fetch-or-divergence", timeout=150)
        require(git(self.mirror, "rev-parse", MAIN) == oid, "main-moved")
        for ancestor in {self.anchor, installed}:
            require(OID.fullmatch(ancestor), "invalid-anchor")
            git(self.mirror, "merge-base", "--is-ancestor", ancestor, oid, reason="divergent-history")
        return self.mirror


class Rollout:
    def __init__(self, home, app=Path("/Applications/orbit.app"), label="local.orbit.host", port=47821):
        self.home, self.app, self.label, self.port = home, app, label, port
        self.base = home / ".local/share/orbit"
        self.work = self.base / "updates"
        self.host = self.base / "host"
        self.cli = home / ".local/bin/orbit"
        self.root = home / ".orbit"
        self.marker = self.root / ".deploying"
        self.status = self.work / "status.json"
        self.stage = self.work / "candidate"
        self.backups = self.work / "backups"
        self.gui = "gui/" + str(os.getuid())
        self.service = self.gui + "/" + label
        self.plist = home / "Library/LaunchAgents" / (label + ".plist")
        self.server_log = self.root / "logs/host.log"
        self.node = self.host / "node_modules/.bin/node"
        self.mode = "pi"
        self.items = (("orbit.app", app), ("host", self.host), ("orbit", self.cli))
        self.target = None

    def init(self):
        require(self.root.is_dir() and self.base.is_dir(), "missing-installation")
        self.work.mkdir(mode=0o700, exist_ok=True)
        self.backups.mkdir(mode=0o700, exist_ok=True)
        require(self.work.stat().st_uid == os.getuid() and not self.work.is_symlink()
                and self.work.stat().st_mode & 0o077 == 0, "unsafe-state-directory")

    @contextlib.contextmanager
    def exclusive(self):
        self.init()
        with (self.work / "writer.lock").open("a") as f:
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise Blocked("already-checking") from None
            yield

    def release(self):
        path = self.host / "dist/release.json"
        return read(path) if path.is_file() else {}

    def report(self, status):
        write(self.status, {"status": status, "release": self.release(), "target": self.target,
                            "checkedAt": datetime.datetime.now(datetime.timezone.utc).isoformat()})

    def preflight(self):
        agent = plistlib.loads(self.plist.read_bytes())
        args = agent["ProgramArguments"]
        require(agent["Label"] == self.label and args[:2] == [str(self.node), str(self.host / "server/main.ts")]
                and agent.get("StandardOutPath") == str(self.server_log), "wrong-launch-agent")
        if self.label == "local.orbit.host":
            require(args[2:] == ["--pi"] and self.port == 47821, "unexpected-runtime")
        for _, path in self.items:
            require(path.exists() and not path.is_symlink() and
                    path.stat().st_dev == self.work.stat().st_dev, "unexpected-layout")
        require((self.root / DB[0]).is_file(), "missing-database")

    def request(self, path):
        url = "http://127.0.0.1:" + str(self.port) + path
        req = urllib.request.Request(url, headers={"X-Orbit-Client": "1"})
        client = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        try:
            with client.open(req, timeout=8) as response:
                require(response.geturl() == url, "unexpected-redirect")
                return response.read()
        except (urllib.error.URLError, OSError):
            raise Blocked("host-unavailable") from None

    def idle(self, held=False, legacy=False):
        if legacy:
            # One explicit enrollment from 0.5, before that version has a write gate.
            data = json.loads(self.request("/api/state"))
            require(data["mode"] == self.mode, "unexpected-runtime")
            require(str(self.app / "Contents/MacOS/orbit") not in
                    run(["/bin/ps", "-axo", "comm="], "app-check").splitlines(), "close-old-app")
            return not any(r["phase"] in ("running", "starting") for r in data["runs"])
        data = json.loads(self.request("/api/deployment"))
        require(data["mode"] == self.mode and data["held"] is held
                and data["release"] == self.release(), "host-mismatch")
        return not data["working"] and data["panels"] == 0

    def check_db(self, db, idle=False):
        sql = "PRAGMA quick_check;PRAGMA foreign_key_check;"
        if idle:
            sql += "SELECT count(*) FROM runs WHERE phase IN ('running','starting');"
        result = run(["/usr/bin/sqlite3", db, sql], "database-check", timeout=60)
        require(result == ("ok\n0" if idle else "ok"), "database-not-ready")

    def pid(self):
        summary = sp.run(["/bin/launchctl", "print", self.service], stdout=sp.PIPE,
                         stderr=sp.DEVNULL, timeout=10, text=True)
        if summary.returncode:
            require(summary.returncode in (3, 113), "launchd-query")
            return None
        require("program = " + str(self.node) + "\n" in summary.stdout, "wrong-launch-agent")
        match = re.search(r"^\s*pid = (\d+)$", summary.stdout, re.M)
        return int(match[1]) if match else 0

    def stop(self, recovery=False):
        pid = self.pid()
        if pid is None:
            require(recovery, "host-not-loaded")
            return
        with contextlib.closing(select.kqueue()) as k:
            if pid:
                event = select.kevent(pid, filter=select.KQ_FILTER_PROC,
                                     flags=select.KQ_EV_ADD | select.KQ_EV_ONESHOT, fflags=select.KQ_NOTE_EXIT)
                k.control([event], 0, 0)
            run(["/bin/launchctl", "bootout", self.service], "host-stop")
            if pid:
                require(k.control(None, 1, 30), "host-exit-timeout")

    def start(self):
        # Wait for the host's existing post-listen log signal. No restart loop.
        with self.server_log.open("ab") as log, contextlib.closing(select.kqueue()) as k:
            event = select.kevent(log.fileno(), filter=select.KQ_FILTER_VNODE,
                                  flags=select.KQ_EV_ADD | select.KQ_EV_ONESHOT, fflags=select.KQ_NOTE_WRITE)
            k.control([event], 0, 0)
            run(["/bin/launchctl", "bootstrap", self.gui, self.plist], "host-start")
            require(k.control(None, 1, 30), "host-readiness-timeout")

    def healthy(self, revision):
        require(self.release().get("revision") == revision and self.idle(held=True), "wrong-release")
        resources = self.app / "Contents/Resources"
        require(read(resources / "release.json") == self.release()
                and digest(resources / "orbit") == digest(self.cli)
                and os.access(self.app / "Contents/MacOS/orbit", os.X_OK), "app-mismatch")
        require(self.request("/") == (self.host / "dist/index.html").read_bytes(), "web-index")
        for item in (self.host / "dist/assets").iterdir():
            if item.suffix in (".css", ".js"):
                require(self.request("/assets/" + item.name) == item.read_bytes(), "web-asset")
        require(json.loads(self.request("/api/state"))["mode"] == self.mode, "state-check")
        self.check_db(self.root / DB[0], idle=True)

    def backup_database(self, backup):
        for name in DB:
            source = self.root / name
            if source.exists():
                shutil.copy2(source, backup / name)
        self.check_db(backup / DB[0], idle=True)

    def restore(self, backup):
        self.stop(recovery=True)
        # Keep each backup intact until its own replacement has been moved back.
        # An interruption can resume at the first still-present item.
        failed = backup / "failed"
        failed.mkdir(exist_ok=True)
        for name, live in self.items:
            old = backup / name
            if old.exists():
                if live.exists():
                    live.rename(failed / name)
                old.rename(live)
        self.check_db(backup / DB[0], idle=True)
        for name in DB:
            current = self.root / name
            if current.exists():
                if not (failed / name).exists():
                    shutil.copy2(current, failed / name)
                current.unlink()
            if (backup / name).exists():
                shutil.copy2(backup / name, current)
        self.start()
        require(json.loads(self.request("/api/state"))["mode"] == self.mode, "rollback-start")

    def recover(self):
        if not self.marker.exists():
            return
        data = read(self.marker)
        require(re.fullmatch(r"rollout-[a-zA-Z0-9_-]+", data["backup"]), "invalid-journal")
        if data["step"] == "switch":
            self.restore(self.backups / data["backup"])
        else:
            require(data["step"] == "drain", "invalid-journal")
            if self.pid() is None:
                self.start()
        self.marker.unlink()

    def apply(self, revision, legacy=False):
        self.preflight()
        if not self.idle(legacy=legacy):
            return "waiting-for-idle"
        require(self.candidate(revision), "candidate-missing")
        backup = Path(tempfile.mkdtemp(prefix="rollout-", dir=self.backups))
        journal = {"step": "drain", "backup": backup.name}
        write(self.marker, journal)
        try:
            if not self.idle(held=True, legacy=legacy):
                self.marker.unlink()
                backup.rmdir()
                return "waiting-for-idle"
            self.stop()
            self.backup_database(backup)
            write(self.marker, {**journal, "step": "switch"})
            for name, live in self.items:
                live.rename(backup / name)
                (self.stage / name).rename(live)
            self.start()
            try:
                self.healthy(revision)
            except Blocked:
                raise
            except Exception:
                raise Blocked("health-check") from None
            # Only now can schedules resume, commands run and clients reload.
            self.marker.unlink()
        except BaseException:
            self.recover()
            raise
        write(backup / "verified.json", {"successor": revision})
        previous = sorted(self.backups.glob("rollout-*/verified.json"), key=lambda x: x.stat().st_mtime_ns)
        for receipt in previous[:-2]:
            shutil.rmtree(receipt.parent)
        return "deployed"

    def build(self, repo, revision):
        require(OID.fullmatch(revision), "invalid-revision")
        require(shutil.disk_usage(self.work).free > 5 * 1024**3, "low-space")
        if self.stage.exists():
            shutil.rmtree(self.stage)
        with tempfile.TemporaryDirectory(prefix="build-", dir=self.work) as tmp:
            root = Path(tmp)
            src, dest = root / "source", root / "candidate"
            src.mkdir()
            dest.mkdir()
            with (root / "source.tar").open("wb") as out:
                git(repo, "archive", "--format=tar", revision, output=out)
            run(["/usr/bin/tar", "-xf", root / "source.tar", "-C", src], "unpack-source")
            pkg = read(src / "package.json")
            require(pkg["name"] == "orbit" and re.fullmatch(r"\d+\.\d+\.\d+", pkg["version"]), "wrong-project")
            release = {"revision": revision, "version": pkg["version"]}
            path = str(self.home / ".local/bin") + ":/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
            env = {"HOME": str(self.home), "TMPDIR": str(root) + "/", "PATH": path,
                   "LANG": "en_US.UTF-8", "CI": "1", "CUA_DRIVER_RS_TELEMETRY_ENABLED": "0"}
            # The build log is private, replaced on every attempt, and never sent to the API.
            with (self.work / "build.log").open("wb") as log:
                def step(reason, *args):
                    log.write(("== " + reason + "\n").encode())
                    log.flush()
                    run(args, reason, cwd=src, env=env, output=log, timeout=360)
                step("install", "npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund", "--prefer-offline")
                # Do not run dependency lifecycle scripts just to install the same Node again.
                pin = "v" + pkg["devDependencies"]["node"]
                if run([self.node, "--version"], "node") == pin:
                    local = src / "node_modules/.bin/node"
                    local.unlink(missing_ok=True)
                    shutil.copy2(self.node, local)
                else:
                    step("node-install", "npm", "rebuild", "node")
                require(run([src / "node_modules/.bin/node", "--version"], "node") == pin, "node-version")
                step("typescript", "npm", "run", "check")
                step("unit", "npm", "test")
                step("updater", "npm", "run", "test:update")
                # AF_UNIX on Darwin limits paths to 103 bytes.
                with tempfile.TemporaryDirectory(dir="/tmp", prefix="orbit-") as short:
                    env["TMPDIR"] = short + "/"
                    step("roam", "npm", "run", "test:roam")
                    env["TMPDIR"] = str(root) + "/"
                step("web", "npm", "run", "build")
                html = src / "dist/index.html"
                text = html.read_text()
                require(text.count("<head>") == 1, "web-template")
                html.write_text(text.replace("<head>", '<head><meta name="orbit-revision" content="' + revision + '">'))
                write(src / "dist/release.json", release)
                step("mac", "npm", "run", "build:mac")
                step("package-tests", "npm", "run", "test:mac")
                bundle = src / ".build/orbit.app"
                info = plistlib.loads((bundle / "Contents/Info.plist").read_bytes())
                resources = bundle / "Contents/Resources"
                require(info["CFBundleIdentifier"] == "local.orbit.workspace"
                        and info["CFBundleShortVersionString"] == release["version"]
                        and read(resources / "release.json") == release, "app-version")
                (dest / "host").mkdir()
                step("unpack-host", "/usr/bin/tar", "-xzf", resources / "host.tgz", "-C", dest / "host")
                for name in ("dist", "server", "shared"):
                    step("verify-" + name, "/usr/bin/diff", "-rq", src / name, dest / "host" / name)
                for name in ("package.json", "package-lock.json", "workspace.ts"):
                    require(digest(src / name) == digest(dest / "host" / name), "source-mismatch")
                shutil.copy2(resources / "orbit", dest / "orbit")
                bundle.rename(dest / "orbit.app")
            write(dest / "ready.json", release)
            dest.rename(self.stage)

    def candidate(self, revision):
        return ((self.stage / "ready.json").is_file() and
                read(self.stage / "ready.json").get("revision") == revision and
                all((self.stage / f).exists() for f, _ in self.items))

    def sync(self, origin):
        self.recover()
        self.preflight()
        revision = self.target = origin.tip()
        current = self.release().get("revision")
        require(current and OID.fullmatch(current), "bootstrap-required")
        retry = self.work / "retry"
        rejected = self.work / "rejected.json"
        if retry.exists():
            retry.unlink()
            rejected.unlink(missing_ok=True)
        if revision == current:
            return "current"
        if rejected.exists() and read(rejected)["revision"] == revision:
            raise Blocked(read(rejected)["reason"])
        repo = origin.fetch(revision, current)
        try:
            if not self.candidate(revision):
                self.report("building")
                self.build(repo, revision)
            require(origin.tip() == revision and git(origin.repo, "rev-parse", MAIN) == revision, "main-moved")
            return self.apply(revision)
        except Blocked as exc:
            if str(exc) not in {"main-moved", "gitea-unavailable", "waiting-for-main", "low-space"}:
                write(rejected, {"revision": revision, "reason": str(exc)})
            raise


def enroll(job, repo):
    # Explicit first enrollment from a clean, integrated local main.
    job.recover()
    job.preflight()
    require(git(repo, "symbolic-ref", "HEAD") == MAIN and
            not git(repo, "status", "--porcelain"), "clean-main-required")
    url = check_url(git(repo, "remote", "get-url", "--all", "origin"))
    require(git(repo, "remote", "get-url", "--push", "--all", "origin") == url, "origin-mismatch")
    revision = job.target = git(repo, "rev-parse", MAIN)
    require(OID.fullmatch(revision), "invalid-main")
    current = job.release().get("revision")
    settings = job.work / "source.json"
    if settings.exists():
        require(same_source(read(settings)["origin"], url), "origin-mismatch")
        if read(settings)["origin"] != url:
            require(git(repo, "ls-remote", "--refs", url, MAIN) == revision + "\t" + MAIN,
                    "main-moved")
    if not current:
        require(read(job.host / "package.json")["version"] == "0.5.0", "unsupported-bootstrap")
        if not job.candidate(revision):
            job.report("building-bootstrap")
            job.build(repo, revision)
        require(revision == git(repo, "rev-parse", MAIN), "main-moved")
        require(job.apply(revision, legacy=True) == "deployed", "waiting-for-idle")
        current = revision
    git(repo, "merge-base", "--is-ancestor", current, revision, reason="divergent-history")
    job.report("enrolled")
    write(settings, {"origin": url, "anchor": current, "repo": str(repo)})
    agent = job.work / "agent.py"
    save(agent, (repo / "mac/deploy.py").read_bytes())
    plist = job.plist.with_name(LABEL + ".plist")
    config = {"Label": LABEL, "ProgramArguments": ["/usr/bin/python3", "-B", str(agent), "run"],
              "WorkingDirectory": str(job.work), "RunAtLoad": True, "StartInterval": 120,
              "ProcessType": "Background", "Umask": 0o077,
              "StandardOutPath": "/dev/null", "StandardErrorPath": "/dev/null"}
    if plist.exists():
        require(plistlib.loads(plist.read_bytes()) == config, "unexpected-update-agent")
    else:
        save(plist, plistlib.dumps(config))
    return plist


def start_agent(job, plist):
    service = job.gui + "/" + LABEL
    check = sp.run(["/bin/launchctl", "print", service], stdout=sp.DEVNULL, stderr=sp.DEVNULL)
    if check.returncode == 0:
        run(["/bin/launchctl", "kickstart", service], "agent-start")
    else:
        run(["/bin/launchctl", "bootstrap", job.gui, plist], "agent-install")


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["enroll", "run", "status", "recover"])
    args = parser.parse_args()
    job = Rollout(Path.home())
    if args.action == "status":
        print(json.dumps(read(job.status) if job.status.exists() else {"status": "not-enrolled"},
                         ensure_ascii=False, indent=2))
        return 0
    try:
        with job.exclusive():
            try:
                if args.action == "enroll":
                    plist = enroll(job, Path(__file__).resolve().parent.parent)
                elif args.action == "recover":
                    job.recover()
                    job.report("recovered")
                else:
                    job.recover()
                    cfg = read(job.work / "source.json")
                    origin = Gitea(job.work / "main.git", check_url(cfg["origin"]), cfg["anchor"],
                                   Path(cfg["repo"]))
                    job.report(job.sync(origin))
            except Exception as exc:
                job.report(str(exc) if isinstance(exc, Blocked) else "update-error")
                raise
        if args.action == "enroll":
            start_agent(job, plist)
        return 0
    except Exception as exc:
        print("orbit:", str(exc) if isinstance(exc, Blocked) else "update-error", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
