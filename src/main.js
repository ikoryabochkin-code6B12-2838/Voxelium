const { app, BrowserWindow, ipcMain, shell, safeStorage } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const authConfig = require("./auth-config");

let mainWindow;
let activeDeviceCode = null;
let session = null;

const AUTH_FILE = () => path.join(app.getPath("userData"), "account.dat");
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = body.errorMessage || body.error_description || body.Message || body.error || `HTTP ${response.status}`;
    throw new Error(String(message));
  }
  return body;
}

function requireClientId() {
  const id = authConfig.clientId;
  if (!id || id.includes("PASTE_")) {
    throw new Error("Сначала добавь Microsoft Client ID в src/auth-config.js.");
  }
  return id;
}

async function saveSession(data) {
  session = { profile: data.profile, savedAt: Date.now() };
  if (safeStorage.isEncryptionAvailable() && data.refreshToken) {
    const encrypted = safeStorage.encryptString(JSON.stringify(data));
    await fs.writeFile(AUTH_FILE(), encrypted);
  }
}

async function loadSession() {
  if (session) return session.profile;
  try {
    if (!safeStorage.isEncryptionAvailable()) return null;
    const encrypted = await fs.readFile(AUTH_FILE());
    const saved = JSON.parse(safeStorage.decryptString(encrypted));
    session = { profile: saved.profile, savedAt: saved.savedAt || Date.now() };
    return session.profile;
  } catch {
    return null;
  }
}

async function beginMicrosoftLogin() {
  const clientId = requireClientId();
  const response = await fetch(`${authConfig.authority}/oauth2/v2.0/devicecode`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      scope: authConfig.scopes.join(" ")
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error_description || data.error || "Не удалось начать вход Microsoft.");
  activeDeviceCode = {
    deviceCode: data.device_code,
    interval: Math.max(5, Number(data.interval) || 5) * 1000,
    expiresAt: Date.now() + (Number(data.expires_in) || 900) * 1000
  };
  await shell.openExternal(data.verification_uri || "https://microsoft.com/devicelogin");
  return {
    userCode: data.user_code,
    verificationUri: data.verification_uri || "https://microsoft.com/devicelogin",
    message: data.message || "Введи код на странице Microsoft.",
    expiresIn: Number(data.expires_in) || 900
  };
}

async function finishMicrosoftLogin() {
  if (!activeDeviceCode) throw new Error("Сначала начни вход через Microsoft.");
  const clientId = requireClientId();
  let tokenData;

  const device = activeDeviceCode;
  while (Date.now() < device.expiresAt) {
    if (activeDeviceCode !== device) throw new Error("Вход отменён.");
    await delay(device.interval);
    if (activeDeviceCode !== device) throw new Error("Вход отменён.");
    const response = await fetch(`${authConfig.authority}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        client_id: clientId,
        device_code: activeDeviceCode.deviceCode
      })
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok) {
      tokenData = data;
      break;
    }
    if (data.error === "authorization_pending") continue;
    if (data.error === "slow_down") {
      device.interval += 5000;
      continue;
    }
    activeDeviceCode = null;
    if (data.error === "authorization_declined") throw new Error("Вход отменён в окне Microsoft.");
    if (data.error === "expired_token") throw new Error("Время действия кода истекло. Попробуй ещё раз.");
    throw new Error(data.error_description || data.error || "Ошибка авторизации Microsoft.");
  }
  activeDeviceCode = null;
  if (!tokenData) throw new Error("Время действия кода истекло. Попробуй ещё раз.");

  const xbl = await requestJson("https://user.auth.xboxlive.com/user/authenticate", {
    method: "POST",
    body: JSON.stringify({
      Properties: { AuthMethod: "RPS", SiteName: "user.auth.xboxlive.com", RpsTicket: `d=${tokenData.access_token}` },
      RelyingParty: "http://auth.xboxlive.com",
      TokenType: "JWT"
    })
  });
  const userHash = xbl.DisplayClaims?.xui?.[0]?.uhs;
  if (!userHash || !xbl.Token) throw new Error("Microsoft вошёл, но Xbox-профиль получить не удалось.");

  const xsts = await requestJson("https://xsts.auth.xboxlive.com/xsts/authorize", {
    method: "POST",
    body: JSON.stringify({
      Properties: { SandboxId: "RETAIL", UserTokens: [xbl.Token] },
      RelyingParty: "rp://api.minecraftservices.com/",
      TokenType: "JWT"
    })
  });
  const xstsToken = xsts.Token;
  if (!xstsToken) throw new Error("Xbox не выдал игровой токен. Проверь настройки аккаунта.");

  const minecraft = await requestJson("https://api.minecraftservices.com/authentication/login_with_xbox", {
    method: "POST",
    body: JSON.stringify({ identityToken: `XBL3.0 x=${userHash};${xstsToken}` })
  });
  if (!minecraft.access_token) throw new Error("Minecraft не выдал токен доступа.");

  const headers = { Authorization: `Bearer ${minecraft.access_token}` };
  const [profile, entitlements] = await Promise.all([
    requestJson("https://api.minecraftservices.com/minecraft/profile", { headers }),
    requestJson("https://api.minecraftservices.com/entitlements/mcstore", { headers })
  ]);

  if (!profile.id || !profile.name) {
    throw new Error("У этого Microsoft-аккаунта нет игрового профиля Minecraft Java Edition.");
  }
  const ownsJava = Array.isArray(entitlements.items) && entitlements.items.length > 0;
  if (!ownsJava) {
    throw new Error("Аккаунт вошёл, но право на Minecraft Java Edition не найдено. Проверь, на том ли аккаунте куплена игра.");
  }

  const account = {
    id: profile.id,
    name: profile.name,
    skinUrl: profile.skins?.find((skin) => skin.state === "ACTIVE")?.url || null,
    ownsJava: true
  };
  await saveSession({ profile: account, refreshToken: tokenData.refresh_token || null, savedAt: Date.now() });
  return account;
}

ipcMain.handle("auth:begin", async () => {
  try { return { ok: true, ...(await beginMicrosoftLogin()) }; }
  catch (error) { return { ok: false, error: error.message }; }
});

ipcMain.handle("auth:finish", async () => {
  try { return { ok: true, profile: await finishMicrosoftLogin() }; }
  catch (error) { return { ok: false, error: error.message }; }
});

ipcMain.handle("auth:session", async () => ({ profile: await loadSession() }));
ipcMain.handle("auth:cancel", async () => {
  activeDeviceCode = null;
  return { ok: true };
});

ipcMain.handle("auth:logout", async () => {
  activeDeviceCode = null;
  session = null;
  try { await fs.unlink(AUTH_FILE()); } catch {}
  return { ok: true };
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: "#edf4e9",
    title: "Voxelium",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.loadFile(path.join(__dirname, "renderer", "index.html"));
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
