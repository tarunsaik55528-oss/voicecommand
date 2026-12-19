// PAI - Personal AI Renderer
// Main application logic

const { contextBridge, ipcRenderer } = require('electron');

// --- Gemini API State ---
let geminiApiKey = null;
let geminiModel = null;
let geminiClient = null;
let isGeminiConnected = false;

// --- Windows Permission State ---
let windowsPermissions = {
  microphone: null,
  screen: null,
  control: null
};

// --- Application State ---
let appState = 'idle'; // idle, listening, thinking, acting, observing, done
let stopRequested = false;
let maxActions = 50;
let actionCount = 0;
let taskTimeout = 5 * 60 * 1000; // 5 minutes
let timeoutId = null;

// --- Microphone / Voice ---
let mediaStream = null;
let recognition = null;
let isListening = false;

// --- Computer Control ---
let allowedActions = new Set([
  'open_application',
  'focus_window',
  'move_mouse',
  'click',
  'double_click',
  'right_click',
  'drag',
  'type_text',
  'press_key',
  'hotkey',
  'scroll',
  'take_screenshot',
  'wait',
  'read_clipboard',
  'write_clipboard',
  'stop'
]);

// --- Initialize on Load ---
document.addEventListener('DOMContentLoaded', async () => {
  // Check for Node.js integration (renderer context)
  // In production, contextBridge handles IPC

  // Set up button handlers
  setupButtonHandlers();

  // Check Gemini status
  checkGeminiStatus();

  // Check Windows permissions
  checkWindowsPermissions();

  // Set up keyboard shortcut
  setupKeyboardShortcuts();
});

// --- Button Handlers ---
function setupButtonHandlers() {
  // Microphone button
  const micBtn = document.getElementById('microphone-btn');
  micBtn.addEventListener('click', toggleVoiceListening);

  // Stop button
  const stopBtn = document.getElementById('stop-btn');
  stopBtn.addEventListener('click', emergencyStop);

  // Settings
  const settingsBtn = document.getElementById('settings-btn');
  settingsBtn.addEventListener('click', () => {
    // Switch to settings screen
    document.getElementById('main-screen').classList.remove('active');
    document.getElementById('settings-screen').classList.add('active');
  });

  // Close settings
  const closeSettingsBtn = document.getElementById('close-settings-btn');
  closeSettingsBtn.addEventListener('click', () => {
    document.getElementById('settings-screen').classList.remove('active');
    document.getElementById('main-screen').classList.add('active');
  });

  // Test connection
  document.getElementById('test-connection-btn').addEventListener('click', testGeminiConnectionUI);

  // Remove key
  document.getElementById('remove-key-btn').addEventListener('click', removeGeminiKeyUI);
});

// --- Voice / Recognition ---
function setupKeyboardShortcuts() {
  // Alt+Space to toggle voice listening
  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key === ' ') {
      e.preventDefault();
      toggleVoiceListening();
    }
    // Esc to emergency stop
    if (e.key === 'Escape') {
      emergencyStop();
    }
  });
}

function toggleVoiceListening() {
  if (isListening) {
    stopVoiceListening();
  } else {
    startVoiceListening();
  }
}

async function startVoiceListening() {
  try {
    // Request microphone permission
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaStream = stream;

    // Check if SpeechRecognition is supported
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        handleVoiceCommand(transcript);
      };

      recognition.onerror = (event) => {
        console.error('Speech recognition error:', event.error);
        // Show error to user
        showStatus('Microphone error. Check permissions.', 'error');
      };

      recognition.start();
      isListening = true;
      updateMicStatus('listening');
      showStatus('Listening...', 'listening');
    } else {
      showStatus('Speech Recognition not supported in this browser.', 'error');
    }
  } catch (err) {
    console.error('Microphone access denied:', err);
    showStatus('Microphone permission denied. Check Windows settings.', 'error');
  }
}

function stopVoiceListening() {
  if (recognition) {
    recognition.stop();
    recognition = null;
  }
  if (mediaStream) {
    mediaStream.getTracks().forEach(track => track.stop());
    mediaStream = null;
  }
  isListening = false;
  updateMicStatus('ready');
  showStatus('Ready', 'ready');
}

function handleVoiceCommand(transcript) {
  // Show the command in the instruction area
  const instructionEl = document.getElementById('instruction');
  instructionEl.innerHTML = `<p>You said: "${transcript}"</p>`;

  // Send to Gemini for understanding
  if (isGeminiConnected && !stopRequested) {
    processVoiceWithGemini(transcript);
  } else {
    showStatus('Gemini not connected. Please set your API key.', 'error');
  }
}

async function processVoiceWithGemini(transcript) {
  showStatus('Thinking...', 'thinking');

  try {
    // Construct the Gemini request with computer use
    const prompt = `User said: "${transcript}".

Available actions:
- open_application: { app_name: string }
- move_mouse: { x: number, y: number }
- click: { x: number, y: number, button: "left" | "right" }
- type_text: { text: string }
- press_key: { key: string }
- hotkey: { keys: string[] }
- scroll: { amount: number }
- take_screenshot: {}
- wait: { ms: number }

User request: "${transcript}"

Think step by step. Determine what action to take. Output ONLY a valid JSON object with an "action" field and "params" field. Do not include any reasoning, explanation, or text outside the JSON.

If the user wants to open an application, use: {"action": "open_application", "params": {"app_name": "name"}}
If the user wants to click somewhere, use: {"action": "click", "params": {"x": x, "y": y, "button": "left"}}
If the user wants to type, use: {"action": "type_text", "params": {"text": "text"}}

Return ONLY the JSON, nothing else.`;

    const result = await geminiModel.generateContent(prompt);
    const text = result.response.text();

    // Extract JSON from the response
    const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```|({[\s\S]*})/);
    if (jsonMatch && jsonMatch[1]) {
      const actionData = JSON.parse(jsonMatch[1]);
      executeAction(actionData);
    } else {
      showStatus('Could not parse Gemini response.', 'error');
    }
  } catch (e) {
    console.error('Gemini error:', e);
    showStatus(`Gemini error: ${e.message}`, 'error');
  }
}

// --- Action Execution ---
function executeAction(actionData) {
  if (stopRequested) {
    showStatus('STOP requested. Action cancelled.', 'warning');
    return;
  }

  // Input validation
  if (!actionData || !actionData.action) {
    showStatus('Invalid action format.', 'error');
    return;
  }

  const action = actionData.action.toLowerCase();
  const params = actionData.params || {};

  // Check if action is allowlisted
  if (!allowedActions.has(action)) {
    showStatus(`Action "${action}" is not allowed.`, 'error');
    return;
  }

  // Validate parameters based on action type
  if (!validateActionParams(action, params)) {
    showStatus('Invalid action parameters.', 'error');
    return;
  }

  // Show we're acting
  updateAppState('acting');
  showStatus(`Action: ${action}`, 'acting');

  // Execute the action via IPC
  executeLocalAction(action, params);
}

function validateActionParams(action, params) {
  // Simple validation for each action type
  switch (action) {
    case 'open_application':
      return params && typeof params.app_name === 'string' && params.app_name.length > 0;

    case 'click':
      return params && typeof params.x === 'number' && typeof params.y === 'number' &&
        (params.button === 'left' || params.button === 'right');

    case 'type_text':
      return params && typeof params.text === 'string';

    case 'press_key':
      return params && typeof params.key === 'string' && params.key.length > 0;

    case 'scroll':
      return params && typeof params.amount === 'number';

    case 'move_mouse':
      return params && typeof params.x === 'number' && typeof params.y === 'number';

    case 'wait':
      return params && typeof params.ms === 'number';

    case 'take_screenshot':
      return true; // no params needed

    case 'read_clipboard':
      return true;

    case 'write_clipboard':
      return params && typeof params.text === 'string';

    case 'hotkey':
      return params && Array.isArray(params.keys) && params.keys.length > 0;

    default:
      return false;
  }
}

async function executeLocalAction(action, params) {
  // Send to main process via IPC
  try {
    const result = await ipcRenderer.invoke('execute-action', { action, params });
    handleActionResult(result);
  } catch (e) {
    console.error('IPC error:', e);
    showStatus('Failed to execute action.', 'error');
  }
}

function handleActionResult(result) {
  if (result && result.success) {
    actionCount++;
    updateActionCount();

    if (actionCount >= maxActions) {
      showStatus('Maximum action count reached.', 'warning');
      stopRequested = true;
      return;
    }

    // Continue loop - observe again
    if (!stopRequested) {
      observeAndContinue();
    }
  } else {
    showStatus(result && result.error ? result.error : 'Action failed.', 'error');
    updateAppState('idle');
  }
}

// --- Observation Loop ---
async function observeAndContinue() {
  if (stopRequested) {
    updateAppState('idle');
    showStatus('Stopped.', 'warning');
    return;
  }

  // Take screenshot
  await takeScreenshotAndProcess();

  // If not stopped, continue or return to idle
  if (!stopRequested) {
    updateAppState('idle');
    showStatus('Ready for next command.', 'ready');
  }
}

async function takeScreenshotAndProcess() {
  try {
    // Capture screen canvas
    const canvas = document.createElement('canvas');
    const width = window.innerWidth || 1920;
    const height = window.innerHeight || 1080;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // In a real app, we'd use the actual screen capture API
    // For now, just note that we would capture and send to Gemini
    // const screenshotData = canvas.toDataURL('image/jpeg', 0.8);

    // Send to Gemini for analysis (if connected)
    if (isGeminiConnected && geminiModel && !stopRequested) {
      // Would send to Gemini and get next action
      // const action = await sendToGemini(screenshotData);
      // if (action) executeAction(action);
    }
  } catch (e) {
    console.error('Screenshot error:', e);
  }
}

// --- Status Updates ---
function updateAppState(state) {
  appState = state;
  const statusEl = document.getElementById('status-bar'); // simplified
  // Update UI based on state
  switch (state) {
    case 'idle':
      // Show ready state
      break;
    case 'listening':
      // Microphone active
      break;
    case 'thinking':
      // Gemini processing
      break;
    case 'acting':
      // Action executing
      break;
    case 'observing':
      // Capturing screen
      break;
  }
}

function updateActionCount() {
  document.getElementById('instruction').innerHTML = `<p>Action ${actionCount}/${maxActions}</p>`;
}

function showStatus(message, type = 'ready') {
  // Show transient status
  const statusBar = document.getElementById('status-bar');
  // Create transient status element
  const statusDiv = document.createElement('div');
  statusDiv.className = `status-item ${type}`;
  statusDiv.innerHTML = `
    <span class="status-dot ${type === 'ready' ? 'connected' : type === 'error' ? 'disconnected' : type === 'warning' ? 'warning' : ''}"></span>
    <span>${message}</span>
  `;
  // Add and remove after 3 seconds
  statusBar.prepend(statusDiv);
  setTimeout(() => statusDiv.remove(), 3000);
}

function updateMicStatus(state) {
  const dot = document.getElementById('microphone-dot');
  const text = document.getElementById('microphone-status-text');
  if (state === 'listening') {
    dot.classList.add('connected');
    text.textContent = 'Listening';
  } else {
    dot.classList.remove('connected');
    text.textContent = 'Ready';
  }
}

function updateGeminiStatus(state) {
  const dot = document.getElementById('gemini-dot');
  const text = document.getElementById('gemini-status-text');
  if (state === 'connected') {
    dot.classList.add('connected');
    dot.classList.remove('disconnected');
    text.textContent = 'Connected';
  } else {
    dot.classList.remove('connected');
    dot.classList.add('disconnected');
    text.textContent = 'Disconnected';
  }
}

function updateScreenStatus(state) {
  const dot = document.getElementById('screen-dot');
  const text = document.getElementById('screen-status-text');
  if (state === 'ready') {
    dot.classList.add('connected');
    dot.classList.remove('disconnected');
    text.textContent = 'Ready';
  }
}

function updateControlStatus(state) {
  const dot = document.getElementById('control-dot');
  const text = document.getElementById('control-status-text');
  if (state === 'ready') {
    dot.classList.add('connected');
    dot.classList.remove('disconnected');
    text.textContent = 'Ready';
  }
}

async function checkGeminiStatus() {
  try {
    const result = await ipcRenderer.invoke('get-gemini-status');
    if (result.status === 'connected') {
      isGeminiConnected = true;
      updateGeminiStatus('connected');
      document.getElementById('test-connection-btn').disabled = false;
      document.getElementById('remove-key-btn').disabled = false;
    } else {
      isGeminiConnected = false;
      updateGeminiStatus('disconnected');
      showStatus('Gemini API key invalid or unavailable.', 'error');
    }
  } catch (e) {
    console.error('Failed to check Gemini status:', e);
    isGeminiConnected = false;
    updateGeminiStatus('disconnected');
    showStatus('Could not connect to Gemini API.', 'error');
  }
}

async function testGeminiConnectionUI() {
  const key = prompt('Enter your Gemini API key to test:');
  if (key) {
    await ipcRenderer.invoke('set-gemini-key', key);
    await checkGeminiStatus();
  }
}

async function removeGeminiKeyUI() {
  await ipcRenderer.invoke('remove-gemini-key');
  await checkGeminiStatus();
}

function checkWindowsPermissions() {
  // In a real app, this would use the actual permission APIs
  // For now, just show placeholder status
  windowsPermissions = { microphone: 'unknown', screen: 'unknown', control: 'unknown' };

  // Simulate permission check
  // In production, this would use the actual Windows permission APIs
  const permissionChecks = await ipcRenderer.invoke('get-windows-permissions');
  if (permissionChecks) {
    windowsPermissions = permissionChecks;
  }

  // Update UI
  updatePermissionUI();
}

function updatePermissionUI() {
  // Update microphone status
  const micDot = document.getElementById('microphone-dot');
  const micText = document.getElementById('microphone-status-text');

  if (windowsPermissions.microphone === 'granted' || windowsPermissions.microphone === 'ready') {
    micDot.classList.add('connected');
    micText.textContent = 'Ready';
  } else if (windowsPermissions.microphone === 'denied') {
    micDot.classList.remove('connected');
    micText.textContent = 'Permission required';
  } else {
    micDot.classList.remove('connected');
    micText.textContent = 'Checking...';
  }

  // Update screen status
  const screenDot = document.getElementById('screen-dot');
  const screenText = document.getElementById('screen-status-text');

  if (windowsPermissions.screen === 'granted' || windowsPermissions.screen === 'ready') {
    screenDot.classList.add('connected');
    screenText.textContent = 'Ready';
  } else if (windowsPermissions.screen === 'denied') {
    screenDot.classList.remove('connected');
    screenText.textContent = 'Permission required';
  }

  // Update control status
  const controlDot = document.getElementById('control-dot');
  const controlText = document.getElementById('control-status-text');

  if (windowsPermissions.control === 'granted' || windowsPermissions.control === 'ready') {
    controlDot.classList.add('connected');
    controlText.textContent = 'Ready';
  } else if (windowsPermissions.control === 'denied') {
    controlDot.classList.remove('connected');
    controlText.textContent = 'Permission required';
  }
}

// --- Emergency STOP ---
function emergencyStop() {
  stopRequested = true;
  updateAppState('idle');
  showStatus('Emergency STOP triggered. System returning to IDLE.', 'warning');

  // Cancel any pending timeouts
  if (timeoutId) {
    clearTimeout(timeoutId);
    timeoutId = null;
  }

  // Reset action count
  actionCount = 0;
  updateActionCount();

  // Stop voice listening if active
  stopVoiceListening();

  // Gemini should not override STOP - ensure state is clean
  showStatus('System halted. Press STOP again or Esc to reset.', 'warning');
}

// Auto-start check on app load - will check if Gemini key is already set
// (In production, this would be stored securely)
document.addEventListener('DOMContentLoaded', () => {
  // Check if there's a stored key (would be from secure storage)
  // For now, show the main screen
  document.getElementById('main-screen').classList.add('active');
});
