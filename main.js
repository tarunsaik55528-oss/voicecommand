const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');

let mainWindow = null;
let geminiClient = null;
let geminiModel = null;
let geminiApiKey = null;

// Store API key securely (in-memory for now; later use OS secure storage)
function setGeminiApiKey(key) {
  geminiApiKey = key;
  try {
    geminiClient = new GoogleGenerativeAI(key);
    geminiModel = geminiClient.getGenerativeModel({ model: 'gemini-1.5-flash' });
    return true;
  } catch (e) {
    return false;
  }
}

async function testGeminiConnection() {
  if (!geminiModel) return { success: false, error: 'No API key set' };
  try {
    const result = await geminiModel.generateContent('test');
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 480,
    height: 720,
    minWidth: 420,
    minHeight: 680,
    frame: false,
    transparent: true,
    resizable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  mainWindow.loadFile('renderer/index.html');

  // Uncomment for development
  // mainWindow.webContents.openDevTools();
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// IPC handlers
ipcMain.handle('get-gemini-status', async () => {
  if (!geminiApiKey) return { status: 'not_configured' };
  if (!geminiModel) return { status: 'error', error: 'Client not initialized' };
  const test = await testGeminiConnection();
  return test.success ? { status: 'connected' } : { status: 'error', error: test.error };
});

ipcMain.handle('set-gemini-key', async (event, key) => {
  const success = setGeminiApiKey(key);
  if (!success) return { success: false, error: 'Failed to initialize Gemini client' };
  const test = await testGeminiConnection();
  return test;
});

ipcMain.handle('remove-gemini-key', async () => {
  geminiApiKey = null;
  geminiClient = null;
  geminiModel = null;
  return { success: true };
});

ipcMain.handle('get-windows-permissions', async () => {
  // Placeholder - actual permission checks will be implemented later
  return {
    microphone: 'unknown',
    screen: 'unknown',
    control: 'unknown'
  };
});

// Window controls
ipcMain.on('window-minimize', () => mainWindow?.minimize());
ipcMain.on('window-maximize', () => mainWindow?.maximize());
ipcMain.on('window-close', () => mainWindow?.close());
