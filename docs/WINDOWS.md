# PAI - Windows Platform Documentation

## Target Platform: Windows Desktop (Phase 1)

PAI is initially built for Windows desktop. Mobile support (Android/iOS) is a future phase and is not pretended to work.

### Supported Windows Versions

- **Windows 10** (version 1809 or later recommended)
- **Windows 11** (all versions)
- PAI should not claim support for older Windows versions (Windows 7, 8.1) unless tested and verified.

### Required User-Granted Permissions

For PAI to perform computer-control actions, the user must grant the following permissions via Windows Settings:

1. **Microphone Access**
   - Path: Settings → Privacy & security → Microphone → "Allow apps to access your microphone"
   - PAI must check this status and show: "Microphone: ✓ Ready" or "Microphone: Permission required"
   - Without this, voice input is disabled

2. **Camera / Screen Capture**
   - Path: Settings → Privacy & security → Camera
   - Note: PAI uses screen capture (not camera), but Windows may block screen capture without this permission
   - PAI must show: "Screen: ✓ Ready" or "Screen: Permission required"

3. **Accessibility / Control Other Apps**
   - Path: Settings → Accessibility → "Control other apps" or "Turn on numeric keypad input"
   - Alternative path: Settings → Privacy & security → Accessibility → "Allow apps to access desktop"
   - This permission is required for mouse and keyboard automation
   - PAI must check this and show: "Control: ✓ Ready" or "Control: Permission required"
   - Without this, computer-control actions will fail

4. **Clipboard Access** (optional, where supported)
   - Path: Settings → Privacy & security → Clipboard
   - PAI can read/write clipboard where permitted

### How to Grant Permissions

#### For Microphone:
1. Open Windows Settings (Win + I)
2. Go to Privacy & security → Microphone
3. Turn on "Allow apps to access your microphone"
4. Ensure PAI is set to "On" (if listed)
5. Restart PAI

#### For Accessibility/Control:
1. Open Windows Settings (Win + I)
2. Go to Accessibility → "Control other apps"
3. Turn on "Allow apps to control your desktop"
   - Or: Privacy & security → Accessibility → Turn on "Allow apps to access desktop"
4. Restart PAI

#### For Screen Capture:
1. Open Windows Settings (Win + I)
2. Go to Privacy & security → Camera
3. Turn on "Allow apps to access your camera"
   - Note: This permission also covers screen capture in Windows 10/11
4. Restart PAI

### Windows Automation Technologies (Minimum Reliable Stack)

PAI uses the following technologies for local computer control, in order of preference:

1. **Windows UI Automation** (primary)
   - Native Windows accessibility API
   - Allows controlled interaction with UI elements
   - Supports: finding elements, clicking, reading text, getting coordinates
   - Limitations: Requires accessible UI elements; some older apps may not be fully supported

2. **pywinauto** (if Python-based components are used)
   - Wrapper around Windows UI Automation
   - Supports: launching apps, finding windows, clicking buttons, typing in controls
   - Limitations: Requires .NET framework or Windows 10+ with proper settings

3. **pynput** (mouse and keyboard control)
   - Cross-platform library for controlling input devices
   - Supports: moving mouse, clicking, pressing keys, hotkeys
   - Limitations: Screen-coordinate-based; may not work with all apps or window managers
   - Must be used with accessibility permissions enabled

4. **pyautogui** (screen-coordinate-based actions)
   - Screenshot-based mouse/keyboard control
   - Supports: moving mouse to (x,y), clicking, typing, pressing keys
   - Limitations: Coordinate-dependent; may not work correctly on all resolutions or DPI settings
   - Only used as fallback when UI automation is not sufficient

5. **Windows native APIs**
   - For specific tasks: opening applications (`ShellExecute`), etc.
   - Used for: launching apps, handling file associations

### Unsupported Automation (mandatory disclaimer)

PAI does NOT support and explicitly disclaims:

- **Unrestricted Windows control** - PAI only performs allowlisted actions
- **Arbitrary command execution** - No PowerShell, CMD, Python, or arbitrary terminal commands
- **Filesystem browsing** beyond allowlisted operations
- **Administrative actions** without proper confirmation
- **Disabling/enabling security software** - explicitly forbidden
- **Formatting drives** - explicitly forbidden
- **Changing system security settings** - explicitly forbidden
- **Installing software** beyond launching known installers
- **Changing passwords** - explicitly forbidden
- **Shutting down/restarting the system** - requires explicit user confirmation and is a high-confirmation action

### Screen Resolution Considerations

- PAI is designed for common resolutions: 1920x1080, 1366x768, 1536x864
- Coordinate-based actions assume the primary monitor
- Different DPI scaling may affect coordinate accuracy
- PAI should detect screen resolution on startup and adjust behavior

### Application Launch

PAI can launch the following applications (and equivalents):
- Chrome / Edge / Firefox
- Notepad
- Calculator
- File Explorer
- Settings
- Any application via `ShellExecute` with the application name

Application launching uses `ShellExecute` with the app name, which respects the user's default associations. PAI does not hard-code full paths.

### Permission Check on Startup

When PAI starts, it must:

1. Check microphone permission status and show
2. Check accessibility/control permission status and show
3. Check screen capture permission status and show
4. Display actual results:
   ```
   Gemini             ✓ Connected / ✗ Not Connected
   Microphone         ✓ Ready / ✗ Permission required
   Screen             ✓ Ready / ✗ Permission required
   Computer Control   ✓ Ready / ✗ Permission required
   ```
5. If any required permission is missing, show instructions to the user
6. Do not pretend capabilities are available if permissions are missing

### Troubleshooting Common Permission Issues

| Issue | Solution |
|---|---|
| "Microphone: Permission required" | Go to Settings → Privacy & security → Microphone → Allow |
| "Control: Permission required" | Go to Settings → Accessibility → Control other apps → Allow |
| "Screen: Permission required" | Go to Settings → Privacy & security → Camera → Allow |
| "Actions have no effect" | Ensure all three permissions are granted; restart PAI |
| "Coordinates are wrong" | Check DPI scaling; restart PAI after resolution change |

### Permission Memory

- PAI remembers the permission state from the current session
- If the user grants permissions, PAI shows "✓ Ready" for the session duration
- If the user revokes permissions (via Windows), PAI detects this on the next check and shows "Permission required"
- The user can toggle permissions at any time via the Settings screen
