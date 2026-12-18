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
  versions: ["ЭПИЗОДЫ", "Эпизоды", "Первый эпизод — Лесное выживание. Новые регионы появятся в будущих обновлениях."],
  mods: ["КОНТЕНТ", "Контент", "Новые задания, персонажи и регионы будут добавляться обновлениями."],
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
  $("#ramValue").textContent = ({1:"Low",2:"Medium",3:"High",4:"Ultra"})[event.target.value] || "High";
});
$("#versionsButton").addEventListener("click", () => openPage("versions"));
$("#backHome").addEventListener("click", () => openPage("home"));

$("#loginButton").addEventListener("click", async () => {\n  showToast("Вход через Steam подключим отдельным этапом. Запуск игры уже не требует входа.");\n  return;\n  /*
  if (loggedIn) {
    await window.voxelium.auth.logout();
    setAccount(null);
    showToast("Ты вышел из аккаунта.");
    return;
  }

  $("#authOverlay").classList.remove("hidden");
  $("#authStatus").textContent = "Готовим безопасный вход…";
  $("#deviceCode").textContent = "MICROSOFT";

  const start = await window.voxelium.auth.begin();
  if (!start.ok) {
    closeAuth();
    showToast(start.error);
    return;
  }

  $("#deviceCode").textContent = "ВОЙДИ В БРАУЗЕРЕ";
  $("#authStatus").textContent = "Заверши вход в открывшемся окне Microsoft…";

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


$("#cancelAuth").addEventListener("click", async () => {
  await window.voxelium.auth.cancel();
  closeAuth();
  $("#authTitle").textContent = "Подключаем Microsoft";
  $("#authDescription").textContent = "Заверши вход в открывшемся окне Microsoft.";
  $("#authProgress").classList.remove("auth-success");
  $("#cancelAuth").textContent = "Отмена";
});

$("#playButton").addEventListener("click", async () => {
  let result = await window.voxelium.game.launch();
  if (result.ok) { showToast("Запускаем VOXELIUM: WILDERNESS…"); return; }
  if (result.needsSetup) {
    const chosen = await window.voxelium.game.choose();
    if (chosen.ok) {
      result = await window.voxelium.game.launch();
      showToast(result.ok ? "Запускаем VOXELIUM: WILDERNESS…" : result.error);
    } else if (!chosen.canceled) showToast(chosen.error);
    return;
  }
  showToast(result.error);
});
window.voxelium?.game?.path().then(({ exe }) => {
  if (exe) $(".hero-note").innerHTML = '<span class="pulse"></span> VOXELIUM: WILDERNESS подключена к лаунчеру';
});

$("#versionSelect").addEventListener("change", (event) => {
  showToast("Настройки эпизодов появятся в следующем обновлении.");
});

setAccount(null);

if (window.voxelium) document.title = window.voxelium.appName;
