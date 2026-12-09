import hashlib
import json
import os
import plistlib
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
from certificate import issue


def install():
    os.umask(0o077)
    home = Path.home()
    root = home / "Library/Application Support/Rep Club"
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    settings = root / "settings.json"
    host = subprocess.check_output(["scutil", "--get", "LocalHostName"], text=True).strip().lower() + ".local"
    config = {"host": host, "port": 8743, "subnet": "192.168.18."}
    if settings.exists():
        config = json.loads(settings.read_text())
        if config["host"] != host:
            sys.exit("Mac name changed. Keep the original Mac name for existing Home Screen installations.")
    else:
        settings.write_text(json.dumps(config))

    issue(root / "TLS", host)
    source = Path(__file__).resolve().parents[1]
    node = shutil.which("node")
    if not node:
        sys.exit("Node.js 22 or later is required.")
    label = "local.repclub.backup"
    domain = "gui/" + str(os.getuid())
    agents = home / "Library/LaunchAgents"
    agents.mkdir(exist_ok=True)
    agent = agents / (label + ".plist")
    files = [source / "package.json", *sorted((source / "mac").glob("*.mjs")),
             *sorted(f for f in (source / "dist").rglob("*") if f.is_file() and not f.name.startswith("."))]
    digest = hashlib.sha256()
    for file in files:
        digest.update(str(file.relative_to(source)).encode())
        digest.update(file.read_bytes())

    releases = root / "Releases"
    releases.mkdir(exist_ok=True)
    release = releases / digest.hexdigest()[:16]
    if not release.exists():
        with tempfile.TemporaryDirectory(dir=root) as name:
            stage = Path(name)
            for file in files:
                destination = stage / file.relative_to(source)
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(file, destination)
            stage.rename(release)

    link = root / "Current"
    prior = link.resolve() if link.exists() else None
    if prior and prior != release:
        (root / "Previous").unlink(missing_ok=True)
        (root / "Previous").symlink_to(prior)
    temporary = root / "Next"
    temporary.unlink(missing_ok=True)
    temporary.symlink_to(release)
    temporary.replace(link)
    config_file = {
        "Label": label,
        "ProgramArguments": [node, str(link / "mac/start.mjs")],
        "RunAtLoad": True, "KeepAlive": True,
        "ThrottleInterval": 15,
        "StandardErrorPath": str(root / "service.log"),
        "ProcessType": "Background"
    }
    agent.write_bytes(plistlib.dumps(config_file))
    loaded = subprocess.run(["launchctl", "print", domain + "/" + label], capture_output=True)
    if loaded.returncode == 0:
        subprocess.run(["launchctl", "kickstart", "-k", domain + "/" + label], check=True)
    else:
        subprocess.run(["launchctl", "bootstrap", domain, str(agent)], check=True)
    print(f"Rep Club is starting at https://{host}:{config['port']}/")
    print(f"Local snapshots: {root / 'Backups'}")


if __name__ == "__main__":
    install()
