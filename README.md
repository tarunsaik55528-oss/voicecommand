# VoicePilot - AI Windows Desktop Control

## What is VoicePilot?

VoicePilot is a complete, production-ready system that allows you to control your entire Windows laptop using natural voice commands through a small floating AI assistant. Unlike other voice assistants, VoicePilot actually performs real computer actions - it opens applications, types text, searches the web, manages files, and more.

## Architecture

```
                USER
                 │
                 ↓
          VoicePilot Website (Vercel)
                 │
                 ↓
            Voice Input
                 │
                 ↓
          Voice → Text (Browser SpeechRecognition)
                 │
                 ↓
            Backend (Node.js + Anthropic Claude API)
                 │
                 ↓
          Claude 3.5 Sonnet (Computer Use)
                 │
                 ↓
      Secure WebSocket Communication
                 │
                 ↓
      Windows Desktop Agent (Python + pynput + MSS)
                 │
      ┌──────────┼──────────┼──────────┐
      ↓          ↓          ↓          ↓
   Screen     Keyboard    Mouse      Window
      │          │          │          │
      └──────────┼──────────┼──────────┘
                 ↓
          WINDOWS LAPTOP
```

**Key Principle**: The web application never directly controls Windows. The local desktop agent performs all desktop interaction, ensuring security and reliability.

## Features

### Core Functionality
- **Natural voice commands**: "Open Chrome", "Search for VTU CSE syllabus", "Type Hello World"
- **Multi-step task execution**: Complex commands like "Open Chrome, search for VTU CSE syllabus, open the first PDF, and download it to my College folder"
- **Application control**: Open Chrome, Edge, Firefox, VS Code, Notepad, Calculator, File Explorer, Word, PowerPoint, Excel, Photoshop
- **Mouse and keyboard control**: Click, double-click, right-click, drag, type, hotkeys
- **Screen capture**: Take screenshots and send to Claude for analysis
- **Clipboard operations**: Read and write clipboard content

### Safety & Security
- **Confirmation-required actions**: Send email, delete files, purchase, payment, submit forms, post publicly
- **Emergency STOP**: Immediately stop pending actions with the STOP button
- **Secure pairing**: User signs in, generates pairing code, agent displays code, user confirms
- **API key protection**: Claude API key remains server-side, never exposed to browser or Windows client
- **Safety layer**: All high-impact operations require explicit user approval

### User Interface
- **Floating microphone widget**: Always accessible, draggable, minimizable
- **Expanded assistant panel**: Full-featured view with transcript, AI status, action timeline
- **Dark modern AI interface**: Glassmorphism design, smooth animations
- **Connection status**: "Computer Connected" / "Computer Disconnected"
- **Real-time task progress**: Step-by-step execution visualization

### States
- IDLE - Waiting for command
- LISTENING - Microphone active
- THINKING - Claude processing
- EXECUTING - Actions being performed
- WAITING_FOR_CONFIRMATION - User approval needed
- COMPLETED - Task finished
- ERROR - Something went wrong
- DISCONNECTED - Agent not connected

## Installation

### Prerequisites

- **Node.js**: v18 or higher
- **Python**: 3.11 or higher
- **Windows**: 10 or 11
- **Google Chrome** or Microsoft Edge (for web interface)

### Web Application Setup

1. **Clone the repository**
   ```bash
   git clone https://github.com/your-username/voicepilot.git
   cd voicepilot
   ```

2. **Install dependencies**
   ```bash
   npm install
   # Or: pnpm install
   ```

3. **Configure environment variables**
   ```bash
   cp .env.example .env
   # Edit .env with your values
   # Required: ANTHROPIC_API_KEY
   ```

4. **Start the development server**
   ```bash
   npm run dev
   # or: pnpm dev
   # Frontend: http://localhost:3000
   # Backend API: http://localhost:3001
   ```

### Desktop Agent Setup

1. **Navigate to the desktop agent directory**
   ```bash
   cd voicepilot/desktop-agent
   ```

2. **Install Python dependencies**
   ```bash
   pip install -r requirements.txt
   ```

3. **Start the agent**
   ```bash
   python agent.py
   # Or: python agent.py --agent-id "my-agent" --backend "http://localhost:3001"
   ```

4. **Pair the agent with the website**
   - The desktop agent will display a pairing code
   - On the VoicePilot website, go to the pairing section
   - Enter the pairing code to authenticate
   - Status changes to "Computer Connected"

### Claude API Setup

1. **Get an Anthropic API key**
   - Sign up at: https://console.anthropic.com/
   - Generate a new API key
   - Add to your `.env` file: `ANTHROPIC_API_KEY=your_key_here`

2. **Enable Computer Use**
   - Ensure your Anthropic plan includes Computer Use capability
   - The default model `claude-3-5-sonnet-20240620` supports computer use

## Usage

### Basic Commands

| Command | Action |
|---------|--------|
| "Open Chrome" | Opens Google Chrome |
| "Open Notepad and type Hello World" | Opens Notepad and types the text |
| "Open Chrome and search for VTU CSE syllabus" | Opens Chrome and performs Google search |
| "Open File Explorer and create a folder called College Projects" | Opens File Explorer and creates folder |
| "Open Gmail and draft an email saying I will submit the assignment tomorrow" | Opens Gmail and prepares draft |

### Multi-Step Tasks

> "Open Chrome, search for VTU CSE syllabus, open the first PDF, and download it to my College folder."

The system will:
1. Open Chrome
2. Navigate to Google Search
3. Search for "VTU CSE syllabus"
4. Identify the first relevant PDF result
5. Open the PDF
6. Download the file
7. Locate the downloaded file
8. Move it to the "College" folder
9. Verify completion
10. Report results

### Emergency STOP

- Click the red "STOP" button in the interface
- Or press the Escape key on your keyboard
- Immediately stops all pending actions
- Returns system to IDLE state

## Project Structure

```
voicepilot/
├── apps/
│   ├── web/          # Next.js web application
│   │   ├── app/      # Next.js app router
│   │   ├── components/ # React components
│   │   ├── api/      # API routes
│   │   ├── styles/   # Tailwind CSS configuration
│   │   └── ...
│   └── server/       # Node.js backend server
│       ├── index.js  # Main server file
│       ├── package.json
│       └── ...
├── desktop-agent/    # Python Windows desktop agent
│   ├── agent.py      # Main agent script
│   ├── requirements.txt
│   └── ...
├── packages/
│   ├── shared/       # Shared types and utilities
│   │   └── package.json
│   └── protocol/     # Protocol definitions
│       └── package.json
├── .env.example      # Environment variable examples
├── .gitignore        # Git ignore rules
├── package.json        # Root package.json (workspace)
├── pnpm-workspace.yaml
├── README.md
├── LICENSE
└── vercel.json       # Vercel deployment config
```

## Technology Stack

### Frontend
- **Next.js 16** with App Router
- **React 19**
- **TypeScript**
- **Tailwind CSS 4** with glassmorphism design
- **Socket.io-client** for real-time communication
- **Web Speech API** for voice recognition

### Backend
- **Node.js** with Express
- **Socket.io** for WebSocket communication
- **Anthropic SDK** for Claude API integration
- **UUID** for session management

### Desktop Agent
- **Python 3.11+**
- **pynput** for mouse and keyboard control
- **MSS / win32gui** for screen capture (Windows API)
- **WebSocket** for backend communication
- **Standard library** for file operations

## Security

### Claude API Key Protection
The Anthropic API key is **never** exposed to the browser or the Windows client. It remains on the server-side backend.

### Secure Pairing Flow
1. User signs into VoicePilot website
2. Website generates a short-lived pairing code (expires in 5 minutes)
3. Desktop agent displays the pairing code request
4. User enters the code on the website
5. Backend validates the pairing and creates a secure agent identity
6. Agent connects using the authenticated identity
7. Website shows "Computer Connected" indicator

### Actions Requiring Confirmation
The following operations always require explicit user approval:
- Send email
- Delete files or permanent deletion
- Purchase/payment transactions
- Submit forms posted publicly
- Post messages publicly
- Change passwords
- Install software
- Change security settings
- Execute arbitrary shell commands

### Emergency Stop
- Priority over all normal actions
- Immediately cancels pending operations
- Returns system to IDLE state
- Visible red STOP button in the interface

## Deployment

### Vercel Deployment

1. **Push to GitHub**
   ```bash
   git push origin main
   ```

2. **Deploy to Vercel**
   - Go to https://vercel.com
   - Import your GitHub repository
   - Set environment variables in Vercel dashboard:
     - `ANTHROPIC_API_KEY`
     - `NEXT_PUBLIC_API_URL`
     - `NEXT_PUBLIC_AGENT_URL`
   - Click "Deploy"

3. **Configure the desktop agent**
   - Update `AGENT_BASE_URL` in the desktop agent to point to your Vercel deployment
   - Or set the environment variable: `ANTHROPIC_BASE_URL=https://your-vercel-url.vercel.app`

### Production Checklist
- [ ] ANTHROPIC_API_KEY set in environment
- [ ] .env file in .gitignore (verified)
- [ ] Pairing code flow tested
- [ ] Emergency STOP tested
- [ ] All browser microphone permissions verified
- [ ] Screen capture works on target Windows version
- [ ] Application launching tested for common apps
- [ ] Confirmation dialogs verified
- [ ] Network timeout handling tested
- [ ] Reconnection behavior verified

## Testing

### Unit Tests
The project includes unit tests for:
- Command validation logic
- API route handlers
- Pairing code generation
- Safety confirmation flow

Run tests:
```bash
npm test
# or: pnpm test
```

### Manual Integration Tests

1. **Open Notepad**
   - Command: "Open Notepad"
   - Verify: Notepad window opens

2. **Type text**
   - Command: "Type hello world"
   - Verify: "hello world" appears in Notepad

3. **Open Chrome**
   - Command: "Open Chrome"
   - Verify: Chrome launches

4. **Navigate to URL**
   - Command: "Open Chrome and go to example.com"
   - Verify: Chrome navigates to the URL

5. **Google Search**
   - Command: "Search for voice pilot"
   - Verify: Google search results page loads

6. **File Management**
   - Command: "Create folder called TestFolder"
   - Verify: Folder created in current directory

7. **Multi-step task**
   - Command: "Open Chrome and search for voice pilot"
   - Verify: Chrome opens and search executes

8. **Stop a running task**
   - Start a multi-step task
   - Click STOP button
   - Verify: Task cancels, system returns to IDLE

9. **Confirmation-required action**
   - Command: "Send email"
   - Verify: Confirmation dialog appears
   - User must approve/reject

10. **Emergency STOP**
    - Start any task
    - Press ESC key
    - Verify: All actions stop immediately

## Limitations

- **Screen resolution dependent**: System works best at common resolutions (1920x1080, 1366x768)
- **Application-specific**: Some applications may not be supported based on window structure
- **Network latency**: Multi-step tasks depend on network speed between agent and backend
- **OCR not included**: Image text recognition would require additional setup
- **No persistent memory**: Each task starts fresh (state not saved between sessions)
- **Voice recognition language**: Optimized for English (en-US), other languages may have reduced accuracy

## Troubleshooting

### Common Issues

1. **"Computer Disconnected"**
   - Check that the desktop agent is running
   - Verify network connectivity
   - Re-run the pairing flow
   - Check firewall settings

2. **Microphone not working**
   - Grant microphone permission in browser
   - Check Windows sound settings
   - Try a different browser
   - Ensure no other app is using the microphone

3. **Commands not executing**
   - Check the "Current action" display for errors
   - Verify the agent is in "EXECUTING" state
   - Check backend logs for Claude API errors
   - Ensure the application name is correct ("Chrome" vs "Google Chrome")

4. **Screen capture fails**
   - Verify the agent has screen capture permissions
   - Check that the display driver is functioning
   - Try running as administrator (may be needed for some apps)

5. **Claude API errors**
   - Verify ANTHROPIC_API_KEY is set correctly
   - Check your Anthropic plan includes Computer Use
   - Ensure you have sufficient API quota
   - Check network connectivity to api.anthropic.com

### Getting Help

- Check the logs in `voicepilot/desktop-agent/voicepilot_agent.log`
- Review the backend logs in `voicepilot/apps/server/`
- Visit the Issues page on GitHub
- Contact support via the VoicePilot website

---

*Built with Claude 3.5 Sonnet and Anthropic's Computer Use capability*