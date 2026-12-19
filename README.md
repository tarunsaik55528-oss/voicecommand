# PAI - Personal AI

**Your AI. Your Device. Your Control.**

PAI is a personal AI assistant that runs locally on your Windows device. You provide your own Gemini API key, and all AI processing happens using your key. The local PAI application executes computer-control actions on your machine.

## Features

- **Voice-first interaction**: Speak naturally to PAI using browser-native speech recognition
- **Gemini-powered understanding**: Your own Gemini API key powers all AI decision-making
- **Local computer control**: PAI executes actions directly on your Windows desktop
- **Strict security model**: No arbitrary command execution; all actions are validated against a strict allowlist
- **Emergency STOP**: Always-available immediate cancellation via button or Esc key
- **Dangerous action confirmation**: High-impact actions require explicit user approval

## What PAI Can Do

| Action | Description |
|--------|-------------|
| `open_application` | Open applications like Chrome, Notepad, Calculator |
| `click` | Click at screen coordinates (left/right button) |
| `type_text` | Type text into the active window |
| `press_key` | Press a single key |
| `hotkey` | Press keyboard shortcuts (e.g., Ctrl+L) |
| `scroll` | Scroll up/down |
| `move_mouse` | Move mouse to coordinates |
| `take_screenshot` | Capture screen for Gemini observation |
| `read_clipboard` / `write_clipboard` | Clipboard operations |

## Installation

### Prerequisites

- **Windows 10** (version 1809+) or **Windows 11**
- **Node.js 20.x** or later
- **Google Gemini API key** (get one at [aistudio.google.com](https://aistudio.google.com))

### Development Setup

1. **Clone the repository**
   ```bash
   git clone https://github.com/tarunsaik55528-oss/pai.git
   cd pai
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Start the application**
   ```bash
   npm start
   ```

4. **Configure your Gemini API key**
   - Click the Settings (⚙) button
   - Enter your Gemini API key
   - Click "Test Connection"
   - Close Settings

## Usage

### Voice Commands

1. Click the microphone button or press `Alt+Space`
2. Speak your command naturally:
   - "Open Notepad"
   - "Open Chrome and search for VTU results"
   - "Type Hello World"
3. PAI will process your request via Gemini and execute the appropriate actions

### Emergency STOP

- Click the red **STOP** button, or
- Press the `Esc` key

This immediately cancels all pending actions and returns PAI to IDLE state.

## Security Model

### What PAI Does

- Uses your own Gemini API key (never shared with anyone)
- Executes only allowlisted computer-control actions
- Validates every action before execution
- Requires confirmation for dangerous actions

### What PAI Does NOT Do

- ❌ Execute arbitrary shell/PowerShell/CMD commands
- ❌ Run arbitrary Python code
- ❌ Send your API key to any external service
- ❌ Store screenshots permanently (unless you enable it)
- ❌ Execute high-impact actions without confirmation

### Dangerous Actions Requiring Confirmation

- Deleting files
- Emptying recycle bin
- Sending emails/messages
- Making purchases
- Installing software
- Changing security settings
- Changing passwords
- Formatting drives
- Shutting down/restarting the system

## Windows Permissions Required

PAI requires the following Windows permissions:

1. **Microphone**: Settings → Privacy & security → Microphone → Allow
2. **Screen capture**: Settings → Privacy & security → Camera → Allow
3. **Accessibility/Control**: Settings → Accessibility → Control other apps → Allow

PAI shows permission status on the main screen:
- ✓ Ready = Permission granted
- Permission required = Check Windows settings

## Architecture

```
User
  ↓
PAI UI (Electron desktop app)
  ↓
Voice Input (SpeechRecognition)
  ↓
Gemini API (your API key)
  ↓
Structured action (JSON)
  ↓
Safety validator
  ↓
Local computer controller
  ↓
Windows desktop
  ↓
Screen observation
  ↓
Gemini continues
  ↓
PAI responds
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for full details.

## Technology Stack

- **Desktop framework**: Electron 32
- **Language**: JavaScript (ES2022+)
- **AI provider**: Google Gemini (`@google/generative-ai`)
- **Model**: `gemini-1.5-flash` (recommended for computer use)
- **Windows automation**: Windows native APIs (ShellExecute, etc.)

## Documentation

- [Architecture](docs/ARCHITECTURE.md) - Full system architecture
- [Gemini API](docs/GEMINI.md) - Current Gemini API documentation
- [Security](docs/SECURITY.md) - Security model and API key handling
- [Windows](docs/WINDOWS.md) - Windows permissions and automation
- [Testing](docs/TESTING.md) - Test requirements and manual test procedures

## Limitations

- **Screen resolution dependent**: Works best at 1920x1080, 1366x768
- **Application-specific**: Some applications may not be fully supported
- **Voice recognition**: Optimized for English (en-US)
- **Network required**: Gemini API calls require internet connection
- **June 19, 2026**: Standard API keys will be rejected after this date; use auth keys

## Roadmap

- [ ] Full computer-control engine implementation
- [ ] Windows native automation (pywinauto integration)
- [ ] Screenshot observation loop
- [ ] Settings persistence (OS secure storage)
- [ ] Installer (Electron Builder)
- [ ] Public website (product info + download)

## License

MIT

## Disclaimer

PAI is an independent application that uses the Google Gemini API. PAI is not affiliated with or endorsed by Google.
