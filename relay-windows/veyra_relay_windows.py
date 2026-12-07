#!/usr/bin/env python3
"""Veyra Relay for Windows.

Runs the official Veyra Relay (veyra-relay.js) on this PC and keeps it running
from the moment you sign in to Windows.

This is a thin launcher, not a second implementation: it fetches the exact
relay script Veyra ships and runs it with Node, so streaming, WebSockets and
browser challenge solving behave the same as the documented relay command. On
first run it downloads a portable Node runtime into your user profile, so you
do not have to install Node yourself.

Usage:
    veyra_relay_windows.py --install        Set up, start, and run at sign-in
    veyra_relay_windows.py --run            Run the relay (used at sign-in)
    veyra_relay_windows.py --status         Show what is installed
    veyra_relay_windows.py --uninstall      Stop starting it at sign-in

The first install asks for the code and secret shown in Veyra under
Settings -> Veyra VPN -> Veyra Relay, unless you pass --code and --secret.

Everything it creates lives in %LOCALAPPDATA%\\VeyraRelay. Nothing is written
to Program Files and no administrator rights are required.
"""

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import zipfile
from pathlib import Path

APP_NAME = "VeyraRelay"
RELAY_SCRIPT_URL = "https://raw.githubusercontent.com/HomekidChud/VeyraServer/main/relay/veyra-relay.js"
NODE_VERSION = "v20.18.1"
NODE_ZIP_URL = f"https://nodejs.org/dist/{NODE_VERSION}/node-{NODE_VERSION}-win-x64.zip"
DEFAULT_SERVER = "https://veyraserver-xscy.onrender.com"
CREDENTIAL = re.compile(r"^[A-Za-z0-9_-]{8,80}$")
CREATE_NO_WINDOW = 0x08000000


def is_windows():
    return os.name == "nt"


def state_dir():
    """Where the runtime, relay script and config live."""
    if is_windows():
        base = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
    else:
        base = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    path = Path(base) / APP_NAME
    path.mkdir(parents=True, exist_ok=True)
    return path


def config_path():
    return state_dir() / "config.json"


def relay_script_path():
    return state_dir() / "veyra-relay.js"


def node_path_file():
    return state_dir() / "node-path.txt"


def log_path():
    return state_dir() / "relay.log"


def startup_dir():
    if not is_windows():
        return None
    appdata = os.environ.get("APPDATA")
    if not appdata:
        return None
    path = Path(appdata) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Startup"
    return path if path.is_dir() else None


def startup_script():
    return startup_dir() / f"{APP_NAME}.cmd" if startup_dir() else None


def load_config():
    path = config_path()
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def save_config(config):
    path = config_path()
    path.write_text(json.dumps(config, indent=2), encoding="utf-8")
    # Best effort: keep the secret readable only by this user.
    if is_windows():
        user = os.environ.get("USERNAME", "")
        if user:
            subprocess.run(
                ["icacls", str(path), "/inheritance:r", "/grant:r", f"{user}:F"],
                capture_output=True,
                creationflags=CREATE_NO_WINDOW,
            )


def valid_credentials(code, secret):
    return bool(code and secret and CREDENTIAL.match(code) and CREDENTIAL.match(secret))


def download(url, destination):
    destination = Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(url, headers={"User-Agent": "VeyraRelay-Windows"})
    with urllib.request.urlopen(request, timeout=120) as response, open(destination, "wb") as handle:
        shutil.copyfileobj(response, handle)
    return destination


def find_in_path(name):
    found = shutil.which(name)
    return Path(found) if found else None


def ensure_node(force=False):
    """Return a path to node.exe, downloading a portable copy if needed."""
    cached = node_path_file()
    if not force and cached.exists():
        candidate = Path(cached.read_text(encoding="utf-8").strip())
        if candidate.exists():
            return candidate
    if not is_windows():
        existing = find_in_path("node")
        if existing:
            return existing
        raise SystemExit("Node.js is required and was not found on PATH.")
    existing = find_in_path("node")
    if existing:
        node_path_file().write_text(str(existing), encoding="utf-8")
        return existing

    print(f"Downloading Node.js {NODE_VERSION} for Windows (first run only)…")
    archive = state_dir() / f"node-{NODE_VERSION}-win-x64.zip"
    download(NODE_ZIP_URL, archive)
    extract_to = state_dir() / "node"
    if extract_to.exists():
        shutil.rmtree(extract_to, ignore_errors=True)
    with zipfile.ZipFile(archive) as bundle:
        bundle.extractall(extract_to)
    archive.unlink(missing_ok=True)
    for candidate in extract_to.rglob("node.exe"):
        node_path_file().write_text(str(candidate), encoding="utf-8")
        return candidate
    raise SystemExit("The Node.js download did not contain node.exe.")


def ensure_relay_script(force=False):
    script = relay_script_path()
    if force or not script.exists() or script.stat().st_size < 1024:
        print("Downloading the Veyra Relay script…")
        temp = script.with_suffix(".tmp")
        download(RELAY_SCRIPT_URL, temp)
        if temp.stat().st_size < 1024:
            temp.unlink(missing_ok=True)
            raise SystemExit("The Veyra Relay script download looked incomplete.")
        temp.replace(script)
    return script


def relay_arguments(node, script, config):
    args = [str(node), str(script), "--code", config["code"], "--secret", config["secret"]]
    server = str(config.get("server") or "").strip()
    if server and server != DEFAULT_SERVER:
        args += ["--server", server]
    return args


def pythonw_executable():
    exe = Path(sys.executable)
    if exe.name.lower() == "python.exe":
        candidate = exe.with_name("pythonw.exe")
        if candidate.exists():
            return candidate
    return exe


def startup_command(script_copy, python_exe):
    return f'@echo off\r\nstart "" "{python_exe}" "{script_copy}" --run\r\n'


def install_autostart(script_copy, python_exe):
    target = startup_script()
    if not target:
        raise SystemExit("Could not find the Windows Startup folder.")
    target.write_text(startup_command(script_copy, python_exe), encoding="utf-8")
    return target


def remove_autostart():
    target = startup_script()
    if target and target.exists():
        target.unlink()
        return True
    return False


def launch_background(node, script, config):
    args = relay_arguments(node, script, config)
    # A fresh log per run so the share link and status we read back belong to
    # the relay that is starting now, not one from a previous sign-in.
    log = open(log_path(), "wb")
    kwargs = {"stdout": log, "stderr": log, "stdin": subprocess.DEVNULL}
    if is_windows():
        kwargs["creationflags"] = CREATE_NO_WINDOW
    process = subprocess.Popen(args, **kwargs)
    log.close()
    return process


def read_relay_output():
    try:
        return log_path().read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def find_share_link():
    """The pairing link the relay prints, e.g. https://server/relay#code=...#secret=..."""
    matches = re.findall(r"share\s+(https?://\S+)", read_relay_output())
    return matches[-1] if matches else ""


def capture_share_link(timeout=25.0):
    """Wait for the relay to print its share link, then save it next to the config."""
    deadline = time.time() + timeout
    while time.time() < deadline:
        link = find_share_link()
        if link:
            try:
                (state_dir() / "share-link.txt").write_text(link + "\n", encoding="utf-8")
            except OSError:
                pass
            return link
        time.sleep(0.5)
    return ""


def show_relay_report(link):
    """Print what the relay said, so a hidden background run is still visible."""
    lines = [line for line in read_relay_output().splitlines() if line.strip()]
    if lines:
        print("Relay output:")
        for line in lines[-12:]:
            print(f"  {line}")
        print()
    if link:
        print("Your share link (open it on another computer to relay for this same session):")
        print(f"  {link}")
        print()
        print("It is also saved in share-link.txt in the VeyraRelay folder.")
    else:
        print("The relay is still starting. Run with --status or --share to read the")
        print("share link once it has printed one.")


def prompt_credentials(config):
    if not config.get("code"):
        config["code"] = input("Relay code (from Settings -> Veyra VPN): ").strip()
    if not config.get("secret"):
        config["secret"] = input("Relay secret: ").strip()
    if not config.get("server"):
        entered = input(f"Server [{DEFAULT_SERVER}]: ").strip()
        config["server"] = entered or DEFAULT_SERVER
    return config


def do_install(args):
    if not is_windows():
        raise SystemExit("This installer is for Windows. On other systems run the relay script with Node.")
    config = load_config()
    if args.code:
        config["code"] = args.code.strip()
    if args.secret:
        config["secret"] = args.secret.strip()
    if args.server:
        config["server"] = args.server.strip()
    config = prompt_credentials(config)
    config.setdefault("server", DEFAULT_SERVER)
    if not valid_credentials(config.get("code"), config.get("secret")):
        raise SystemExit("That code or secret does not look right. Copy the whole command from Veyra and try again.")

    node = ensure_node()
    script = ensure_relay_script(force=True)
    save_config(config)

    # Keep a private copy so the downloaded folder can be deleted afterwards.
    script_copy = state_dir() / "veyra_relay_windows.py"
    shutil.copy2(Path(__file__).resolve(), script_copy)
    autostart = install_autostart(script_copy, pythonw_executable())

    process = launch_background(node, script, config)
    link = capture_share_link()
    print()
    print("Veyra Relay is installed and running.")
    print(f"  Starts automatically at sign-in: {autostart}")
    print(f"  Log file: {log_path()}")
    print(f"  Running process id: {process.pid}")
    print()
    show_relay_report(link)
    print("You can close this window. To stop it, run: --uninstall")


def do_run(args):
    config = load_config()
    if not valid_credentials(config.get("code"), config.get("secret")):
        raise SystemExit("No saved relay credentials. Run the installer again.")
    node = ensure_node()
    script = ensure_relay_script()
    process = launch_background(node, script, config)
    # Record the share link for this run without a console to print it to.
    threading.Thread(target=capture_share_link, args=(30.0,), daemon=True).start()
    # Stay with the child so the relay keeps running for this sign-in session.
    return process.wait()


def do_status(args):
    config = load_config()
    target = startup_script()
    node = node_path_file().read_text(encoding="utf-8").strip() if node_path_file().exists() else ""
    print(f"State folder: {state_dir()}")
    print(f"Credentials saved: {'yes' if valid_credentials(config.get('code'), config.get('secret')) else 'no'}")
    print(f"Relay script: {'present' if relay_script_path().exists() else 'missing'}")
    print(f"Node: {node or 'not provisioned yet'}")
    print(f"Starts at sign-in: {'yes' if target and target.exists() else 'no'}")
    link = find_share_link()
    print(f"Share link: {link or 'not printed yet — is the relay running?'}")


def do_share(args):
    link = find_share_link()
    if not link:
        raise SystemExit("No share link yet. Start the relay first, then run --share again.")
    print(link)


def do_uninstall(args):
    removed = remove_autostart()
    print("Removed the sign-in entry." if removed else "There was no sign-in entry to remove.")
    print("Any relay already running keeps running until you sign out or stop it.")
    print(f"Saved files are still in {state_dir()} — delete that folder to remove everything.")


def main(argv=None):
    parser = argparse.ArgumentParser(description="Veyra Relay for Windows")
    parser.add_argument("--install", action="store_true", help="install, start and run at sign-in")
    parser.add_argument("--run", action="store_true", help="run the relay (used at sign-in)")
    parser.add_argument("--status", action="store_true", help="show what is installed")
    parser.add_argument("--uninstall", action="store_true", help="stop starting at sign-in")
    parser.add_argument("--share", action="store_true", help="print the relay's share link")
    parser.add_argument("--code", default="", help="relay code")
    parser.add_argument("--secret", default="", help="relay secret")
    parser.add_argument("--server", default="", help="Veyra server URL")
    args = parser.parse_args(argv)

    if args.install:
        return do_install(args)
    if args.run:
        return do_run(args)
    if args.status:
        return do_status(args)
    if args.uninstall:
        return do_uninstall(args)
    if args.share:
        return do_share(args)
    parser.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
