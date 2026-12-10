export const GUIDES = [
  {
    id: "welcome-to-settings", title: "Welcome to Settings", section: "appearance", link: "Open Appearance", time: "0:15",
    description: "Find a control, pin a section and change how Settings looks.",
    steps: ["Use Search settings to find a control, such as Wallpaper fit.", "Select a star in the directory to pin a section.", "Open Appearance → Layout to change spacing, panel contrast or the overview layout."]
  },
  {
    id: "keyboard-shortcuts", title: "Make a shortcut yours", section: "shortcuts", link: "Open Keyboard shortcuts", time: "0:15",
    description: "Find a command, record a key combination and save it.",
    steps: ["Find a command in Keyboard shortcuts.", "Select Edit and press a combination on the recording button.", "Save it. Use Clear all to disable that command’s shortcuts, or Restore defaults to undo changes."]
  },
  {
    id: "veyra-relay-tutorial", title: "Run Veyra Relay on your computer", section: "vpn", link: "Open Veyra VPN", time: "0:33",
    description: "Pair a second computer so sites that refuse Veyra's address are fetched from your own connection.",
    steps: ["Open Settings → Veyra VPN → Veyra Relay. On Windows, press Download installer: the app pairs once, starts with Windows, and updates itself. Anywhere else, press Copy command — the line already carries the relay's code and secret, and Copy for Android (Termux) works on a phone.", "Run it on the machine whose connection the site should see, then leave the window open. There is no session limit: it keeps working while the program runs and stops the moment you stop it.", "Sign in for a permanent relay, or use the pairing link to set up another computer. Press Turn off relay, or revoke it in Settings, to end it early. Keep both the code and the secret private — together they act as the relay's key."]
  },
  {
    id: "video-playback-recovery", title: "Play video on streaming sites", section: "performance", link: "Open Performance", time: "0:20",
    description: "What Veyra changed so a player keeps going after an ad, and what to try if one still stalls.",
    steps: ["When a site's player receives an expired media signature, Veyra now re-issues one from the same page instead of letting playback fail.", "Let a pre-roll ad finish, then press play once; a click during the ad follows the advertiser instead of the video.", "If a player stays on a spinner, reload the tab once so the page and its media share a fresh session token."]
  },
  {
    id: "performance-profiles", title: "Choose a performance profile", section: "performance", link: "Open Performance", time: "0:15",
    description: "Compare profiles and see what the connection test measures.",
    steps: ["Open Settings → Performance and pick Standard, Balanced or Boost.", "Use Tab parking to unload an eligible background page until you reopen it.", "Test connection measures the round trip to Veyra, not game ping or FPS."]
  }
];
