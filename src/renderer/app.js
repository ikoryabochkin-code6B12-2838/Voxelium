const $ = (selector) => document.querySelector(selector);
const toast = $("#toast");
let toastTimer;
let loggedIn = false;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
}

const pages = {
  home: ["ГЛАВНАЯ", "Главная", ""],
  versions: ["ВЕРСИИ ИГРЫ", "Версии игры", "Здесь появится установка официальных версий Minecraft."],
  mods: ["МОДЫ", "Моды", "Здесь появится управление модификациями и загрузчиками."],
  profiles: ["ПРОФИЛИ", "Профили", "Здесь можно будет создавать отдельные игровые профили."],
  settings: ["НАСТРОЙКИ", "Настройки", "Здесь появятся настройки Java, памяти и папки игры."]
};

function openPage(page) {
  const info = pages[page] || pages.home;
  $("#crumb").textContent = info[0];
  $("#homePage").classList.toggle("hidden", page !== "home");
  $("#placeholderPage").classList.toggle("hidden", page === "home");
  $("#placeholderTitle").textContent = info[1];
  $("#placeholderText").textContent = info[2];
  document.querySelectorAll(".nav-item[data-page]").forEach((item) => {
    item.classList.toggle("active", item.dataset.page === page);
  });
}

function setAccount(profile) {
  loggedIn = Boolean(profile);
  $("#accountName").textContent = profile?.name || "Гость";
  $("#accountStatus").textContent = profile ? "Minecraft Java Edition" : "Не выполнен вход";
  $("#accountAvatar").textContent = profile?.name?.slice(0, 1)?.toUpperCase() || "?";
  $("#loginButton").innerHTML = profile
    ? '<span class="microsoft-mark">▦</span> Выйти из аккаунта'
    : '<span class="microsoft-mark">▦</span> Войти через Microsoft';
  $("#accountDot").style.background = profile ? "#79bd49" : "#c7a15c";
}

function closeAuth() {
  $("#authOverlay").classList.add("hidden");
}

document.querySelectorAll(".nav-item[data-page]").forEach((item) => {
  item.addEventListener("click", () => openPage(item.dataset.page));
});

$("#ramSlider").addEventListener("input", (event) => {
  $("#ramValue").textContent = event.target.value + " GB";
});
$("#versionsButton").addEventListener("click", () => openPage("versions"));
$("#backHome").addEventListener("click", () => openPage("home"));

$("#loginButton").addEventListener("click", async () => {
  if (loggedIn) {
    await window.voxelium.auth.logout();
    setAccount(null);
    showToast("Ты вышел из аккаунта.");
    return;
  }

  $("#authOverlay").classList.remove("hidden");
  $("#authStatus").textContent = "Готовим безопасный вход…";
  $("#deviceCode").textContent = "••••-••••";
  $("#copyCode").disabled = true;

  const start = await window.voxelium.auth.begin();
  if (!start.ok) {
    closeAuth();
    showToast(start.error);
    return;
  }

  $("#deviceCode").textContent = start.userCode;
  $("#copyCode").disabled = false;
  $("#verificationLink").href = start.verificationUri;
  $("#authStatus").textContent = "Ожидаем подтверждения в Microsoft…";

  const result = await window.voxelium.auth.finish();
  if (result.ok) {
    setAccount(result.profile);
    $("#authTitle").textContent = "Аккаунт подключён!";
    $("#authDescription").textContent = "Профиль Minecraft Java Edition успешно подтверждён.";
    $("#authStatus").textContent = "Вход выполнен. Можно закрыть это окно.";
    $("#authProgress").classList.add("auth-success");
    $("#cancelAuth").textContent = "Готово";
    showToast("Добро пожаловать, " + result.profile.name + "!");
  } else {
    closeAuth();
    showToast(result.error);
  }
});

$("#copyCode").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("#deviceCode").textContent);
    showToast("Код скопирован.");
  } catch {
    showToast("Не удалось скопировать. Введи код вручную.");
  }
});

$("#cancelAuth").addEventListener("click", async () => {
  await window.voxelium.auth.cancel();
  closeAuth();
  $("#authTitle").textContent = "Подключаем Microsoft";
  $("#authDescription").textContent = "Открой официальную страницу Microsoft и введи одноразовый код.";
  $("#authProgress").classList.remove("auth-success");
  $("#cancelAuth").textContent = "Отмена";
});

$("#playButton").addEventListener("click", () => {
  if (!loggedIn) {
    showToast("Сначала войди через Microsoft.");
    return;
  }
  showToast("Аккаунт подтверждён. Установку Minecraft подключим следующим этапом.");
});

$("#versionSelect").addEventListener("change", (event) => {
  showToast("Выбрана версия " + event.target.value + ". Установка появится позже.");
});

window.voxelium?.auth?.session().then(({ profile }) => setAccount(profile)).catch(() => setAccount(null));

if (window.voxelium) document.title = window.voxelium.appName;
