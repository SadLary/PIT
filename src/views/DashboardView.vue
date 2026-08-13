<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import PageHeader from "@/components/PageHeader.vue";
import ProjectModal from "@/components/ProjectModal.vue";
import {
  archiveProject,
  createProject,
  deleteProject,
  listClients,
  listProjects,
  updateProject,
} from "@/services/projects";
import type { Client, Project, ProjectInput } from "@/types/domain";
import { useAppStore } from "@/stores/app";
import { getFinancialRadar, type FinancialRadar, type RadarPeriod } from "@/services/analytics";
import { listReceivables, type ReceivableInvoice } from "@/services/payments";

const projects = ref<Project[]>([]);
const router = useRouter();
const app = useAppStore();
const clients = ref<Client[]>([]);
const isLoading = ref(true);
const isSaving = ref(false);
const errorMessage = ref("");
const editedProject = ref<Project | null>(null);
const isFormOpen = ref(false);
const radar = ref<FinancialRadar>({ readyToInvoice: [], expected: [], overdue: [] });
const radarPeriod = ref<RadarPeriod>("month");
const receivables = ref<ReceivableInvoice[]>([]);

const totalEarned = computed(() =>
  projects.value.reduce((sum, project) => sum + project.earnedAmount, 0),
);
const trackedSeconds = computed(() =>
  projects.value.reduce((sum, project) => sum + project.trackedSeconds, 0),
);
const displayHours = computed(() => formatDuration(trackedSeconds.value));
const paymentAlerts = computed(() => {
  const limit = new Date();
  limit.setDate(limit.getDate() + 3);
  const limitDate = limit.toISOString().slice(0, 10);
  return receivables.value
    .filter((invoice) => invoice.status === "overdue" || (invoice.dueDate && invoice.dueDate <= limitDate && invoice.status !== "paid"))
    .slice(0, 4);
});

function formatMoney(amount: number, currency = "RUB") {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount / 100);
}

function radarAmount(items: { currencyCode: string; amount: number }[]) {
  if (!items.length) return "0 ₽";
  return items.map((item) => formatMoney(item.amount, item.currencyCode)).join(" · ");
}

async function loadRadar() {
  radar.value = await getFinancialRadar(radarPeriod.value);
}

function formatDuration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  if (hours > 0) return `${hours} ч ${minutes} мин`;
  if (minutes > 0) return `${minutes} мин ${remainingSeconds} сек`;
  return `${remainingSeconds} сек`;
}

function formatRate(project: Project) {
  if (project.billingType !== "hourly" || project.hourlyRate === null)
    return project.billingType === "fixed"
      ? "Фиксированный бюджет"
      : "Дневная ставка";
  return `${formatMoney(project.hourlyRate, project.currencyCode)} / час`;
}

async function loadData() {
  isLoading.value = true;
  errorMessage.value = "";
  try {
    [projects.value, clients.value, radar.value, receivables.value] = await Promise.all([
      listProjects(),
      listClients(),
      getFinancialRadar(radarPeriod.value),
      listReceivables(),
    ]);
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : "Не удалось загрузить проекты.";
  } finally {
    isLoading.value = false;
  }
}

function openCreate() {
  editedProject.value = null;
  isFormOpen.value = true;
}
function openEdit(project: Project) {
  editedProject.value = project;
  isFormOpen.value = true;
}
function closeForm() {
  if (!isSaving.value) isFormOpen.value = false;
}

async function saveProject(input: ProjectInput) {
  isSaving.value = true;
  try {
    if (editedProject.value)
      await updateProject(
        editedProject.value.id,
        input,
        editedProject.value.hourlyRate,
      );
    else await createProject(input);
    isFormOpen.value = false;
    await loadData();
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : "Не удалось сохранить проект.";
  } finally {
    isSaving.value = false;
  }
}

async function archive(project: Project) {
  if (!window.confirm(`Архивировать проект «${project.name}»?`)) return;
  await archiveProject(project.id);
  await loadData();
}

async function remove(project: Project) {
  if (
    !window.confirm(
      `Удалить проект «${project.name}»? Записи времени останутся без проекта.`,
    )
  )
    return;
  await deleteProject(project.id);
  await loadData();
}

function startTimer(project: Project) {
  app.startForProject(project);
  router.push("/timer");
}


onMounted(loadData);
watch(radarPeriod, loadRadar);
</script>

<template>
  <PageHeader
    eyebrow="Проекты"
    title="Ваше рабочее пространство"
    description="Управляйте проектами, ставками и временем в одном месте."
  />
  <section class="dashboard-actions">
    <button class="clients-button" @click="router.push('/clients')">Клиенты</button>
    <button class="primary-button" @click="openCreate">+ Новый проект</button>
  </section>
  <section class="metrics" aria-label="Сводка">
    <article class="metric-card">
      <span>Активные проекты</span><strong>{{ projects.length }}</strong
      ><small>в работе сейчас</small>
    </article>
    <article class="metric-card">
      <span>Учтено времени</span><strong>{{ displayHours }}</strong
      ><small>по активным проектам</small>
    </article>
    <article class="metric-card">
      <span>Заработано</span><strong>{{ formatMoney(totalEarned) }}</strong
      ><small>на основании сохранённых сессий</small>
    </article>
  </section>
  <section class="radar-section">
    <div class="section-heading">
      <div><h2>Финансовый радар</h2><p>Суммы не смешиваются между валютами.</p></div>
      <div class="period-switch" aria-label="Период радара"><button :class="{ active: radarPeriod === 'week' }" @click="radarPeriod = 'week'">Неделя</button><button :class="{ active: radarPeriod === 'month' }" @click="radarPeriod = 'month'">Месяц</button><button :class="{ active: radarPeriod === 'year' }" @click="radarPeriod = 'year'">Год</button><button :class="{ active: radarPeriod === 'all' }" @click="radarPeriod = 'all'">Всё время</button></div>
    </div>
    <div class="radar-grid">
      <article class="radar-card">
        <span>Можно выставить</span>
        <strong>{{ radarAmount(radar.readyToInvoice) }}</strong>
        <small>оплачиваемое время без инвойса</small>
      </article>
      <article class="radar-card">
        <span>Ожидается</span>
        <strong>{{ radarAmount(radar.expected) }}</strong>
        <small>остаток по неоплаченным инвойсам</small>
      </article>
      <article class="radar-card overdue">
        <span>Просрочено</span>
        <strong>{{ radarAmount(radar.overdue) }}</strong>
        <small>инвойсы с истёкшим сроком</small>
      </article>
    </div>
  </section>
  <section v-if="paymentAlerts.length" class="payment-alert card">
    <div>
      <h2>Требуют внимания</h2>
      <p>Проверьте инвойсы с близким сроком оплаты.</p>
    </div>
    <div class="alert-list">
      <article v-for="invoice in paymentAlerts" :key="invoice.id">
        <span :class="invoice.status === 'overdue' ? 'late' : ''">{{ invoice.status === "overdue" ? "Просрочен" : `Срок: ${invoice.dueDate}` }}</span>
        <strong>{{ invoice.number }} · {{ invoice.clientName || "Без клиента" }}</strong>
      </article>
    </div>
    <button class="primary-button" @click="router.push('/payments')">Открыть оплаты</button>
  </section>
  <section class="section-heading">
    <div>
      <h2>Активные проекты</h2>
      <p>Каждый проект может иметь собственную ставку и клиента.</p>
    </div>
  </section>
  <p v-if="errorMessage" class="error-message">{{ errorMessage }}</p>
  <section v-if="isLoading" class="card empty-state">
    Загружаем проекты…
  </section>
  <section v-else-if="!projects.length" class="card empty-state">
    <div>
      <strong>Создайте первый проект</strong>
      <p>Добавьте клиента и ставку — после этого можно запускать таймер.</p>
      <button class="primary-button" @click="openCreate">+ Новый проект</button>
    </div>
  </section>
  <section v-else class="project-grid">
    <article v-for="project in projects" :key="project.id" class="project-card">
      <span class="project-dot" :style="{ background: project.color }"></span>
      <p>{{ project.clientName || "Без клиента" }}</p>
      <h3>{{ project.name }}</h3>
      <span class="rate">{{ formatRate(project) }}</span>
      <div class="project-stats">
        <span>{{ formatDuration(project.trackedSeconds) }}</span
        ><strong>{{
          formatMoney(project.earnedAmount, project.currencyCode)
        }}</strong>
      </div>
      <div class="project-actions">
        <button class="start-link" @click="startTimer(project)">
          Запустить таймер →</button
        ><button @click="openEdit(project)">Изменить</button
        ><button @click="archive(project)">В архив</button
        ><button class="delete" @click="remove(project)">Удалить</button>
      </div>
    </article>
  </section>
  <Transition name="modal">
    <ProjectModal
      v-if="isFormOpen"
      :project="editedProject"
      :clients="clients"
      :saving="isSaving"
      @close="closeForm"
      @save="saveProject"
    />
  </Transition>
</template>

<style scoped>
.metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin-bottom: 46px;
}
.dashboard-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin: -15px 0 34px; }
.dashboard-actions button { width: 100%; }
.clients-button {
  border: 1px solid #c8d5e5;
  border-radius: 10px;
  padding: 11px 15px;
  background: #fff;
  color: #3c638f;
  font-weight: 700;
}
.metric-card {
  background: #fff;
  border: 1px solid #dce5f0;
  border-radius: 15px;
  padding: 19px 20px;
  display: grid;
  gap: 8px;
}
.metric-card span {
  color: #71849e;
  font-size: 13px;
}
.metric-card strong {
  font-size: 25px;
  letter-spacing: -0.04em;
}
.metric-card small {
  color: #6c86a8;
}
.section-heading {
  margin-bottom: 18px;
}
.section-heading h2 {
  margin: 0;
  font-size: 21px;
  letter-spacing: -0.03em;
}
.section-heading p {
  margin: 5px 0 0;
  color: #71849e;
  font-size: 13px;
}
.radar-section {
  margin-bottom: 43px;
}
.radar-section .section-heading {
  margin-bottom: 14px;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
}
.period-switch {
  display: flex;
  border: 1px solid #dce5f0;
  border-radius: 9px;
  padding: 3px;
  background: #fff;
}
.period-switch button {
  border: 0;
  border-radius: 6px;
  padding: 6px 9px;
  background: transparent;
  color: #607a99;
  font-size: 11px;
  font-weight: 700;
}
.period-switch button.active {
  background: #e7f0fb;
  color: #3e6f9f;
}
.radar-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.radar-card {
  display: grid;
  gap: 7px;
  border: 1px solid #dce8e2;
  border-radius: 15px;
  padding: 18px 20px;
  background: #fbfcff;
}
.radar-card span,
.radar-card small {
  color: #71849e;
  font-size: 12px;
}
.radar-card strong {
  font-size: 19px;
  letter-spacing: -0.03em;
}
.radar-card.overdue {
  border-color: #f1d5ce;
}
.radar-card.overdue strong {
  color: #a54332;
}
.payment-alert {
  display: grid;
  grid-template-columns: minmax(180px, 0.7fr) minmax(240px, 1.3fr) auto;
  align-items: center;
  gap: 20px;
  margin-bottom: 30px;
  border-color: #f1dfbc;
}
.payment-alert h2 {
  margin: 0;
  font-size: 17px;
}
.payment-alert p {
  margin: 5px 0 0;
  color: #71849e;
  font-size: 12px;
}
.alert-list {
  display: grid;
  gap: 7px;
}
.alert-list article {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 12px;
}
.alert-list span {
  border-radius: 99px;
  padding: 3px 7px;
  background: #f4edc7;
  color: #79641c;
  font-size: 10px;
  font-weight: 700;
}
.alert-list span.late {
  background: #fce7e3;
  color: #a54332;
}
.project-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.project-card {
  position: relative;
  background: #fff;
  border: 1px solid #dce5f0;
  padding: 20px;
  border-radius: 16px;
}
.project-dot {
  position: absolute;
  top: 21px;
  right: 20px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
.project-card p {
  margin: 0;
  color: #71849e;
  font-size: 12px;
}
.project-card h3 {
  margin: 8px 0 6px;
  font-size: 17px;
  letter-spacing: -0.025em;
}
.rate {
  color: #607894;
  font-size: 12px;
}
.project-stats {
  display: grid;
  gap: 3px;
  margin-top: 23px;
}
.project-stats span {
  color: #7388a3;
  font-size: 12px;
}
.project-stats strong {
  font-size: 17px;
}
.project-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 11px;
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid #edf2f8;
}
.project-actions button {
  border: 0;
  padding: 0;
  background: none;
  color: #607a99;
  font-size: 11px;
}
.project-actions .delete {
  color: #b34e4e;
}
.start-link {
  width: 100%;
  border: 0;
  padding: 0;
  background: none;
  text-align: left;
  color: #3e6f9f;
  text-decoration: none;
  font-size: 13px;
  font-weight: 750;
}
.empty-state {
  display: grid;
  min-height: 250px;
  place-items: center;
  text-align: center;
  color: #71849e;
}
.empty-state strong {
  display: block;
  color: #273b55;
  font-size: 19px;
}
.empty-state p {
  max-width: 340px;
  margin: 8px auto 19px;
  font-size: 13px;
}
.error-message {
  margin: -2px 0 17px;
  color: #b64c4c;
  font-weight: 700;
  font-size: 13px;
}
@media (max-width: 980px) {
  .metrics,
  .project-grid,
  .radar-grid {
    grid-template-columns: 1fr;
  }
  .payment-alert {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 550px) { .dashboard-actions { grid-template-columns: 1fr; } }
</style>
