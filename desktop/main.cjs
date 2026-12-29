// NEXORA AI — Electron desktop shell (Windows primary).
// Context isolation ON, node integration OFF, secure IPC only.
// Loads the local NEXORA server (start it with `npm start`, or set NEXORA_URL).
const { app, BrowserWindow, ipcMain, shell } = require("electron");
const path = require("node:path");

const APP_URL = process.env.NEXORA_URL || "http://localhost:3417";

function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 960, minHeight: 640,
    backgroundColor: "#101113",
    title: "NEXORA AI — Intelligence Beyond Boundaries",
    icon: path.join(__dirname, "..", "public", "icons", "icon-512.png"),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "preload.cjs"),
    },
  });
  win.loadURL(APP_URL);
  // External links open in the system browser, never inside the shell.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(APP_URL)) { shell.openExternal(url); return { action: "deny" }; }
    return { action: "allow" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(APP_URL)) { event.preventDefault(); shell.openExternal(url); }
  });
  return win;
}

ipcMain.handle("nexora:version", () => app.getVersion());
ipcMain.handle("nexora:platform", () => process.platform);

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
