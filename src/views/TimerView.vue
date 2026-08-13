<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import PageHeader from "@/components/PageHeader.vue";
import ProjectModal from "@/components/ProjectModal.vue";
import { archiveProject, deleteProject, listClients, listProjects, updateProject } from "@/services/projects";
import { loadUserProfile, type UserProfile } from "@/services/settings";
import { saveBreakTime, saveTimeEntry } from "@/services/timeEntries";
import { listTimeEntries, type TimeEntry } from "@/services/timeEntries";
import { useRouter } from "vue-router";
import { useAppStore } from "@/stores/app";
import type { Client, Project, ProjectInput } from "@/types/domain";
import { invoke } from "@tauri-apps/api/core";

const app = useAppStore();
const projects = ref<Project[]>([]);
const clients = ref<Client[]>([]);
const recentSessions = ref<TimeEntry[]>([]);
const router = useRouter();
const selectedProjectId = ref("");
const now = ref(Date.now());
const isSaving = ref(false);
const message = ref("");
const idleSettings = ref<UserProfile | null>(null);
const idleCandidateSeconds = ref(0);
const showIdleDialog = ref(false);
const showRecentSessions = ref(false);
const showRecentProjects = ref(false);
const editedProject = ref<Project | null>(null);
const showProjectForm = ref(false);
const isProjectSaving = ref(false);
let intervalId: ReturnType<typeof setInterval> | undefined;
let idleIntervalId: ReturnType<typeof setInterval> | undefined;
let isCheckingIdle = false;

const activeProject = computed(() =>
  projects.value.find((project) => project.id === app.activeProjectId),
);
const elapsedSeconds = computed(() => app.elapsedSeconds(now.value));
const formattedTime = computed(() =>
  new Date(elapsedSeconds.value * 1000).toISOString().slice(11, 19),
);
const earned = computed(() =>
  Math.round((elapsedSeconds.value / 3600) * (app.hourlyRate ?? 0)),
);
const isFixedProject = computed(() => activeProject.value?.billingType === "fixed");
const displayedEarned = computed(() =>
  isFixedProject.value ? activeProject.value?.budgetAmount ?? 0 : earned.value,
);
const formatMoney = (amount: number, currency = "RUB") =>
  new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount / 100);

function duration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? `${hours} ч ${minutes} мин` : minutes ? `${minutes} мин` : `${seconds} сек`;
}
function sessionDate(value: string) {
  return new Date(value).toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" });
}
function projectRate(project: Project) {
  return project.billingType === "fixed" ? "Фиксированный бюджет" : project.hourlyRate ? `${formatMoney(project.hourlyRate, project.currencyCode)} / час` : "Ставка не задана";
}

function tick() {
  now.value = Date.now();
}
function formatIdleDuration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} мин` : `${Math.floor(minutes / 60)} ч ${minutes % 60} мин`;
}
async function checkIdle() {
  if (
    isCheckingIdle ||
    !idleSettings.value?.idleDetectionEnabled ||
    !app.isTimerRunning
  )
    return;
  isCheckingIdle = true;
  try {
    const seconds = await invoke<number>("get_idle_seconds");
    const threshold = Math.max(1, idleSettings.value.idleThresholdMinutes) * 60;
    if (seconds >= threshold) {
      idleCandidateSeconds.value = Math.max(idleCandidateSeconds.value, seconds);
    } else if (idleCandidateSeconds.value >= threshold && document.hasFocus()) {
      showIdleDialog.value = true;
    }
  } catch {
    // The feature is optional; lack of OS support must not interrupt the timer.
  } finally {
    isCheckingIdle = false;
  }
}
async function resolveIdle(action: "keep" | "exclude" | "break") {
  const seconds = idleCandidateSeconds.value;
  if ((action === "exclude" || action === "break") && seconds) {
    const endedAt = Date.now();
    const projectId = app.activeProjectId;
    app.discardIdle(seconds, endedAt);
    if (action === "break" && projectId) {
      await saveBreakTime({ projectId, endedAt, durationSeconds: seconds });
      message.value = "Простой сохранён как неоплачиваемый перерыв.";
    } else {
      message.value = "Время простоя исключено из текущей сессии.";
    }
  }
  idleCandidateSeconds.value = 0;
  showIdleDialog.value = false;
  tick();
}
function startSelectedProject() {
  const project = projects.value.find(
    (item) => item.id === selectedProjectId.value,
  );
  if (!project) return;
  app.startForProject(project);
  message.value = "";
  tick();
}
async function startProject(project: Project) {
  if (app.hasActiveTimer && app.activeProjectId !== project.id) {
    const previousSession = app.finish();
    if (previousSession) {
      isSaving.value = true;
      try {
        await saveTimeEntry(previousSession);
        recentSessions.value = (await listTimeEntries()).slice(0, 5);
      } catch (error) {
        message.value = error instanceof Error ? error.message : "Не удалось сохранить текущую рабочую сессию.";
        return;
      } finally {
        isSaving.value = false;
      }
    }
  }
  app.startForProject(project);
  message.value = "";
  tick();
}
function openProjectEdit(project: Project) {
  editedProject.value = project;
  showProjectForm.value = true;
}
function closeProjectEdit() {
  if (!isProjectSaving.value) showProjectForm.value = false;
}
async function saveProject(input: ProjectInput) {
  if (!editedProject.value) return;
  isProjectSaving.value = true;
  try {
    await updateProject(editedProject.value.id, input, editedProject.value.hourlyRate);
    showProjectForm.value = false;
    await loadProjects();
  } finally {
    isProjectSaving.value = false;
  }
}
async function archive(project: Project) {
  if (!confirm(`Архивировать проект «${project.name}»?`)) return;
  await archiveProject(project.id);
  await loadProjects();
}
async function removeProject(project: Project) {
  if (!confirm(`Удалить проект «${project.name}»? Записи времени останутся без проекта.`)) return;
  await deleteProject(project.id);
  await loadProjects();
}
async function loadProjects() {
  [projects.value, clients.value] = await Promise.all([listProjects(), listClients()]);
}
function toggleTimer() {
  if (app.isTimerRunning) app.pause();
  else app.resume();
  tick();
}
async function finishTimer() {
  const session = app.finish();
  if (!session) return;
  isSaving.value = true;
  try {
    await saveTimeEntry(session);
    recentSessions.value = (await listTimeEntries()).slice(0, 5);
    message.value = "Рабочая сессия сохранена в проект.";
  } catch (error) {
    message.value =
      error instanceof Error
        ? error.message
        : "Не удалось сохранить рабочую сессию.";
  } finally {
    isSaving.value = false;
    tick();
  }
}

onMounted(async () => {
  [idleSettings.value, recentSessions.value] = await Promise.all([
    loadUserProfile(),
    listTimeEntries(),
  ]);
  await loadProjects();
  recentSessions.value = recentSessions.value.slice(0, 5);
  intervalId = setInterval(tick, 1000);
  idleIntervalId = setInterval(checkIdle, 15_000);
  window.addEventListener("focus", checkIdle);
  tick();
});
onBeforeUnmount(() => {
  if (intervalId) clearInterval(intervalId);
  if (idleIntervalId) clearInterval(idleIntervalId);
  window.removeEventListener("focus", checkIdle);
});
</script>

<template>
  <PageHeader
    eyebrow="Учёт времени"
    title="Таймер"
    description="Время продолжает идти, даже если вы переходите на другую вкладку PIT."
  />
  <section class="timer-card">
    <Transition name="timer-state" mode="out-in">
      <div v-if="!app.hasActiveTimer" key="setup">
        <p class="timer-project">Выберите проект для новой рабочей сессии</p>
        <select v-model="selectedProjectId" class="project-select">
          <option value="">Выберите проект</option>
          <option
            v-for="project in projects"
            :key="project.id"
            :value="project.id"
          >
            {{ project.name
            }}{{ project.clientName ? ` · ${project.clientName}` : "" }}
          </option>
        </select>
        <button
          class="timer-button"
          :disabled="!selectedProjectId"
          @click="startSelectedProject"
        >
          Начать работу
        </button>
      </div>
      <div v-else key="active">
        <p class="timer-project">
          <span :style="{ background: activeProject?.color ?? '#bdd6f2' }"></span
          >Сейчас вы работаете над проектом
        </p>
        <h2>{{ app.activeProjectName }}</h2>
        <output class="clock">{{ formattedTime }}</output>
        <p class="earned-label">{{ isFixedProject ? "Работаешь ради" : "Заработано за сессию" }}</p>
        <strong class="earned">{{
          formatMoney(displayedEarned, app.currencyCode)
        }}</strong>
        <p class="rate">
          {{
            isFixedProject
              ? "Время — деньги"
              : app.hourlyRate
              ? `Ставка: ${formatMoney(app.hourlyRate, app.currencyCode)} / час`
              : "Ставка не задана"
          }}
        </p>
        <div class="timer-actions">
          <button
            class="timer-button"
            :class="{ running: app.isTimerRunning }"
            @click="toggleTimer"
          >
            {{ app.isTimerRunning ? "Поставить на паузу" : "Продолжить работу" }}
          </button>
          <button class="stop-button" :disabled="isSaving" @click="finishTimer">
            {{ isSaving ? "Сохраняем…" : "Завершить и сохранить" }}
          </button>
        </div>
      </div>
    </Transition>
  </section>
  <p v-if="message" class="timer-message" role="status">{{ message }}</p>
  <section class="quick-lists">
    <section class="quick-list" :class="{ open: showRecentSessions }">
      <header><button class="quick-toggle" @click="showRecentSessions = !showRecentSessions"><span>Рабочие сессии</span><span class="chevron">▾</span></button><button class="all-link" @click="router.push('/time')">Все сессии</button></header>
      <div class="quick-list-content"><div class="session-list"><article v-for="session in recentSessions" :key="session.id" class="session-row"><span class="session-dot" :style="{ background: session.projectColor || '#bdd6f2' }"></span><div><strong>{{ session.projectName || "Без проекта" }}</strong><p>{{ sessionDate(session.startedAt) }} · {{ session.description || "Без комментария" }}</p></div><span class="session-duration">{{ duration(session.durationSeconds) }}</span><strong class="session-amount">{{ session.isBillable ? formatMoney(session.amount, session.currencyCode) : "Не оплачивается" }}</strong></article><p v-if="!recentSessions.length" class="empty-list">Сессий пока нет.</p></div></div>
    </section>
    <section class="quick-list" :class="{ open: showRecentProjects }">
      <header><button class="quick-toggle" @click="showRecentProjects = !showRecentProjects"><span>Проекты</span><span class="chevron">▾</span></button><button class="all-link" @click="router.push('/')">Все проекты</button></header>
      <div class="quick-list-content"><div class="quick-project-grid"><article v-for="project in projects.slice(0, 5)" :key="project.id" class="quick-project-card"><span class="project-dot" :style="{ background: project.color }"></span><p>{{ project.clientName || "Без клиента" }}</p><h3>{{ project.name }}</h3><span class="quick-rate">{{ projectRate(project) }}</span><div class="quick-project-stats"><span>{{ duration(project.trackedSeconds) }}</span><strong>{{ formatMoney(project.earnedAmount, project.currencyCode) }}</strong></div><div class="quick-project-actions"><button class="start-link" @click="startProject(project)">Запустить таймер →</button><button @click="openProjectEdit(project)">Изменить</button><button @click="archive(project)">В архив</button><button class="delete" @click="removeProject(project)">Удалить</button></div></article><p v-if="!projects.length" class="empty-list">Проектов пока нет.</p></div></div>
    </section>
  </section>
  <Transition name="modal">
    <div v-if="showIdleDialog" class="idle-backdrop">
      <section class="idle-dialog" role="dialog" aria-modal="true" aria-labelledby="idle-title">
      <p class="eyebrow">Контроль простоя</p>
      <h2 id="idle-title">Похоже, вас не было {{ formatIdleDuration(idleCandidateSeconds) }}</h2>
      <p>Как учесть это время в текущей рабочей сессии?</p>
      <div class="idle-actions">
        <button @click="resolveIdle('keep')">Оставить как работу</button>
        <button @click="resolveIdle('exclude')">Исключить</button>
        <button class="primary-button" @click="resolveIdle('break')">Записать как перерыв</button>
      </div>
      </section>
    </div>
  </Transition>
  <Transition name="modal"><ProjectModal v-if="showProjectForm" :project="editedProject" :clients="clients" :saving="isProjectSaving" @close="closeProjectEdit" @save="saveProject" /></Transition>
</template>

<style scoped>
.timer-card {
  max-width: 680px;
  margin: 35px auto;
  padding: 48px 30px 32px;
  text-align: center;
  background: #314866;
  color: white;
  border-radius: 24px;
  box-shadow: 0 20px 45px #203b6529;
}
.timer-project {
  margin: 0;
  color: #d8e2f0;
  font-size: 14px;
}
.timer-project span {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
  margin-right: 8px;
}
.timer-card h2 {
  margin: 8px 0 0;
  font-size: 23px;
}
.clock {
  display: block;
  margin: 25px 0;
  font-size: clamp(58px, 11vw, 94px);
  line-height: 1;
  letter-spacing: -0.08em;
  font-variant-numeric: tabular-nums;
}
.earned-label {
  color: #b8c8dc;
  margin: 0;
  font-size: 13px;
}
.earned {
  display: block;
  font-size: 27px;
  margin-top: 5px;
  letter-spacing: -0.04em;
  color: #c6d9f2;
}
.rate {
  color: #b6c5d8;
  font-size: 12px;
  margin: 9px 0 32px;
}
.timer-button {
  border: 0;
  border-radius: 11px;
  padding: 14px 24px;
  background: #bdd6f2;
  color: #293f5d;
  font-size: 14px;
  font-weight: 800;
  min-width: 220px;
}
.timer-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.timer-button.running {
  background: #d7e1f0;
}
.timer-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
}
.timer-actions .timer-button {
  flex: 1;
  min-width: 0;
}
.stop-button {
  flex: 1;
  min-width: 0;
  border: 0;
  border-radius: 11px;
  padding: 14px 24px;
  background: #e1b5ad;
  color: #56322f;
  font-size: 14px;
  font-weight: 800;
  white-space: nowrap;
}
.stop-button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.project-select {
  display: block;
  width: min(100%, 400px);
  margin: 24px auto 18px;
  border: 1px solid #6f83a0;
  border-radius: 10px;
  appearance: none;
  padding: 12px 40px 12px 12px;
  background-color: #405b7d;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='m1 1 5 5 5-5' fill='none' stroke='%23ffffff' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 16px center;
  color: white;
}
.timer-message {
  margin: -15px auto 0;
  max-width: 680px;
  color: #3e6f9f;
  text-align: center;
  font-weight: 700;
  font-size: 13px;
}
.quick-lists { max-width: 800px; margin: 24px auto; display: grid; gap: 10px; }.quick-list { overflow: hidden; border: 1px solid #dbe4f0; border-radius: 12px; background: #fff; }.quick-list header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 16px; }.quick-toggle, .all-link { border: 0; background: transparent; color: #273b55; font-weight: 800; }.quick-toggle { display: inline-flex; align-items: center; gap: 8px; padding: 0; line-height: 1; }.all-link { color: #3e6f9f; font-size: 13px; }.chevron { display: inline-flex; align-items: center; justify-content: center; width: 12px; height: 12px; color: #52729a; font-size: 14px; line-height: 12px; transform: translateY(-1px); transition: transform 180ms ease; }.quick-list.open .chevron { transform: translateY(-1px) rotate(180deg); }.quick-list-content { display: grid; grid-template-rows: 0fr; opacity: 0; transition: grid-template-rows 220ms ease, opacity 160ms ease, padding 220ms ease; }.quick-list.open .quick-list-content { grid-template-rows: 1fr; opacity: 1; padding: 0 12px 12px; }.quick-list-content > * { min-height: 0; overflow: hidden; }.session-list { display: grid; gap: 5px; }.session-row { display: grid; grid-template-columns: 10px minmax(130px, 1fr) 90px 105px; align-items: center; gap: 12px; padding: 14px 16px; border: 1px solid #dce5f0; border-radius: 11px; background: #fefeff; }.session-dot, .project-dot { width: 9px; height: 9px; border-radius: 50%; }.session-row p { margin: 4px 0 0; color: #71849e; font-size: 12px; }.session-duration { color: #607a99; font-size: 13px; }.session-amount { text-align: right; font-size: 14px; }.quick-project-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }.quick-project-card { position: relative; display: grid; gap: 8px; padding: 20px; border: 1px solid #dce5f0; border-radius: 15px; background: #fff; box-shadow: 0 3px 18px #26466f10; }.quick-project-card .project-dot { position: absolute; top: 22px; right: 21px; }.quick-project-card p { margin: 0; color: #71849e; font-size: 13px; }.quick-project-card h3 { margin: 0; font-size: 18px; }.quick-rate { color: #3e6f9f; font-size: 13px; }.quick-project-stats { display: grid; gap: 6px; margin-top: 8px; }.quick-project-stats span { color: #71849e; font-size: 12px; }.quick-project-stats strong { font-size: 18px; }.quick-project-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 5px; }.quick-project-actions button { border: 0; padding: 0; background: transparent; color: #52729a; font-size: 12px; }.quick-project-actions .start-link { width: 100%; color: #3e6f9f; text-align: left; font-weight: 750; }.quick-project-actions .delete { color: #b34e4e; }.empty-list { margin: 3px; color: #71849e; font-size: 13px; }
.timer-state-enter-active,
.timer-state-leave-active {
  transition: opacity 180ms ease, transform 180ms ease;
}
.timer-state-enter-from {
  opacity: 0;
  transform: translateY(10px);
}
.timer-state-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
.idle-backdrop {
  position: fixed;
  z-index: 30;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 20px;
  background: #1e365a66;
}
.idle-dialog {
  width: min(100%, 520px);
  border-radius: 18px;
  padding: 27px;
  background: #fff;
  box-shadow: 0 24px 80px #203b6540;
}
.idle-dialog h2 {
  margin: 0;
  color: #173c36;
  font-size: 23px;
}
.idle-dialog > p:not(.eyebrow) {
  color: #6d827b;
  line-height: 1.45;
}
.idle-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 9px;
  margin-top: 22px;
}
.idle-actions button:not(.primary-button) {
  border: 1px solid #c9d9d2;
  border-radius: 10px;
  padding: 11px 14px;
  background: #fff;
  color: #28584f;
  font-weight: 700;
}
@media (max-width: 560px) { .session-row { grid-template-columns: 9px 1fr; }.session-duration, .session-amount { grid-column: 2; text-align: left; }.timer-actions { flex-direction: column; }.timer-actions > * { width: 100%; } }
</style>
