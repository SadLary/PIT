<script setup lang="ts">
import { reactive, ref } from "vue";
import type { Client, ClientInput } from "@/types/domain";

withDefaults(defineProps<{ clients: Client[]; saving: boolean; embedded?: boolean }>(), { embedded: false });
const emit = defineEmits<{ close: []; create: [input: ClientInput]; update: [id: string, input: ClientInput]; remove: [client: Client] }>();
const editingId = ref<string | null>(null);
const emptyForm = (): ClientInput => ({ name: "", contactName: "", email: "", phone: "", address: "", taxId: "", kpp: "", bankName: "", bankCode: "", accountNumber: "", correspondentAccount: "", iban: "", swift: "" });
const form = reactive<ClientInput>(emptyForm());

function resetForm() { Object.assign(form, emptyForm()); editingId.value = null; }
function startEdit(client: Client) {
  editingId.value = client.id;
  Object.assign(form, { name: client.name, contactName: client.contactName, email: client.email ?? "", phone: client.phone ?? "", address: client.address, taxId: client.taxId, kpp: client.kpp, bankName: client.bankName, bankCode: client.bankCode, accountNumber: client.accountNumber, correspondentAccount: client.correspondentAccount, iban: client.iban, swift: client.swift });
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function submit() {
  if (!form.name.trim()) return;
  const input = { ...form };
  if (editingId.value) emit("update", editingId.value, input); else emit("create", input);
  resetForm();
}
function maskPhone() {
  let digits = form.phone.replace(/\D/g, "");
  if (digits.startsWith("8")) digits = `7${digits.slice(1)}`;
  if (!digits.startsWith("7")) digits = `7${digits}`;
  digits = digits.slice(0, 11);
  const body = digits.slice(1);
  form.phone = `+7${body ? `-${body.slice(0, 3)}` : ""}${body.length > 3 ? `-${body.slice(3, 6)}` : ""}${body.length > 6 ? `-${body.slice(6, 8)}` : ""}${body.length > 8 ? `-${body.slice(8, 10)}` : ""}`;
}
function digitsOnly(field: "taxId" | "kpp" | "bankCode" | "accountNumber" | "correspondentAccount") {
  form[field] = form[field].replace(/\D/g, "");
}
</script>

<template>
  <div class="client-container" :class="{ embedded }" @mousedown.self="!embedded && emit('close')">
    <section class="client-manager">
      <header class="client-header">
        <div>
          <p class="eyebrow">Справочник</p>
          <h1 v-if="embedded">Клиенты</h1><h2 v-else>Клиенты</h2>
          <p v-if="embedded" class="intro">Храните контакты и реквизиты заказчиков в одном месте.</p>
        </div>
        <button v-if="!embedded" class="close-button" aria-label="Закрыть" @click="emit('close')">×</button>
      </header>

      <form class="client-form" @submit.prevent="submit">
        <h3>{{ editingId ? "Редактировать клиента" : "Новый клиент" }}</h3>
        <label>Компания или имя<input v-model="form.name" required autofocus placeholder="Например, Studio North" /></label>
        <div class="two-columns"><label>Контактное лицо<input v-model="form.contactName" placeholder="Анна Смирнова" /></label><label>Email<input v-model="form.email" type="email" placeholder="anna@example.com" /></label></div>
        <div class="two-columns"><label>Телефон<input v-model="form.phone" type="tel" inputmode="tel" maxlength="16" placeholder="+7-900-000-00-00" @input="maskPhone" /></label><label>Адрес<input v-model="form.address" placeholder="Город, страна" /></label></div>
        <details class="billing-details"><summary>Реквизиты компании для счёта</summary><div class="billing-fields"><label>ИНН / ИИН / БИН<input v-model="form.taxId" inputmode="numeric" placeholder="Налоговый номер" @input="digitsOnly('taxId')" /></label><label>КПП (для РФ)<input v-model="form.kpp" inputmode="numeric" placeholder="770101001" @input="digitsOnly('kpp')" /></label><label>Банк<input v-model="form.bankName" placeholder="Название банка" /></label><label>БИК / код банка<input v-model="form.bankCode" inputmode="numeric" placeholder="044525225" @input="digitsOnly('bankCode')" /></label><label>Расчётный счёт<input v-model="form.accountNumber" inputmode="numeric" placeholder="Номер счёта" @input="digitsOnly('accountNumber')" /></label><label>Корреспондентский счёт<input v-model="form.correspondentAccount" inputmode="numeric" placeholder="30101810…" @input="digitsOnly('correspondentAccount')" /></label></div></details>
        <footer><button v-if="editingId" type="button" class="cancel-button" @click="resetForm">Отмена</button><button class="primary-button" :disabled="saving">{{ editingId ? "Сохранить" : "Добавить клиента" }}</button></footer>
      </form>

      <section class="clients-section"><div class="list-heading"><h2>Список клиентов</h2><span>{{ clients.length }}</span></div><div class="clients-list"><p v-if="!clients.length" class="empty">Клиентов пока нет.</p><article v-for="client in clients" :key="client.id"><div><strong>{{ client.name }}</strong><p>{{ [client.contactName, client.email, client.phone].filter(Boolean).join(" · ") || "Контакты не указаны" }}</p></div><div class="actions"><button @click="startEdit(client)">Изменить</button><button class="delete" @click="emit('remove', client)">Удалить</button></div></article></div></section>
    </section>
  </div>
</template>

<style scoped>
.client-container { position: fixed; z-index: 20; inset: 0; display: grid; place-items: center; padding: 20px; background: #1e365a66; }
.client-container.embedded { position: static; display: block; padding: 0; background: transparent; }
.client-manager { width: min(100%, 760px); max-height: 85vh; overflow: auto; border-radius: 18px; padding: 26px; background: #fff; box-shadow: 0 24px 80px #203b6540; }
.client-manager:has(.embedded), .embedded .client-manager { width: 100%; max-height: none; overflow: visible; padding: 0; background: transparent; box-shadow: none; }
.client-header, .client-form footer, .clients-list article, .list-heading { display: flex; justify-content: space-between; gap: 12px; }
h1, h2, h3 { margin: 0; } h1 { font-size: 42px; letter-spacing: -.04em; } h2 { font-size: 24px; } h3 { font-size: 17px; }.intro { margin: 8px 0 0; color: #71849e; font-size: 14px; }.close-button, .actions button, .cancel-button { border: 0; background: none; color: #52729a; font-weight: 700; }.close-button { font-size: 27px; }
.client-form { display: grid; gap: 13px; margin: 26px 0 30px; padding: 21px; border: 1px solid #dce5f0; border-radius: 16px; background: #fff; }.client-form label { display: grid; gap: 7px; color: #506986; font-size: 13px; font-weight: 700; }.client-form input { min-width: 0; border: 1px solid #dbe4f0; border-radius: 9px; padding: 10px; }.two-columns, .billing-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }.billing-details { display: grid; gap: 12px; padding: 13px; border: 1px solid #dbe4f0; border-radius: 10px; }.billing-details summary { cursor: pointer; color: #3e6f9f; font-size: 13px; font-weight: 700; }.client-form footer { justify-content: flex-end; margin-top: 5px; }
.clients-section { margin-top: 10px; }.list-heading { align-items: center; margin-bottom: 14px; }.list-heading h2 { font-size: 21px; }.list-heading span { display: grid; place-items: center; min-width: 25px; height: 25px; border-radius: 99px; background: #e7f0fc; color: #3f6798; font-size: 12px; font-weight: 700; }.clients-list { display: grid; gap: 6px; }.clients-list article { align-items: center; padding: 16px 20px; border: 1px solid #dce5f0; border-radius: 13px; background: #fff; }.clients-list p { margin: 4px 0 0; color: #71849e; font-size: 12px; }.actions { display: flex; gap: 10px; }.delete { color: #b34e4e !important; }.empty { margin: 0; color: #71849e; font-size: 13px; }
@media (max-width: 550px) { h1 { font-size: 34px; }.two-columns, .billing-fields { grid-template-columns: 1fr; }.clients-list article { align-items: flex-start; flex-direction: column; }.actions { width: 100%; justify-content: flex-end; } }
</style>
