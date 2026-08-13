<script setup lang="ts">
import { computed, reactive, watch } from "vue";
import type {
  BillingType,
  Client,
  Project,
  ProjectInput,
} from "@/types/domain";

const props = defineProps<{
  project?: Project | null;
  clients: Client[];
  saving: boolean;
}>();

const emit = defineEmits<{
  close: [];
  save: [input: ProjectInput];
}>();

const form = reactive({
  name: "",
  clientId: "",
  newClientName: "",
  color: "#BDD6F2",
  billingType: "hourly" as BillingType,
  hourlyRate: "",
  currencyCode: "RUB",
  budgetAmount: "",
});

const title = computed(() =>
  props.project ? "Редактировать проект" : "Новый проект",
);

function fillForm(project?: Project | null) {
  form.name = project?.name ?? "";
  form.clientId = project?.clientId ?? "";
  form.newClientName = "";
  form.color = project?.color ?? "#BDD6F2";
  form.billingType = project?.billingType ?? "hourly";
  form.hourlyRate = project?.hourlyRate ? String(project.hourlyRate / 100) : "";
  form.currencyCode = project?.currencyCode ?? "RUB";
  form.budgetAmount = project?.budgetAmount
    ? String(project.budgetAmount / 100)
    : "";
}

watch(() => props.project, fillForm, { immediate: true });

function toMinorUnits(value: string) {
  const number = Number(value.replace(",", "."));
  return Number.isFinite(number) && number > 0
    ? Math.round(number * 100)
    : null;
}

function sanitizeAmount(field: "hourlyRate" | "budgetAmount") {
  form[field] = form[field].replace(/[^\d,.\s]/g, "");
}

function submit() {
  if (!form.name.trim()) return;
  emit("save", {
    name: form.name,
    clientId: form.clientId || null,
    newClientName: form.newClientName,
    color: form.color,
    billingType: form.billingType,
    hourlyRate: toMinorUnits(form.hourlyRate),
    currencyCode: form.currencyCode,
    budgetAmount: toMinorUnits(form.budgetAmount),
  });
}
</script>

<template>
  <div
    class="modal-backdrop"
    role="presentation"
    @mousedown.self="emit('close')"
  >
    <form class="modal" @submit.prevent="submit">
      <header>
        <div>
          <p class="eyebrow">Проекты</p>
          <h2>{{ title }}</h2>
        </div>
        <button
          type="button"
          class="close-button"
          aria-label="Закрыть"
          @click="emit('close')"
        >
          ×
        </button>
      </header>
      <label
        >Название проекта<input
          v-model="form.name"
          required
          autofocus
          placeholder="Например, Редизайн сайта"
      /></label>
      <div class="two-columns">
        <label
          >Клиент
          <select
            v-model="form.clientId"
            :disabled="Boolean(form.newClientName)"
          >
            <option value="">Без клиента</option>
            <option
              v-for="client in clients"
              :key="client.id"
              :value="client.id"
            >
              {{ client.name }}
            </option>
          </select>
        </label>
        <label
          >Новый клиент<input
            v-model="form.newClientName"
            placeholder="Или добавьте нового"
        /></label>
      </div>
      <div class="two-columns">
        <label
          >Тип оплаты
          <select v-model="form.billingType">
            <option value="hourly">Почасовая</option>
            <option value="fixed">Фиксированная</option>
          </select>
        </label>
        <label
          >Валюта
          <select v-model="form.currencyCode">
            <option value="RUB">Российский рубль</option>
            <option value="KZT">Казахстанский тенге</option>
            <option value="USD">Доллар США</option>
            <option value="EUR">Евро</option>
          </select>
        </label>
      </div>
      <div class="two-columns">
        <label v-if="form.billingType === 'hourly'"
          >Ставка за час<input
            v-model="form.hourlyRate"
            inputmode="decimal"
            placeholder="3 000"
            @input="sanitizeAmount('hourlyRate')"
        /></label>
        <label v-else
          >Бюджет проекта<input
            v-model="form.budgetAmount"
            inputmode="decimal"
            placeholder="50 000"
            @input="sanitizeAmount('budgetAmount')"
        /></label>
        <label
          >Цвет проекта<input
            v-model="form.color"
            class="color-input"
            type="color"
        /></label>
      </div>
      <footer>
        <button type="button" class="cancel-button" @click="emit('close')">
          Отмена</button
        ><button class="primary-button" :disabled="saving">
          {{ saving ? "Сохраняем…" : "Сохранить" }}
        </button>
      </footer>
    </form>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  z-index: 20;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 20px;
  background: #1e365a66;
}
.modal {
  width: min(100%, 620px);
  max-height: min(720px, 92vh);
  overflow: auto;
  border: 1px solid #dce5f0;
  border-radius: 18px;
  padding: 26px;
  background: #fff;
  box-shadow: 0 24px 80px #203b6540;
}
.modal header,
footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.modal h2 {
  margin: 0;
  font-size: 25px;
  letter-spacing: -0.04em;
}
.modal label {
  display: grid;
  gap: 7px;
  margin-top: 19px;
  color: #506986;
  font-size: 13px;
  font-weight: 700;
}
.modal input,
.modal select {
  width: 100%;
  border: 1px solid #dbe4f0;
  border-radius: 9px;
  padding: 11px;
  color: #273b55;
  background: #fbfcff;
}
.modal select:disabled {
  background: #f2f5fa;
}
.two-columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.color-input {
  min-height: 43px;
  padding: 4px !important;
}
.close-button,
.cancel-button {
  border: 0;
  background: none;
  color: #607a99;
  font-weight: 700;
}
.close-button {
  font-size: 27px;
  line-height: 1;
}
.modal footer {
  margin-top: 27px;
  justify-content: flex-end;
}
.primary-button:disabled {
  opacity: 0.6;
  cursor: wait;
}
@media (max-width: 550px) {
  .two-columns {
    grid-template-columns: 1fr;
    gap: 0;
  }
}
</style>
