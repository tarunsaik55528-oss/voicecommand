// PAI - Personal AI Renderer
// Main application logic

// In a real Electron app, this is handled via contextBridge
// Assuming standard Electron IPC setup as per existing structure
const { ipcRenderer } = require('electron');

// --- Application State ---
let appState = 'idle'; // idle, listening, thinking, acting, observing, done
let stopRequested = false;
let actionCount = 0;
const MAX_ACTIONS = 50;

// --- DOM Elements ---
let aiOrb, orbWrapper, orbStatusText, startPaiBtn, stopBtn, commandInput;

document.addEventListener('DOMContentLoaded', async () => {
  aiOrb = document.getElementById('ai-orb');
  orbWrapper = document.getElementById('orb-wrapper');
  orbStatusText = document.getElementById('orb-status-text');
  startPaiBtn = document.getElementById('start-pai-btn');
  stopBtn = document.getElementById('stop-btn');
  commandInput = document.getElementById('command-input');

  setupButtonHandlers();

  // Initial system check
  updateSystemStatus();
});

// --- State Management ---
function updateAppState(state) {
  appState = state;

  // Update Orb classes
  orbWrapper.className = `orb-wrapper ${state}`;
  orbStatusText.textContent = state.toUpperCase();

  // UI toggles
  if (state === 'idle') {
    startPaiBtn.classList.remove('hidden');
    stopBtn.classList.add('hidden');
  } else {
    startPaiBtn.classList.add('hidden');
    stopBtn.classList.remove('hidden');
  }
}

// --- Button Handlers ---
function setupButtonHandlers() {
  document.getElementById('start-pai-btn').addEventListener('click', () => updateAppState('idle'));
  document.getElementById('stop-btn').addEventListener('click', emergencyStop);

  // Microphone Toggle (simulated)
  document.getElementById('microphone-btn').addEventListener('click', () => {
    if (appState === 'listening') {
      updateAppState('idle');
    } else {
      updateAppState('listening');
    }
  });

  // Settings
  document.getElementById('settings-btn').addEventListener('click', () => {
    document.getElementById('main-screen').classList.remove('active');
    document.getElementById('settings-screen').classList.add('active');
  });

  document.getElementById('close-settings-btn').addEventListener('click', () => {
    document.getElementById('settings-screen').classList.remove('active');
    document.getElementById('main-screen').classList.add('active');
  });
}

// --- Emergency STOP ---
function emergencyStop() {
  stopRequested = true;
  updateAppState('idle');
  console.log('Emergency STOP triggered.');
  // IPC to main to kill process if needed
}

// --- System Status Updates ---
async function updateSystemStatus() {
  // Placeholder: Real IPC calls to main
  const statusIds = ['gemini', 'mic', 'screen', 'control'];
  statusIds.forEach(id => {
    const dot = document.getElementById(`dot-${id}`);
    const val = document.getElementById(`val-${id}`);

    // Simulate real checks
    const isOnline = Math.random() > 0.3; // Placeholder

    dot.className = `status-indicator-dot ${isOnline ? 'online' : 'offline'}`;
    val.textContent = isOnline ? 'Ready' : 'Not connected';
  });
}
