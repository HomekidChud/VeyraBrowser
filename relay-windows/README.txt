Veyra Relay for Windows
=======================

Runs the Veyra Relay on this PC from your own internet connection, and starts
it automatically every time you sign in to Windows.

What it does
------------
Veyra Relay lets Veyra fetch pages through your computer's connection instead
of its own. It runs the exact relay script Veyra ships, so streaming, WebSockets
and browser challenge solving work the same as the documented command. This
package adds two things the one-line command does not: it fetches a portable
Node runtime for you, and it starts the relay at sign-in.

Install
-------
1. Extract this ZIP to any folder.
2. Double-click VeyraRelay-Setup.bat.
3. Veyra opens in your browser. The page hands this computer the relay code for
   the session it is on, so there is nothing to copy or paste.
4. That is it. The relay starts now and again at every sign-in.

If the browser does not open, the setup window prints a link you can paste into
any browser on this PC. If you would rather type a code yourself, pass --code
and --secret to the script; the browser is only the easier path.

Python 3 is required for the installer itself. If Python is missing, the setup
window tells you where to get it. Node is downloaded automatically on first
run, so you do not need to install Node yourself.

Updates
-------
You never need to download this ZIP again to stay current. Every start, including
the automatic one at sign-in, checks the Veyra project for a newer relay script
and launcher and replaces the saved copy when one exists, so fixes arrive on
their own. While it runs, the relay also checks for a newer script itself and
reloads into it without dropping your session. If the check fails — because the
computer is offline, for example — the saved copy is used, so the relay still
starts.

Share link
----------
When the relay starts it prints a share link. The setup window shows it, and
it is saved to share-link.txt in the folder below. Open that link on another
computer to run a relay for the same session without copying the code by hand.
To print it again at any time:

    python veyra_relay_windows.py --share

See the relay's current status, including whether a browser was found to solve
site security checks, with:

    python veyra_relay_windows.py --status

If a site such as neal.fun sits behind a Cloudflare "Just a moment" check, or a
Google search asks for a captcha, the relay solves it with a browser on this PC. The status output names the browser
it found. If it says no browser was found, install Chrome or Edge, or set the
VEYRA_RELAY_CHROME environment variable to a browser path.

Where things live
-----------------
Everything is kept in %LOCALAPPDATA%\VeyraRelay:
  config.json             your relay code, secret and server
  veyra-relay.js          the official relay script
  node\...\node.exe       the portable Node runtime
  veyra_relay_windows.py  a private copy used at sign-in
  relay.log               what the relay prints while it runs
  relay.pid               the running relay, so stop/restart can find it
  share-link.txt          the pairing link the relay printed
  VeyraRelay-Stop.cmd     double-click to stop the relay
  VeyraRelay-Restart.cmd  double-click to restart it

--stop deletes config.json, relay.log, relay.pid, share-link.txt and
veyra-relay.js. It keeps node\ and the launcher, so starting again is quick.

No administrator rights are needed and nothing is written to Program Files.
The config file is restricted to your Windows user account.

Stop or restart the relay
-------------------------
Two clickable files are created in the folder below when you install:

    VeyraRelay-Stop.cmd      stop the relay and forget the saved pairing
    VeyraRelay-Restart.cmd   stop the old relay and start a fresh one

From the extracted folder you can do the same with:

    python veyra_relay_windows.py --stop
    python veyra_relay_windows.py --restart

Stop is a clean slate, not just a pause: it ends the relay, then deletes the
saved code, the log and the share link, so nothing from the old run is left
behind. The portable Node runtime is kept, because re-downloading it would only
make the next start slower. The next start (or VeyraRelay-Restart.cmd) pairs
again from your browser, so even after a full wipe there is no code to copy.

Every start downloads the latest relay script, so a fix on the server is picked
up without reinstalling. If you have a new code from Settings, restart with it:

    python veyra_relay_windows.py --restart --code CODE --secret SECRET

Installing again over an old copy stops the previous relay first, so two
relays never run at once.

Stop starting at sign-in
------------------------
Run this from the extracted folder:

    python veyra_relay_windows.py --uninstall

That removes the sign-in entry but leaves a relay that is already running.
Use --stop (or VeyraRelay-Stop.cmd) to end it now. You can also turn the
relay off from Settings -> Veyra VPN in Veyra.

Notes
-----
- The relay keeps working across browser reloads and server restarts while it
  runs. Turning it off in Veyra stops it too.
- Veyra Relay is a paid feature. If your plan does not include it, the relay
  stops and explains why instead of retrying forever.
- Treat your relay code and secret like a password: anyone who has them can
  answer for that session.
