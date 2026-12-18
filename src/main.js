const { app, BrowserWindow, ipcMain, shell, safeStorage, dialog } = require("electron");
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs/promises");
const http = require("node:http");
const crypto = require("node:crypto");
const authConfig = require("./auth-config");

let mainWindow;
let pendingAuth = null;
let session = null;

const AUTH_FILE = () => path.join(app.getPath("userData"), "account.dat");
const GAME_CONFIG = () => path.join(app.getPath("userData"), "game-path.json");
async function getGamePath() {
  try { return JSON.parse(await fs.readFile(GAME_CONFIG(), "utf8")).exe || null; }
  catch { return null; }
}
async function chooseGameExe() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Выбери VOXELIUM Wilderness.exe",
    properties: ["openFile"],
    filters: [{ name: "Windows application", extensions: ["exe"] }]
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
  const exe = result.filePaths[0];
  if (!/voxelium.*wilderness/i.test(path.basename(exe))) {
    return { ok: false, error: "Выбери именно файл VOXELIUM Wilderness.exe." };
  }
  await fs.writeFile(GAME_CONFIG(), JSON.stringify({ exe }, null, 2), "utf8");
  return { ok: true, exe };
}
async function launchGame() {
  const exe = await getGamePath();
  if (!exe) return { ok: false, needsSetup: true, error: "Сначала выбери файл игры." };
  try { await fs.access(exe); }
  catch { return { ok: false, needsSetup: true, error: "Файл игры не найден. Выбери его заново." }; }
  try {
    const child = spawn(exe, [], { cwd: path.dirname(exe), detached: true, stdio: "ignore", windowsHide: false });
    child.unref();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: "Не удалось запустить игру: " + error.message };
  }
}
ipcMain.handle("game:path", async () => ({ exe: await getGamePath() }));
ipcMain.handle("game:choose", async () => {
  try { return await chooseGameExe(); }
  catch (error) { return { ok: false, error: error.message }; }
});
ipcMain.handle("game:launch", async () => launchGame());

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

function randomBase64Url(bytes = 32) {
  return crypto.randomBytes(bytes).toString("base64url");
}

async function beginMicrosoftLogin() {
  const clientId = requireClientId();
  if (pendingAuth) throw new Error("Окно входа уже открыто.");

  const verifier = randomBase64Url(48);
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const state = randomBase64Url(24);

  let resolveCode;
  let rejectCode;
  const codePromise = new Promise((resolve, reject) => {
    resolveCode = resolve;
    rejectCode = reject;
  });

  const server = http.createServer((request, response) => {
    const callbackUrl = new URL(request.url, "http://localhost");
    const returnedState = callbackUrl.searchParams.get("state");
    const code = callbackUrl.searchParams.get("code");
    const providerError = callbackUrl.searchParams.get("error");
    if (returnedState !== state) {
      response.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
      response.end("<h2>Voxelium: неверный ответ авторизации</h2><p>Можно закрыть эту вкладку.</p>");
      rejectCode(new Error("Проверка безопасности Microsoft не пройдена."));
      return;
    }
    if (providerError || !code) {
      const description = callbackUrl.searchParams.get("error_description") || providerError || "Код авторизации не получен.";
      response.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
      response.end("<h2>Вход не завершён</h2><p>Вернись в Voxelium и попробуй ещё раз.</p>");
      rejectCode(new Error(description));
      return;
    }
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end("<!doctype html><html><meta charset='utf-8'><title>Voxelium</title><body style='font-family:Arial;text-align:center;padding:50px;color:#365132'><h2>Готово! Можно вернуться в Voxelium.</h2><p>Это окно можно закрыть.</p></body></html>");
    resolveCode({ code, redirectUri });
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  const redirectUri = `http://localhost:${port}`;

  const authorizeUrl = new URL(`${authConfig.authority}/oauth2/v2.0/authorize`);
  authorizeUrl.search = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    response_mode: "query",
    scope: authConfig.scopes.join(" "),
    code_challenge: challenge,
    code_challenge_method: "S256",
    state
  }).toString();

  const timeout = setTimeout(() => {
    if (pendingAuth?.server === server) {
      pendingAuth = null;
      server.close();
      rejectCode(new Error("Время ожидания входа истекло. Попробуй ещё раз."));
    }
  }, 5 * 60 * 1000);

  pendingAuth = {
    server,
    timeout,
    codePromise,
    verifier,
    redirectUri,
    cancel: () => {
      clearTimeout(timeout);
      server.close();
      rejectCode(new Error("Вход отменён."));
    }
  };

  try {
    await shell.openExternal(authorizeUrl.toString());
  } catch (error) {
    clearTimeout(timeout);
    server.close();
    pendingAuth = null;
    throw new Error("Не удалось открыть браузер для входа Microsoft: " + error.message);
  }

  return { opened: true };
}

async function finishMicrosoftLogin() {
  if (!pendingAuth) throw new Error("Сначала начни вход через Microsoft.");
  const auth = pendingAuth;
  let authorization;
  try {
    authorization = await auth.codePromise;
  } finally {
    clearTimeout(auth.timeout);
    auth.server.close();
    if (pendingAuth === auth) pendingAuth = null;
  }

  const tokenData = await requestJson(`${authConfig.authority}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: requireClientId(),
      grant_type: "authorization_code",
      code: authorization.code,
      redirect_uri: auth.redirectUri,
      code_verifier: auth.verifier,
      scope: authConfig.scopes.join(" ")
    })
  });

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
  if (!xsts.Token) throw new Error("Xbox не выдал игровой токен. Проверь настройки аккаунта.");

  const minecraft = await requestJson("https://api.minecraftservices.com/authentication/login_with_xbox", {
    method: "POST",
    body: JSON.stringify({ identityToken: `XBL3.0 x=${userHash};${xsts.Token}` })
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
  if (!Array.isArray(entitlements.items) || entitlements.items.length === 0) {
    throw new Error("Аккаунт вошёл, но право на Minecraft Java Edition не найдено. Проверь, на том ли аккаунте куплена игра.");
  }

  const account = {
    id: profile.id,
    name: profile.name,
    skinUrl: profile.skins?.find((skin) => skin.state === "ACTIVE")?.url || null,
    ownsJava: true
  };
  session = { profile: account, savedAt: Date.now() };
  if (safeStorage.isEncryptionAvailable() && tokenData.refresh_token) {
    const encrypted = safeStorage.encryptString(JSON.stringify({
      profile: account,
      refreshToken: tokenData.refresh_token,
      savedAt: Date.now()
    }));
    await fs.writeFile(AUTH_FILE(), encrypted);
  }
  return account;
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
  if (pendingAuth) {
    const auth = pendingAuth;
    pendingAuth = null;
    auth.cancel();
  }
  return { ok: true };
});
ipcMain.handle("auth:logout", async () => {
  if (pendingAuth) {
    const auth = pendingAuth;
    pendingAuth = null;
    auth.cancel();
  }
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
