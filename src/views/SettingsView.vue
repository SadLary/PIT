<script setup lang="ts">
import { onMounted, ref } from "vue";
import PageHeader from "@/components/PageHeader.vue";
import { exportBackup, importBackup } from "@/services/backup";
import {
  defaultProfile,
  loadUserProfile,
  saveUserProfile,
  type UserProfile,
} from "@/services/settings";
import { isTimerHotkeyRegistered } from "@/services/shortcuts";

const profile = ref<UserProfile>({ ...defaultProfile });
const isSaving = ref(false);
const status = ref("");
const isProcessingBackup = ref(false);
const backupMessage = ref("");
const rateText = ref("");
const hotkeyStatus = ref("Проверяем доступность…");
function rateToMinor(value: string) {
  const amount = Number(value.replace(",", "."));
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) : 0;
}
function maskPhone() {
  let digits = profile.value.phone.replace(/\D/g, "");
  if (digits.startsWith("8")) digits = `7${digits.slice(1)}`;
  if (!digits.startsWith("7")) digits = `7${digits}`;
  digits = digits.slice(0, 11);
  const body = digits.slice(1);
  profile.value.phone = `+7${body ? `-${body.slice(0, 3)}` : ""}${body.length > 3 ? `-${body.slice(3, 6)}` : ""}${body.length > 6 ? `-${body.slice(6, 8)}` : ""}${body.length > 8 ? `-${body.slice(8, 10)}` : ""}`;
}
function sanitizeRate() { rateText.value = rateText.value.replace(/[^\d,.\s]/g, ""); }
function digitsOnly(field: "taxId" | "bankCode" | "kpp" | "accountNumber" | "correspondentAccount") {
  profile.value[field] = profile.value[field].replace(/\D/g, "");
}
async function saveProfile() {
  isSaving.value = true;
  status.value = "";
  try {
    profile.value.defaultHourlyRate = rateToMinor(rateText.value);
    await saveUserProfile(profile.value);
    status.value = "Настройки сохранены локально.";
  } catch (error) {
    status.value =
      error instanceof Error
        ? error.message
        : "Не удалось сохранить настройки.";
  } finally {
    isSaving.value = false;
  }
}
async function createBackup() {
  isProcessingBackup.value = true;
  backupMessage.value = "";
  try {
    backupMessage.value = (await exportBackup())
      ? "Резервная копия сохранена."
      : "Сохранение отменено.";
  } catch (error) {
    backupMessage.value = `Не удалось создать резервную копию: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    isProcessingBackup.value = false;
  }
}
async function restoreBackup() {
  if (
    !window.confirm(
      "Текущие данные PIT будут заменены данными из резервной копии. Продолжить?",
    )
  )
    return;
  isProcessingBackup.value = true;
  backupMessage.value = "";
  try {
    backupMessage.value = (await importBackup())
      ? "Резервная копия восстановлена. Перезагрузите экран для обновления данных."
      : "Восстановление отменено.";
  } catch (error) {
    backupMessage.value = `Не удалось восстановить резервную копию: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    isProcessingBackup.value = false;
  }
}
onMounted(async () => {
  profile.value = await loadUserProfile();
  rateText.value = profile.value.defaultHourlyRate
    ? String(profile.value.defaultHourlyRate / 100)
    : "";
  try {
    hotkeyStatus.value = (await isTimerHotkeyRegistered())
      ? "Сочетание зарегистрировано и готово к работе."
      : "Сочетание не зарегистрировано: оно может быть занято другой программой.";
  } catch {
    hotkeyStatus.value = "Не удалось проверить горячую клавишу.";
  }
});
</script>

<template>
  <PageHeader
    eyebrow="Профиль"
    title="Настройки"
    description="Ваши данные и реквизиты используются в будущих инвойсах."
  />
  >
  <form class="settings-grid" @submit.prevent="saveProfile">
    <article class="card">
      <h2>Профиль</h2>
      <label
        >Имя или название<input
          v-model="profile.displayName"
          placeholder="Иван Иванов / ИП Иванов" /></label
      ><label
        >Email<input
          v-model="profile.email"
          type="email"
          placeholder="you@example.com" /></label
      ><label
        >Телефон<input
          v-model="profile.phone"
          inputmode="tel"
          maxlength="16"
          placeholder="+7-900-000-00-00"
          @input="maskPhone" /></label
      ><label
        >Адрес<input v-model="profile.address" placeholder="Город, страна"
      /></label>
    </article>
    <article class="card">
      <h2>Ставка и валюта</h2>
      <label
        >Ставка по умолчанию<input
          v-model="rateText"
          inputmode="decimal"
          placeholder="3 000"
          @input="sanitizeRate" /></label
      ><label
        >Валюта<select v-model="profile.currencyCode">
          <option value="RUB">Российский рубль</option>
          <option value="KZT">Казахстанский тенге</option>
          <option value="USD">Доллар США</option>
          <option value="EUR">Евро</option>
        </select></label
      >
      <p class="hint">
        Новые проекты будут предлагать эту ставку. Ставка конкретного проекта
        имеет приоритет.
      </p>
    </article>
    <article class="card requisites">
      <h2>Реквизиты</h2>
      <label
        >Регион<select v-model="profile.region">
          <option value="RU">Россия</option>
          <option value="KZ">Казахстан</option>
          <option value="INTL">Международные</option>
        </select></label
      >
      <label v-if="profile.region === 'RU'">
        Статус исполнителя
        <select v-model="profile.businessType">
          <option value="self_employed">Самозанятый</option>
          <option value="ip">ИП</option>
          <option value="llc">ООО</option>
        </select>
      </label>
      <div
        v-if="profile.region === 'RU' || profile.region === 'KZ'"
        class="two-columns"
      >
        <label
          >{{ profile.region === "RU" ? "ИНН" : "ИИН / БИН"
          }}<input v-model="profile.taxId" inputmode="numeric" @input="digitsOnly('taxId')" /></label
        ><label>БИК<input v-model="profile.bankCode" inputmode="numeric" @input="digitsOnly('bankCode')" /></label>
      </div>
      <label v-if="profile.region === 'RU'">
        КПП
        <input v-model="profile.kpp" inputmode="numeric" placeholder="Не требуется для самозанятого и ИП" @input="digitsOnly('kpp')" />
      </label>
      <div
        v-if="profile.region === 'RU' || profile.region === 'KZ'"
        class="two-columns"
      >
        <label>Банк<input v-model="profile.bankName" /></label
        ><label>Расчётный счёт<input v-model="profile.accountNumber" inputmode="numeric" @input="digitsOnly('accountNumber')" /></label>
      </div>
      <label v-if="profile.region === 'RU'">
        Корреспондентский счёт
        <input v-model="profile.correspondentAccount" inputmode="numeric" @input="digitsOnly('correspondentAccount')" />
      </label>
      <div v-if="profile.region === 'RU'" class="two-columns">
        <label>
          НДС
          <select v-model="profile.vatMode">
            <option value="none">Без НДС</option>
            <option value="10">НДС 10%</option>
            <option value="20">НДС 20%</option>
          </select>
        </label>
        <label>
          Основание платежа
          <input v-model="profile.paymentPurpose" placeholder="Оплата услуг по договору" />
        </label>
      </div>
      <div v-if="profile.region === 'INTL'" class="two-columns">
        <label>IBAN<input v-model="profile.iban" /></label
        ><label>SWIFT / BIC<input v-model="profile.swift" /></label>
      </div>
      <label>
        Ссылка на оплату для QR-кода
        <input
          v-model="profile.paymentUrl"
          type="url"
          placeholder="https://example.com/pay"
        />
      </label>
      <p class="hint">Эта ссылка попадёт в QR-код только новых PDF-инвойсов.</p>
    </article>
    <article class="card privacy-card">
      <h2>Учёт рабочего времени</h2>
      <label class="toggle-row">
        <input v-model="profile.idleDetectionEnabled" type="checkbox" />
        <span>
          <strong>Контроль простоя</strong>
          <small>При долгом отсутствии активности PIT предложит оставить время, вычесть его или записать как перерыв.</small>
        </span>
      </label>
      <p class="hint">Выключено по умолчанию. Данные об активности не покидают этот ПК.</p>
      <label v-if="profile.idleDetectionEnabled" class="idle-threshold">
        Считать простоем после, минут
        <input v-model.number="profile.idleThresholdMinutes" type="number" min="1" max="120" />
      </label>
    </article>
    <article class="card shortcut-card">
      <h2>Быстрый доступ</h2>
      <p><kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>P</kbd></p>
      <span>Запустить или поставить на паузу активный таймер из любого приложения.</span>
      <small :class="{ unavailable: hotkeyStatus.startsWith('Сочетание не') || hotkeyStatus.startsWith('Не удалось') }">{{ hotkeyStatus }}</small>
    </article>
  </form>
  <div class="settings-save-bar">
    <button class="primary-button" :disabled="isSaving" @click="saveProfile">
      {{ isSaving ? "Сохраняем…" : "Сохранить настройки" }}
    </button>
  </div>
  <p v-if="status" class="status" role="status">{{ status }}</p>
  <section class="card data-card">
    <h2>Данные PIT</h2>
    <p>
      Все данные хранятся локально. Сохраняйте резервную копию перед переносом
      на другой ПК.
    </p>
    <div class="backup-actions">
      <button
        class="primary-button"
        :disabled="isProcessingBackup"
        @click="createBackup"
      >
        Сохранить копию</button
      ><button
        class="secondary-button"
        :disabled="isProcessingBackup"
        @click="restoreBackup"
      >
        Восстановить
      </button>
    </div>
    <p v-if="backupMessage" class="status" role="status">{{ backupMessage }}</p>
  </section>
</template>

<style scoped>
.settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
  max-width: 900px;
  padding-bottom: 88px;
}
.card h2 {
  margin: 0 0 20px;
  font-size: 18px;
}
.card label {
  display: grid;
  gap: 7px;
  margin-top: 14px;
  color: #506986;
  font-size: 13px;
  font-weight: 700;
}
.card input,
.card select {
  border: 1px solid #dbe4f0;
  border-radius: 8px;
  padding: 10px 11px;
  color: #273b55;
  background: #fbfcff;
}
.requisites {
  grid-column: 1 / -1;
}
.two-columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.hint,
.data-card p {
  color: #71849e;
  font-size: 13px;
  line-height: 1.55;
}
.status {
  color: #3e6f9f;
  font-weight: 700;
  font-size: 13px;
}
.data-card {
  max-width: 900px;
  margin-top: 18px;
}
.backup-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 18px;
}
.secondary-button {
  border: 1px solid #c8d5e5;
  border-radius: 10px;
  padding: 11px 16px;
  background: #fff;
  color: #3c638f;
  font-weight: 700;
}
.settings-save-bar {
  position: fixed;
  z-index: 15;
  right: clamp(24px, 6vw, 88px);
  bottom: 20px;
  padding: 9px;
  border: 1px solid #dce5f0;
  border-radius: 13px;
  background: #ffffffeb;
  box-shadow: 0 8px 26px #26466f24;
  backdrop-filter: blur(10px);
}
.privacy-card {
  max-width: 900px;
}
.toggle-row {
  display: flex !important;
  align-items: flex-start;
  grid-column: auto;
  cursor: pointer;
}
.toggle-row input {
  width: 18px;
  height: 18px;
  margin: 2px 0 0;
  accent-color: #3e6f9f;
}
.toggle-row span {
  display: grid;
  gap: 5px;
}
.toggle-row small {
  color: #71849e;
  font-weight: 400;
  line-height: 1.45;
}
.idle-threshold {
  max-width: 220px;
}
.shortcut-card p {
  margin: 6px 0 10px;
  color: #273b55;
  font-size: 19px;
  font-weight: 800;
}
.shortcut-card kbd {
  border: 1px solid #cfdcd6;
  border-bottom-width: 2px;
  border-radius: 5px;
  padding: 2px 5px;
  background: #f7faf8;
  font-family: inherit;
  font-size: 13px;
}
.shortcut-card span {
  color: #71849e;
  font-size: 13px;
  line-height: 1.45;
}
.shortcut-card small {
  display: block;
  margin-top: 9px;
  color: #3e6f9f;
  font-size: 12px;
}
.shortcut-card small.unavailable {
  color: #a54332;
}
@media (max-width: 720px) {
  .settings-grid,
  .two-columns {
    grid-template-columns: 1fr;
  }
}
</style>
