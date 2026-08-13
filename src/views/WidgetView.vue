<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { saveTimeEntry } from "@/services/timeEntries";
import { listProjects } from "@/services/projects";
import { useAppStore } from "@/stores/app";

const app = useAppStore();
const now = ref(Date.now());
const isSaving = ref(false);
const transparency = ref(Number(localStorage.getItem("pit-widget-transparency") ?? "0"));
const projectName = ref("");
let intervalId: ReturnType<typeof setInterval> | undefined;
const elapsed = computed(() => app.elapsedSeconds(now.value));
const formattedTime = computed(() => new Date(elapsed.value * 1000).toISOString().slice(11, 19));
const earned = computed(() => Math.round((elapsed.value / 3600) * (app.hourlyRate ?? 0)));
const displayedProjectName = computed(() => app.activeProjectName || projectName.value || "Проект не указан");
const money = (amount: number) => new Intl.NumberFormat("ru-RU", { style: "currency", currency: app.currencyCode, maximumFractionDigits: 2 }).format(amount / 100);
function toggle() { if (app.isTimerRunning) app.pause(); else app.resume(); now.value = Date.now(); }
async function finish() { const session = app.finish(); if (!session) return; isSaving.value = true; try { await saveTimeEntry(session); } finally { isSaving.value = false; } }
watch(transparency, (value) => localStorage.setItem("pit-widget-transparency", String(value)));
async function loadProjectName() {
  if (!app.activeProjectId) { projectName.value = ""; return; }
  const project = (await listProjects()).find((item) => item.id === app.activeProjectId);
  projectName.value = project?.name ?? "";
}
watch(() => app.activeProjectId, loadProjectName, { immediate: true });
onMounted(() => {
  [document.documentElement, document.body, document.querySelector("#app")].forEach((element) => element?.classList.add("widget-root"));
  intervalId = setInterval(() => { app.hydrate(); now.value = Date.now(); }, 1000);
});
onBeforeUnmount(() => {
  if (intervalId) clearInterval(intervalId);
  [document.documentElement, document.body, document.querySelector("#app")].forEach((element) => element?.classList.remove("widget-root"));
});
</script>

<template>
  <main class="widget" :style="{ '--glass-alpha': String(0.94 - transparency * 0.0044) }">
    <header data-tauri-drag-region><span data-tauri-drag-region>PIT · мини-таймер</span><button aria-label="Закрыть" @click="getCurrentWindow().close()">×</button></header>
    <template v-if="app.hasActiveTimer">
      <div class="project-info"><strong class="project-name">{{ displayedProjectName }}</strong></div>
      <output>{{ formattedTime }}</output>
      <strong>{{ money(earned) }}</strong>
      <footer><button class="pause" @click="toggle">{{ app.isTimerRunning ? "Пауза" : "Продолжить" }}</button><button :disabled="isSaving" @click="finish">Завершить</button></footer>
    </template>
    <p v-else class="empty">Таймер не запущен. Откройте основной экран PIT, чтобы начать сессию.</p>
    <label class="transparency-control">Прозрачность<input v-model.number="transparency" type="range" min="0" max="100" step="1" aria-label="Прозрачность мини-виджета" /></label>
  </main>
</template>

<style scoped>
.widget { width: 100vw; height: 100vh; overflow: hidden; display: flex; flex-direction: column; padding: 0 16px 16px; background: rgb(32 58 91 / var(--glass-alpha)); backdrop-filter: blur(16px) saturate(125%); -webkit-backdrop-filter: blur(16px) saturate(125%); color: #fff; user-select: none; }
.widget header { display: flex; flex: 0 0 45px; justify-content: space-between; align-items: center; border-bottom: 1px solid #7189a855; color: #c4d1e2; font-size: 11px; font-weight: 700; }
.widget header button { border: 0; background: transparent; color: #d8e2f0; font-size: 20px; line-height: 1; }
.project-info { min-height: 18px; margin: 10px 0 5px; text-align: center; }.project-name { overflow: hidden; display: block; color: #fff; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 750; line-height: 1.25; }
.widget output { display: block; font-size: 40px; line-height: 1; letter-spacing: -0.07em; font-variant-numeric: tabular-nums; }
.widget output, .widget strong { text-align: center; }.widget strong { display: block; margin-top: 4px; color: #c6d9f2; font-size: 15px; }
.widget footer { display: flex; gap: 8px; margin-top: 10px; }
.widget footer button { flex: 1; border: 0; border-radius: 8px; padding: 9px; background: #496382; color: #fff; font-size: 12px; font-weight: 800; }
.widget footer .pause { background: #bdd6f2; color: #293f5d; }
.empty { align-self: center; margin: auto 0; color: #d8e2f0; text-align: center; font-size: 13px; line-height: 1.45; }
.transparency-control { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 10px; margin-top: auto; padding-top: 8px; border-top: 1px solid #b9cbe140; color: #d8e2f0; font-size: 11px; font-weight: 700; }.transparency-control input { width: 100%; accent-color: #bdd6f2; }
:global(html.widget-root), :global(body.widget-root), :global(#app.widget-root) { width: 100%; height: 100%; overflow: hidden; background: transparent !important; }
</style>
