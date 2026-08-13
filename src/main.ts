import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import router from "./router";
import { initializeDatabase, isTauriRuntime } from "./services/database";
import { useAppStore } from "@/stores/app";
import { register } from "@tauri-apps/plugin-global-shortcut";
import { TIMER_HOTKEY } from "@/services/shortcuts";
import "./assets/main.css";

const app = createApp(App);
const pinia = createPinia();
app.use(pinia);
app.use(router);
app.mount("#app");

window.addEventListener("storage", (event) => {
  if (event.key === "pit-active-timer") useAppStore(pinia).hydrate();
});

if (isTauriRuntime()) {
  register(TIMER_HOTKEY, (event) => {
    if (event.state !== "Pressed") return;
    const timer = useAppStore(pinia);
    if (!timer.hasActiveTimer) return;
    if (timer.isTimerRunning) timer.pause();
    else timer.resume();
  }).catch((error: unknown) => {
    console.warn("Не удалось зарегистрировать горячую клавишу PIT.", error);
  });
  initializeDatabase().catch((error: unknown) => {
    console.error("Не удалось инициализировать локальную базу PIT.", error);
  });
}
