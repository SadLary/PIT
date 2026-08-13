<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import PageHeader from "@/components/PageHeader.vue";
import { listProjects } from "@/services/projects";
import {
  addManualTimeEntry,
  deleteTimeEntry,
  listTimeEntries,
  type TimeEntry,
} from "@/services/timeEntries";
import type { Project } from "@/types/domain";

const entries = ref<TimeEntry[]>([]);
const projects = ref<Project[]>([]);
const projectId = ref("");
const from = ref("");
const to = ref("");
const showForm = ref(false);
const saving = ref(false);
const message = ref("");
const form = ref({
  projectId: "",
  date: new Date().toISOString().slice(0, 10),
  durationMinutes: "",
  description: "",
  isBillable: true,
});
const totalSeconds = computed(() =>
  entries.value.reduce((sum, entry) => sum + entry.durationSeconds, 0),
);
const totalAmount = computed(() =>
  entries.value.reduce((sum, entry) => sum + entry.amount, 0),
);
function duration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return hours
    ? `${hours} ч ${minutes} мин`
    : minutes
      ? `${minutes} мин ${rest} сек`
      : `${rest} сек`;
}
function money(amount: number, currency = "RUB") {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount / 100);
}
function dateLabel(iso: string) {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}
function digitsOnly() { form.value.durationMinutes = form.value.durationMinutes.replace(/\D/g, ""); }
async function load() {
  entries.value = await listTimeEntries({
    projectId: projectId.value || undefined,
    from: from.value ? `${from.value}T00:00:00.000Z` : undefined,
    to: to.value ? `${to.value}T23:59:59.999Z` : undefined,
  });
}
async function saveManual() {
  const project = projects.value.find(
    (item) => item.id === form.value.projectId,
  );
  const minutes = Number(form.value.durationMinutes);
  if (!project || !minutes) return;
  saving.value = true;
  try {
    await addManualTimeEntry({
      projectId: project.id,
      date: form.value.date,
      durationMinutes: minutes,
      hourlyRate: project.hourlyRate,
      currencyCode: project.currencyCode,
      description: form.value.description,
      isBillable: form.value.isBillable,
    });
    showForm.value = false;
    form.value = {
      projectId: "",
      date: new Date().toISOString().slice(0, 10),
      durationMinutes: "",
      description: "",
      isBillable: true,
    };
    await load();
  } finally {
    saving.value = false;
  }
}
async function remove(entry: TimeEntry) {
  if (!window.confirm("Удалить эту запись времени?")) return;
  await deleteTimeEntry(entry.id);
  await load();
}
onMounted(async () => {
  projects.value = await listProjects();
  await load();
});
</script>

<template>
  <PageHeader
    eyebrow="Учёт времени"
    title="Время"
    description="Журнал сохранённых сессий и ручных записей."
    ><template #actions
      ><button class="primary-button" @click="showForm = true">
        + Добавить время
      </button></template
    ></PageHeader
  >
  <section class="summary">
    <article>
      <span>Учтено</span><strong>{{ duration(totalSeconds) }}</strong>
    </article>
    <article>
      <span>Заработано</span><strong>{{ money(totalAmount) }}</strong>
    </article>
    <article>
      <span>Записей</span><strong>{{ entries.length }}</strong>
    </article>
  </section>
  <section class="filters card">
    <select v-model="projectId" aria-label="Проект" @change="load">
      <option value="">Все проекты</option>
      <option v-for="project in projects" :key="project.id" :value="project.id">
        {{ project.name }}
      </option>
    </select><label>С <input v-model="from" type="date" @change="load" /></label
    ><label>По <input v-model="to" type="date" @change="load" /></label
    ><button
      class="reset"
      @click="
        projectId = '';
        from = '';
        to = '';
        load();
      "
    >
      Сбросить
    </button>
  </section>
  <section v-if="!entries.length" class="card empty">
    <div>
      <strong>Записей пока нет</strong>
      <p>Завершите сессию таймера или добавьте время вручную.</p>
    </div>
  </section>
  <section v-else class="entries card">
    <article v-for="entry in entries" :key="entry.id">
      <span
        class="dot"
        :style="{ background: entry.projectColor || '#9eb3ad' }"
      ></span>
      <div>
        <strong>{{ entry.projectName || "Удалённый проект" }}</strong>
        <p>
          {{ dateLabel(entry.startedAt) }} ·
          {{ entry.description || "Без комментария" }}
        </p>
      </div>
      <span class="entry-duration">{{ duration(entry.durationSeconds) }}</span
      ><strong class="amount">{{
        entry.isBillable
          ? money(entry.amount, entry.currencyCode)
          : "Не оплачивается"
      }}</strong
      ><button class="delete" @click="remove(entry)">Удалить</button>
    </article>
  </section>
  <Transition name="modal">
    <div v-if="showForm" class="backdrop" @mousedown.self="showForm = false">
      <form class="manual-form" @submit.prevent="saveManual">
      <header>
        <h2>Добавить время</h2>
        <button type="button" @click="showForm = false">×</button>
      </header>
      <label
        >Проект<select v-model="form.projectId" required>
          <option value="">Выберите проект</option>
          <option
            v-for="project in projects"
            :key="project.id"
            :value="project.id"
          >
            {{ project.name }}
          </option>
        </select></label
      >
      <div class="form-grid">
        <label>Дата<input v-model="form.date" type="date" required /></label
        ><label
          >Минуты<input
            v-model="form.durationMinutes"
            inputmode="numeric"
            placeholder="90"
            required
            @input="digitsOnly"
        /></label>
      </div>
      <label
        >Комментарий<input
          v-model="form.description"
          placeholder="Что было сделано" /></label
      ><label class="check"
        ><input v-model="form.isBillable" type="checkbox" /> Оплачиваемое
        время</label
      >
      <footer>
        <button type="button" class="reset" @click="showForm = false">
          Отмена</button
        ><button class="primary-button" :disabled="saving">Сохранить</button>
      </footer>
      </form>
    </div>
  </Transition>
</template>

<style scoped>
.summary {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 15px;
  margin-bottom: 23px;
}
.summary article {
  background: #fff;
  border: 1px solid #dce5f0;
  border-radius: 14px;
  padding: 16px;
}
.summary span {
  color: #71849e;
  font-size: 12px;
}
.summary strong {
  display: block;
  margin-top: 6px;
  font-size: 21px;
}
.filters {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  align-items: end;
  gap: 12px;
  margin-bottom: 0;
}
.filters select,
.filters input {
  width: 100%;
  min-width: 0;
  min-height: 40px;
  border: 1px solid #dbe4f0;
  border-radius: 8px;
  padding: 10px;
  background: #fff;
}
.filters label {
  display: grid;
  gap: 5px;
  color: #607a99;
  font-size: 11px;
  font-weight: 700;
}
.reset {
  min-height: 40px;
  border: 1px solid #b8cbe3;
  border-radius: 8px;
  background: #fff;
  color: #3c638f;
  font-weight: 700;
}
.empty {
  display: grid;
  min-height: 200px;
  place-items: center;
  text-align: center;
  color: #71849e;
}
.empty strong {
  color: #273b55;
  font-size: 18px;
}
.entries {
  display: grid;
  gap: 5px;
  margin-top: 30px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}
.entries article {
  display: grid;
  grid-template-columns: 10px minmax(150px, 1fr) 110px 120px 100px;
  align-items: center;
  gap: 14px;
  padding: 17px 20px;
  border: 1px solid #dce5f0;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 3px 12px #26466f08;
}
.entries p {
  margin: 4px 0 0;
  color: #71849e;
  font-size: 12px;
}
.dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
}
.entry-duration {
  color: #66809f;
  font-size: 13px;
}
.amount {
  font-size: 14px;
}
.delete {
  justify-self: end;
  border: 1px solid #f0d4d1;
  border-radius: 8px;
  padding: 8px 10px;
  background: #fff;
  color: #b34e4e;
  font-size: 12px;
  font-weight: 700;
}
.backdrop {
  position: fixed;
  z-index: 20;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 20px;
  background: #1e365a66;
}
.manual-form {
  width: min(100%, 540px);
  border-radius: 17px;
  padding: 25px;
  background: #fff;
}
.manual-form header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.manual-form h2 {
  margin: 0;
}
.manual-form header button {
  border: 0;
  background: none;
  font-size: 25px;
}
.manual-form label {
  display: grid;
  gap: 7px;
  margin-top: 16px;
  color: #506986;
  font-size: 13px;
  font-weight: 700;
}
.manual-form input,
.manual-form select {
  border: 1px solid #dce7e1;
  border-radius: 8px;
  padding: 10px;
}
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.manual-form .check {
  display: flex;
  align-items: center;
}
.manual-form footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 24px;
}
@media (max-width: 750px) {
  .summary {
    grid-template-columns: 1fr;
  }
  .entries article {
    grid-template-columns: 10px 1fr auto;
  }
  .filters {
    grid-template-columns: 1fr 1fr;
  }
  .entry-duration {
    display: none;
  }
  .amount {
    text-align: right;
  }
  .entries article .delete {
    grid-column: 2 / -1;
    text-align: left;
  }
  .form-grid {
    grid-template-columns: 1fr;
    gap: 0;
  }
}
</style>
