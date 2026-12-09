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
    veyra_relay_windows.py --status         Show what is installed and whether it is running
    veyra_relay_windows.py --stop           Stop the relay and delete its saved code and log
    veyra_relay_windows.py --restart        Stop the old relay and start a fresh one
    veyra_relay_windows.py --uninstall      Stop starting it at sign-in

You do not copy the relay code. Setting up or restarting opens Veyra in your
browser, and the page hands this computer the code for the session it is on.
Pass --code and --secret only to skip the browser. --stop deliberately forgets
the saved pairing and clears the log, so the next start pairs again.

Everything it creates lives in %LOCALAPPDATA%\\VeyraRelay. Nothing is written
to Program Files and no administrator rights are required.
"""

import argparse
import http.server
import json
import os
import re
import secrets
import shutil
import signal
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
import zipfile
from pathlib import Path

APP_NAME = "VeyraRelay"
RELAY_SCRIPT_URL = "https://raw.githubusercontent.com/HomekidChud/VeyraServer/main/relay/veyra-relay.js"
# This launcher refreshes itself from here too, so an installed relay keeps up
# with fixes without anyone downloading the zip again.
LAUNCHER_URL = "https://raw.githubusercontent.com/HomekidChud/VeyraBrowser/main/relay-windows/veyra_relay_windows.py"
NODE_VERSION = "v20.18.1"
NODE_ZIP_URL = f"https://nodejs.org/dist/{NODE_VERSION}/node-{NODE_VERSION}-win-x64.zip"
DEFAULT_SERVER = "https://veyraserver-xscy.onrender.com"
# The page that can see this browser's session, and the only origin allowed to
# hand credentials to the local listener.
APP_URL = "https://homekidchud.github.io/VeyraBrowser/web/"
PAGES_ORIGIN = "https://homekidchud.github.io"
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
    """Return the relay script, refreshing it from the project when asked.

    The running relay updates itself, but the copy on disk is what starts at the
    next sign-in, so a copy left over from an older download would keep coming
    back. Refreshing here is what lets an installed relay pick up a newer script
    without downloading the zip again. A failed download keeps the saved copy, so
    starting while offline still works.
    """
    script = relay_script_path()
    if not force and script.exists() and script.stat().st_size >= 1024:
        return script
    print("Downloading the Veyra Relay script…")
    temp = script.with_suffix(".tmp")
    try:
        download(RELAY_SCRIPT_URL, temp)
        text = temp.read_text(encoding="utf-8", errors="replace")
        if len(text) < 1024 or "Veyra Relay" not in text or "function supervise(" not in text:
            raise ValueError("the download was incomplete")
    except Exception as exc:  # noqa: BLE001 - any failure means "keep the old copy"
        temp.unlink(missing_ok=True)
        if script.exists() and script.stat().st_size >= 1024:
            print(f"Could not refresh the relay script ({exc}); using the saved copy.")
            return script
        raise SystemExit("Could not download the Veyra Relay script. Check your connection and run this again.")
    temp.replace(script)
    return script


def refresh_launcher():
    """Replace the saved launcher with the newest one, if it changed.

    The saved copy in %LOCALAPPDATA% is what runs at sign-in, so a launcher fix
    would otherwise only reach people who download the zip again. Returns True
    when a new copy was written, and the caller then runs it instead of itself.
    """
    copy = state_dir() / "veyra_relay_windows.py"
    if not copy.exists():
        return False
    temp = copy.with_suffix(".new")
    try:
        download(LAUNCHER_URL, temp)
        text = temp.read_text(encoding="utf-8", errors="replace")
        if len(text) < 1024 or "Veyra Relay for Windows" not in text or "def ensure_relay_script(" not in text:
            raise ValueError("that was not the launcher")
    except Exception:  # noqa: BLE001 - a failed refresh is not an error at sign-in
        temp.unlink(missing_ok=True)
        return False
    if temp.read_bytes() == copy.read_bytes():
        temp.unlink(missing_ok=True)
        return False
    temp.replace(copy)
    return True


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


def control_script_paths():
    return state_dir() / "VeyraRelay-Stop.cmd", state_dir() / "VeyraRelay-Restart.cmd"


def write_control_scripts(script_copy, python_exe):
    """Clickable ways to stop or restart the relay after the download is gone."""
    stop, restart = control_script_paths()
    stop.write_text(f'@echo off\r\n"{python_exe}" "{script_copy}" --stop\r\npause\r\n', encoding="utf-8")
    restart.write_text(f'@echo off\r\n"{python_exe}" "{script_copy}" --restart\r\npause\r\n', encoding="utf-8")
    return stop, restart


def pid_path():
    return state_dir() / "relay.pid"


def record_pid(pid):
    """Remember which relay this launcher started, so it can be stopped later."""
    try:
        pid_path().write_text(str(int(pid)), encoding="utf-8")
    except OSError:
        pass


def read_pid():
    try:
        text = pid_path().read_text(encoding="utf-8").strip()
        return int(text) if text.isdigit() else None
    except (OSError, ValueError):
        return None


def process_alive(pid):
    """True only while the recorded node relay is still running.

    On Windows the pid is checked against the image name, so a recycled pid
    owned by some other program is not mistaken for the relay and killed.
    """
    try:
        pid = int(pid)
    except (TypeError, ValueError):
        return False
    if pid <= 0:
        return False
    if is_windows():
        try:
            result = subprocess.run(
                ["tasklist", "/FI", f"PID eq {pid}", "/FO", "CSV", "/NH"],
                capture_output=True,
                text=True,
                creationflags=CREATE_NO_WINDOW,
            )
        except OSError:
            return False
        return "node.exe" in (result.stdout or "").lower()
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except OSError:
        return False


def stop_relay():
    """Stop the relay this launcher started. Returns True if one was running.

    Starting a fresh relay means the old one has to go first: two relays on the
    same computer fight over the same identity, and the old one keeps the log and
    share link in a state the new run cannot explain.
    """
    pid = read_pid()
    running = bool(pid and process_alive(pid))
    if running:
        if is_windows():
            # /T reaches the challenge-solver browser the relay may have started.
            subprocess.run(
                ["taskkill", "/PID", str(pid), "/T", "/F"],
                capture_output=True,
                creationflags=CREATE_NO_WINDOW,
            )
        else:
            try:
                os.kill(pid, signal.SIGTERM)
            except OSError:
                pass
        deadline = time.time() + 5.0
        while time.time() < deadline and process_alive(pid):
            time.sleep(0.2)
        if not is_windows() and process_alive(pid):
            try:
                os.kill(pid, signal.SIGKILL)
            except OSError:
                pass
    try:
        pid_path().unlink(missing_ok=True)
    except OSError:
        pass
    return running


def saved_state_files():
    """Everything that describes a pairing or a past run.

    The Node runtime is deliberately not in this list: it is a tool, not saved
    state, and re-downloading it would make the next start slow for no reason.
    """
    return [
        config_path(),
        log_path(),
        pid_path(),
        relay_script_path(),
        state_dir() / "share-link.txt",
    ]


def clear_saved_state():
    """Delete the saved code, log, share link and downloaded relay script."""
    removed = []
    for path in saved_state_files():
        try:
            if path.exists():
                path.unlink()
                removed.append(path.name)
        except OSError:
            pass
    return removed


def pair_with_browser(timeout=240.0):
    """Ask the browser for this session's relay instead of making anyone paste it.

    The listener is bound to 127.0.0.1 on a random port and every request must
    carry a token generated for this launch, so another page cannot feed the
    launcher a code, and nothing is exposed beyond this computer.
    """

    token = secrets.token_urlsafe(24)
    received = {}
    finished = threading.Event()

    class PairHandler(http.server.BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def cors(self):
            origin = self.headers.get("Origin", "")
            if origin == PAGES_ORIGIN:
                self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "content-type")
            # Chrome asks before letting a public page reach a loopback address.
            self.send_header("Access-Control-Allow-Private-Network", "true")

        def reply(self, status, payload=b""):
            self.send_response(status)
            self.cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            if payload:
                self.wfile.write(payload)

        def do_OPTIONS(self):
            self.reply(204)

        def do_POST(self):
            parsed = urllib.parse.urlparse(self.path)
            params = urllib.parse.parse_qs(parsed.query)
            if parsed.path != "/pair" or params.get("token", [""])[0] != token:
                self.reply(403, b'{"ok":false}')
                return
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                length = 0
            if length <= 0 or length > 4096:
                self.reply(400, b'{"ok":false}')
                return
            try:
                body = json.loads(self.rfile.read(length).decode("utf-8"))
            except (ValueError, OSError):
                self.reply(400, b'{"ok":false}')
                return
            if not isinstance(body, dict):
                self.reply(400, b'{"ok":false}')
                return
            code = str(body.get("code") or "").strip()
            secret = str(body.get("secret") or "").strip()
            if not valid_credentials(code, secret):
                self.reply(422, b'{"ok":false}')
                return
            received["code"] = code
            received["secret"] = secret
            self.reply(200, b'{"ok":true}')
            finished.set()

    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), PairHandler)
    except OSError as error:
        print(f"Could not open a local handoff for the browser: {error}")
        return None
    port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"{APP_URL}?veyra-relay-bridge={port}&veyra-relay-token={token}"
    print("Opening Veyra in your browser to get this session's relay automatically…")
    print(f"  If nothing opens, paste this into your browser: {url}")
    try:
        webbrowser.open(url)
    except Exception:
        pass
    deadline = time.time() + timeout
    try:
        while time.time() < deadline and not finished.is_set():
            time.sleep(0.25)
    except KeyboardInterrupt:
        print("\nStopped waiting for the browser.")
        return None
    finally:
        server.shutdown()
        server.server_close()
    if not received:
        print("The browser did not send a relay code in time.")
        return None
    print("Got this session's relay from your browser.")
    return {"code": received["code"], "secret": received["secret"]}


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
    record_pid(process.pid)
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
    if not valid_credentials(config.get("code"), config.get("secret")):
        paired = pair_with_browser()
        if paired:
            config.update(paired)
            print("Paired from your browser — no code to copy.")
        elif sys.stdin is not None and sys.stdin.isatty():
            config = prompt_credentials(config)
    config.setdefault("server", DEFAULT_SERVER)
    if not valid_credentials(config.get("code"), config.get("secret")):
        raise SystemExit(
            "No relay code arrived. Run this again and leave the Veyra tab open, "
            "or pass --code and --secret."
        )

    node = ensure_node()
    script = ensure_relay_script(force=True)
    save_config(config)

    # Keep a private copy so the downloaded folder can be deleted afterwards.
    script_copy = state_dir() / "veyra_relay_windows.py"
    shutil.copy2(Path(__file__).resolve(), script_copy)
    autostart = install_autostart(script_copy, pythonw_executable())
    stop_cmd, restart_cmd = write_control_scripts(script_copy, pythonw_executable())
    # Installing over an older relay must replace it, not leave two running.
    replaced = stop_relay()

    process = launch_background(node, script, config)
    link = capture_share_link()
    print()
    print("Veyra Relay is installed and running.")
    if replaced:
        print("  The previous relay was stopped first.")
    print(f"  Starts automatically at sign-in: {autostart}")
    print(f"  Log file: {log_path()}")
    print(f"  Running process id: {process.pid}")
    print(f"  Stop it: {stop_cmd}")
    print(f"  Restart it: {restart_cmd}")
    print()
    show_relay_report(link)
    print("You can close this window. Use VeyraRelay-Stop.cmd to stop the relay, or")
    print("VeyraRelay-Restart.cmd to stop the old one and start a fresh one.")


def do_stop(args):
    running = stop_relay()
    removed = clear_saved_state()
    print("Stopped the running Veyra Relay." if running else "No Veyra Relay was running.")
    if removed:
        print("Deleted the saved relay state: " + ", ".join(removed) + ".")
    else:
        print("There was no saved relay state to delete.")
    print("The saved code, log and share link are gone, so nothing pairs with Veyra")
    print("until this PC is paired again — starting it will ask your browser for a")
    print("fresh code, so there is still nothing to copy.")
    print("It still starts at sign-in; run --uninstall to turn that off too.")
    return 0


def do_restart(args):
    config = load_config()
    if args.code:
        config["code"] = args.code.strip()
    if args.secret:
        config["secret"] = args.secret.strip()
    if args.server:
        config["server"] = args.server.strip()
    config.setdefault("server", DEFAULT_SERVER)
    # A stop clears the saved pairing, so a restart after one pairs again from
    # the browser. Do that before stopping, so a refused handoff leaves the
    # existing relay alone instead of taking it down for nothing.
    if not valid_credentials(config.get("code"), config.get("secret")):
        paired = pair_with_browser()
        if not paired:
            raise SystemExit(
                "No saved relay code and the browser did not send one. Run the "
                "installer again, or pass --code and --secret."
            )
        config.update(paired)
        print("Paired from your browser — no code to copy.")
    save_config(config)
    # Stop the old relay before starting a new one, so the new run owns the log
    # and share link and two relays never share the same identity.
    stop_relay()
    node = ensure_node()
    # A restart refreshes the script too, so a fix on the server is picked up.
    script = ensure_relay_script(force=True)
    process = launch_background(node, script, config)
    link = capture_share_link()
    print()
    print("Veyra Relay was restarted with a fresh process.")
    print(f"  Running process id: {process.pid}")
    print(f"  Log file: {log_path()}")
    print()
    show_relay_report(link)
    return 0


def do_run(args):
    config = load_config()
    if not valid_credentials(config.get("code"), config.get("secret")):
        # Sign-in has no console to read and no browser to ask: after a --stop
        # there is deliberately nothing saved, so stay quiet until paired again.
        return 0
    # A newer launcher may exist; run it so its logic, not this copy's, drives
    # the sign-in start. Then refresh the relay script itself.
    if refresh_launcher():
        print("Updated the Veyra Relay launcher — continuing with the new version.")
        try:
            subprocess.Popen(
                [str(pythonw_executable()), str(state_dir() / "veyra_relay_windows.py"), "--run"],
                creationflags=CREATE_NO_WINDOW if is_windows() else 0,
                close_fds=True,
            )
            return 0
        except OSError as exc:
            print(f"Could not restart with the new launcher ({exc}); carrying on with this one.")
    node = ensure_node()
    script = ensure_relay_script(force=True)
    # At sign-in a relay from a previous session may still be alive; replace it
    # rather than starting a second one against the same identity.
    stop_relay()
    process = launch_background(node, script, config)
    # Record the share link for this run without a console to print it to.
    threading.Thread(target=capture_share_link, args=(30.0,), daemon=True).start()
    # Stay with the child so the relay keeps running for this sign-in session.
    code = process.wait()
    if read_pid() == process.pid:
        try:
            pid_path().unlink(missing_ok=True)
        except OSError:
            pass
    return code


def do_status(args):
    config = load_config()
    target = startup_script()
    node = node_path_file().read_text(encoding="utf-8").strip() if node_path_file().exists() else ""
    pid = read_pid()
    running = bool(pid and process_alive(pid))
    print(f"State folder: {state_dir()}")
    print(f"Credentials saved: {'yes' if valid_credentials(config.get('code'), config.get('secret')) else 'no'}")
    print(f"Relay script: {'present' if relay_script_path().exists() else 'missing'}")
    print(f"Node: {node or 'not provisioned yet'}")
    print(f"Starts at sign-in: {'yes' if target and target.exists() else 'no'}")
    print(f"Running now: {'yes (pid ' + str(pid) + ')' if running else 'no'}")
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
    print("Any relay already running keeps running; run --stop to stop it now.")
    print(f"Saved files are still in {state_dir()} — delete that folder to remove everything.")


def main(argv=None):
    parser = argparse.ArgumentParser(description="Veyra Relay for Windows")
    parser.add_argument("--install", action="store_true", help="install, start and run at sign-in")
    parser.add_argument("--run", action="store_true", help="run the relay (used at sign-in)")
    parser.add_argument("--status", action="store_true", help="show what is installed")
    parser.add_argument("--stop", action="store_true", help="stop the relay that is running now")
    parser.add_argument("--restart", action="store_true", help="stop the old relay and start a fresh one")
    parser.add_argument("--uninstall", action="store_true", help="stop starting at sign-in")
    parser.add_argument("--share", action="store_true", help="print the relay's share link")
    parser.add_argument("--code", default="", help="relay code")
    parser.add_argument("--secret", default="", help="relay secret")
    parser.add_argument("--server", default="", help="Veyra server URL")
    args = parser.parse_args(argv)

    if args.install:
        return do_install(args)
    if args.restart:
        return do_restart(args)
    if args.stop:
        return do_stop(args)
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
