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
    steps: ["Copy the whole relay command from Veyra; it carries a pairing code and a secret.", "Run it on the computer whose connection the site should see, then leave the window open.", "Use the pairing link to set up another computer for the same session. Keep both the code and the secret private — together they act as the relay's key."]
  },
  {
    id: "performance-profiles", title: "Choose a performance profile", section: "performance", link: "Open Performance", time: "0:15",
    description: "Compare profiles and see what the connection test measures.",
    steps: ["Open Settings → Performance and pick Standard, Balanced or Boost.", "Use Tab parking to unload an eligible background page until you reopen it.", "Test connection measures the round trip to Veyra, not game ping or FPS."]
  }
];
