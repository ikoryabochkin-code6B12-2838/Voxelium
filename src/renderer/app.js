const $ = (selector) => document.querySelector(selector);
const toast = $("#toast");
let toastTimer;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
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

document.querySelectorAll(".nav-item[data-page]").forEach((item) => {
  item.addEventListener("click", () => openPage(item.dataset.page));
});

$("#ramSlider").addEventListener("input", (event) => {
  $("#ramValue").textContent = event.target.value + " GB";
});

$("#versionsButton").addEventListener("click", () => openPage("versions"));
$("#backHome").addEventListener("click", () => openPage("home"));

$("#loginButton").addEventListener("click", () => {
  showToast("Вход Microsoft подключим следующим этапом.");
});

$("#playButton").addEventListener("click", () => {
  showToast("Сначала подключим авторизацию и установку Minecraft.");
});

$("#versionSelect").addEventListener("change", (event) => {
  showToast("Выбрана версия " + event.target.value + ". Установка появится позже.");
});

if (window.voxelium) {
  document.title = window.voxelium.appName;
}
