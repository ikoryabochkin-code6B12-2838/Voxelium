# Voxelium

A modern independent Windows launcher for the original Minecraft: Java Edition.

## Stack
- Electron
- HTML, CSS and JavaScript
- Node.js
- electron-builder

## Development
```bash
npm install
npm start
```

## Build Windows EXE locally
On a Windows computer:
```bash
npm install
npm run dist:win
```

The generated files are placed in the `release/` folder:
- `Voxelium-0.1.0-x64.exe` — Windows installer.
- `Voxelium-0.1.0-Portable-x64.exe` — portable build.

## Build using GitHub Actions
1. Open the repository on GitHub.
2. Select the **Actions** tab.
3. Open **Build Windows EXE**.
4. Wait for the workflow to finish successfully.
5. Open the completed workflow run and download the **Voxelium-Windows** artifact.

The workflow also runs automatically when relevant project files are pushed to `main`.

## Status
Early prototype. The current UI is a launcher shell; Microsoft authentication, official version installation and game launching are not implemented yet.

Voxelium does not include Minecraft game files. A valid Microsoft account with a Minecraft: Java Edition license is required to play.
