# NEXORA AI Desktop (Electron)

The desktop shell wraps the NEXORA web app with context isolation, a sandboxed
renderer and a minimal secure IPC bridge (`version`, `platform` only).

## Run locally (Windows/macOS/Linux)
1. Start the NEXORA server: `npm install && npm run build && npm start`
   (set `BROWSER_HEADLESS=false` in `.env.local` for a *visible* Browser Agent window).
2. In a second terminal: `npm run desktop`

## Package a Windows installer
On a Windows machine (or CI with Wine): `npm run desktop:pack`
Produces an NSIS installer in `desktop/dist/`.

> Honest status: the shell code is complete, but the Windows .exe was **not
> packaged or tested** on the Linux build VM. Package it on Windows to verify.
