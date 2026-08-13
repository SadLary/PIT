<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import PageHeader from "@/components/PageHeader.vue";
import { listProjects, restoreProject } from "@/services/projects";
import type { Project } from "@/types/domain";

const projects = ref<Project[]>([]);
const restoringId = ref<string | null>(null);
const isLoading = ref(true);

function money(amount: number, currency: string) {
  return new Intl.NumberFormat("ru-RU", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount / 100);
}
function duration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? `${hours} ч ${minutes} мин` : `${minutes} мин`;
}
function rate(project: Project) {
  return project.billingType === "fixed" ? "Фиксированный бюджет" : project.hourlyRate === null ? "Ставка не задана" : `${money(project.hourlyRate, project.currencyCode)} / час`;
}
async function load() {
  isLoading.value = true;
  try { projects.value = await listProjects("archived"); } finally { isLoading.value = false; }
}
async function restore(project: Project) {
  restoringId.value = project.id;
  try { await restoreProject(project.id); await load(); } finally { restoringId.value = null; }
}
onMounted(load);
</script>

<template>
  <PageHeader eyebrow="Проекты" title="Архивированные проекты" description="Здесь хранятся завершённые и приостановленные проекты." />
  <section v-if="isLoading" class="card empty-state">Загружаем архив…</section>
  <section v-else-if="!projects.length" class="card empty-state"><div><strong>Архив пока пуст</strong><p>Архивированные проекты будут отображаться здесь.</p></div></section>
  <section v-else class="project-grid">
    <article v-for="project in projects" :key="project.id" class="project-card">
      <span class="project-dot" :style="{ background: project.color }"></span>
      <p>{{ project.clientName || "Без клиента" }}</p>
      <h3>{{ project.name }}</h3>
      <span class="rate">{{ rate(project) }}</span>
      <div class="project-stats"><span>{{ duration(project.trackedSeconds) }}</span><strong>{{ money(project.earnedAmount, project.currencyCode) }}</strong></div>
      <div class="project-actions"><button class="restore-button" :disabled="restoringId === project.id" @click="restore(project)">{{ restoringId === project.id ? "Возвращаем…" : "Вернуть из архива" }}</button></div>
    </article>
  </section>
</template>

<style scoped>
.project-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(235px, 1fr)); gap: 16px; }
.project-card { position: relative; display: grid; gap: 10px; padding: 20px; border: 1px solid #dce5f0; border-radius: 15px; background: #fff; box-shadow: 0 3px 18px #26466f10; }.project-dot { position: absolute; top: 22px; right: 21px; width: 10px; height: 10px; border-radius: 50%; }.project-card p { margin: 0; color: #71849e; font-size: 13px; }.project-card h3 { margin: 0; color: #273b55; font-size: 18px; }.rate { color: #3e6f9f; font-size: 13px; }.project-stats { display: grid; gap: 6px; margin-top: 8px; }.project-stats span { color: #71849e; font-size: 12px; }.project-stats strong { font-size: 18px; }.project-actions { margin-top: 8px; }.restore-button { width: 100%; border: 1px solid #b8cbe3; border-radius: 9px; padding: 10px; background: #fff; color: #3c638f; font-weight: 750; }.restore-button:disabled { opacity: .6; }
.empty-state { display: grid; min-height: 190px; place-items: center; text-align: center; color: #71849e; }.empty-state strong { display: block; color: #273b55; font-size: 18px; }
</style>
