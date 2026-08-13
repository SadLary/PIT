<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import PageHeader from "@/components/PageHeader.vue";
import {
  listPayments,
  listReceivables,
  registerPayment,
  type Payment,
  type ReceivableInvoice,
} from "@/services/payments";
import { openEmailDraft, openWhatsAppDraft } from "@/services/communications";

const invoices = ref<ReceivableInvoice[]>([]);
const selected = ref<ReceivableInvoice | null>(null);
const historyInvoice = ref<ReceivableInvoice | null>(null);
const history = ref<Payment[]>([]);
const reminderInvoice = ref<ReceivableInvoice | null>(null);
const reminderText = ref("");
const paymentAmount = ref("");
const paymentDate = ref(new Date().toISOString().slice(0, 10));
const note = ref("");
const saving = ref(false);
const message = ref("");
const money = (amount: number, currency = "RUB") =>
  new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount / 100);
function decimalOnly(value: string) { return value.replace(/[^\d,.\s-]/g, ""); }
const outstanding = computed(() =>
  invoices.value.reduce((sum, invoice) => sum + invoice.outstandingAmount, 0),
);
const overdue = computed(() =>
  invoices.value
    .filter((invoice) => invoice.status === "overdue")
    .reduce((sum, invoice) => sum + invoice.outstandingAmount, 0),
);
async function load() {
  invoices.value = await listReceivables();
}
function openPayment(invoice: ReceivableInvoice) {
  selected.value = invoice;
  paymentAmount.value = (invoice.outstandingAmount / 100).toFixed(2);
  paymentDate.value = new Date().toISOString().slice(0, 10);
  note.value = "";
}
async function openHistory(invoice: ReceivableInvoice) {
  historyInvoice.value = invoice;
  history.value = await listPayments(invoice.id);
}
function openReminder(invoice: ReceivableInvoice) {
  reminderInvoice.value = invoice;
  const deadline = invoice.dueDate ? ` Срок оплаты: ${invoice.dueDate}.` : "";
  reminderText.value = `Здравствуйте${invoice.clientName ? `, ${invoice.clientName}` : ""}! Напоминаю об оплате инвойса ${invoice.number} на сумму ${money(invoice.outstandingAmount, invoice.currencyCode)}.${deadline} Буду признателен за подтверждение срока оплаты.`;
}
async function copyReminder() {
  try {
    await navigator.clipboard.writeText(reminderText.value);
    message.value = "Текст напоминания скопирован.";
  } catch {
    message.value = "Не удалось скопировать текст автоматически. Скопируйте его вручную.";
  }
}
async function sendByEmail() {
  if (!reminderInvoice.value?.clientEmail) {
    message.value = "У клиента не указан email.";
    return;
  }
  try {
    await openEmailDraft({
      email: reminderInvoice.value.clientEmail,
      subject: `Напоминание об оплате ${reminderInvoice.value.number}`,
      body: reminderText.value,
    });
  } catch (error) {
    message.value = error instanceof Error ? error.message : "Не удалось открыть почтовое приложение.";
  }
}
async function sendByWhatsApp() {
  if (!reminderInvoice.value?.clientPhone) {
    message.value = "У клиента не указан телефон.";
    return;
  }
  try {
    await openWhatsAppDraft(reminderInvoice.value.clientPhone, reminderText.value);
  } catch (error) {
    message.value = error instanceof Error ? error.message : "Не удалось открыть WhatsApp.";
  }
}
async function savePayment() {
  if (!selected.value) return;
  saving.value = true;
  try {
    await registerPayment({
      invoiceId: selected.value.id,
      amount: Math.round(Number(paymentAmount.value.replace(",", ".")) * 100),
      currencyCode: selected.value.currencyCode,
      paidAt: paymentDate.value,
      note: note.value,
    });
    message.value = "Оплата сохранена локально.";
    selected.value = null;
    await load();
  } catch (error) {
    message.value = error instanceof Error ? error.message : "Не удалось сохранить оплату.";
  } finally {
    saving.value = false;
  }
}
onMounted(load);
</script>

<template>
  <PageHeader
    eyebrow="Финансы"
    title="Оплаты"
    description="Контролируйте остатки, сроки и частичные платежи по инвойсам."
  />
  <section class="summary-grid">
    <article class="card"><span>Ожидается</span><strong>{{ money(outstanding) }}</strong><small>по всем инвойсам</small></article>
    <article class="card warning"><span>Просрочено</span><strong>{{ money(overdue) }}</strong><small>требует внимания</small></article>
  </section>
  <p v-if="message" class="message">{{ message }}</p>
  <section v-if="!invoices.length" class="card empty">
    Инвойсов пока нет. Создайте их в разделе «Документы».
  </section>
  <section v-else class="card receivables">
    <article v-for="invoice in invoices" :key="invoice.id">
      <div>
        <strong>{{ invoice.number }}</strong>
        <p>{{ invoice.clientName || "Без клиента" }} · срок: {{ invoice.dueDate || "не указан" }}</p>
      </div>
      <span :class="['status', invoice.status]">
        {{ invoice.status === "paid" ? "Оплачен" : invoice.status === "partial" ? "Частично" : invoice.status === "overdue" ? "Просрочен" : invoice.status === "sent" ? "Отправлен" : "Черновик" }}
      </span>
      <div class="amounts"><span>Остаток</span><strong>{{ money(invoice.outstandingAmount, invoice.currencyCode) }}</strong></div>
      <div class="actions">
        <button class="secondary-button" @click="openHistory(invoice)">История</button>
        <button v-if="invoice.outstandingAmount" class="secondary-button" @click="openReminder(invoice)">Напомнить</button>
        <button v-if="invoice.outstandingAmount" class="primary-button" @click="openPayment(invoice)">Учесть оплату</button>
      </div>
    </article>
  </section>
  <div v-if="selected" class="backdrop" @mousedown.self="selected = null">
    <form class="payment-form" @submit.prevent="savePayment">
      <h2>Учесть оплату</h2>
      <p>{{ selected.number }} · остаток {{ money(selected.outstandingAmount, selected.currencyCode) }}</p>
      <label>Сумма<input v-model="paymentAmount" inputmode="decimal" required @input="paymentAmount = decimalOnly(paymentAmount)" /></label>
      <label>Дата оплаты<input v-model="paymentDate" type="date" required /></label>
      <label>Комментарий<input v-model="note" placeholder="Например, перевод по СБП" /></label>
      <footer><button type="button" @click="selected = null">Отмена</button><button class="primary-button" :disabled="saving">Сохранить</button></footer>
    </form>
  </div>
  <div v-if="historyInvoice" class="backdrop" @mousedown.self="historyInvoice = null">
    <section class="payment-form history-modal">
      <header><div><h2>История оплат</h2><p>{{ historyInvoice.number }}</p></div><button @click="historyInvoice = null">Закрыть</button></header>
      <p v-if="!history.length" class="empty-history">По этому инвойсу ещё нет платежей.</p>
      <div v-else class="history-list">
        <article v-for="payment in history" :key="payment.id"><div><strong>{{ payment.paidAt }}</strong><span>{{ payment.note || "Без комментария" }}</span></div><strong>{{ money(payment.amount, payment.currencyCode) }}</strong></article>
      </div>
    </section>
  </div>
  <div v-if="reminderInvoice" class="backdrop" @mousedown.self="reminderInvoice = null">
    <section class="payment-form reminder-modal">
      <header><div><h2>Напоминание об оплате</h2><p>{{ reminderInvoice.number }} · остаток {{ money(reminderInvoice.outstandingAmount, reminderInvoice.currencyCode) }}</p></div><button @click="reminderInvoice = null">Закрыть</button></header>
      <textarea v-model="reminderText" aria-label="Текст напоминания" rows="7" />
      <footer class="reminder-actions"><button type="button" @click="reminderInvoice = null">Готово</button><button @click="copyReminder">Копировать</button><button :disabled="!reminderInvoice.clientEmail" @click="sendByEmail">Email</button><button class="primary-button" :disabled="!reminderInvoice.clientPhone" @click="sendByWhatsApp">WhatsApp</button></footer>
    </section>
  </div>
</template>

<style scoped>
.summary-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 290px)); gap: 16px; }
.summary-grid article { display: grid; gap: 5px; }
.summary-grid span, .summary-grid small, .receivables p, .amounts span, .payment-form p { color: #71849e; font-size: 12px; }
.summary-grid strong { font-size: 25px; }
.warning { border-color: #f0dbb1; }
.message { color: #3e6f9f; font-weight: 700; }
.empty { min-height: 180px; display: grid; place-items: center; color: #71867f; }
.receivables {
  display: grid;
  gap: 5px;
  margin-top: 30px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}
.receivables article {
  display: grid;
  grid-template-columns: minmax(200px, 1fr) 110px 78px 340px;
  align-items: center;
  gap: 16px;
  padding: 17px 20px;
  border: 1px solid #dce5f0;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 3px 12px #26466f08;
}
.receivables p { margin: 4px 0 0; }
.amounts { display: grid; gap: 3px; text-align: right; }
.actions { display: flex; justify-content: flex-end; gap: 8px; }
.actions button { padding: 8px 10px; font-size: 13px; white-space: nowrap; }
.secondary-button, .history-modal header button { border: 1px solid #dbe4f0; border-radius: 8px; background: #fff; color: #506f96; padding: 7px 10px; font-weight: 700; }
.status { justify-self: center; border-radius: 99px; padding: 4px 8px; font-size: 11px; font-weight: 700; background: #e9f0fa; color: #3e6f9f; }
.status.partial { background: #e8f0f8; color: #336f9b; }.status.overdue { background: #fce7e3; color: #a54332; }.status.paid { background: #e7f0fb; color: #426d9e; }
.backdrop { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; background: #1e365a66; }
.payment-form { width: min(100% - 40px, 460px); background: #fff; border-radius: 17px; padding: 25px; }
.payment-form h2 { margin: 0; }.payment-form p { margin: 7px 0 18px; }
.payment-form label { display: grid; gap: 7px; margin-top: 14px; color: #506986; font-size: 13px; font-weight: 700; }
.payment-form input { border: 1px solid #dce7e1; border-radius: 8px; padding: 10px; }
.payment-form footer { display: flex; justify-content: flex-end; gap: 10px; margin-top: 24px; }.payment-form footer button:first-child { border: 0; background: none; color: #607a99; font-weight: 700; }
.history-modal header, .history-list article { display: flex; justify-content: space-between; gap: 16px; }.history-modal header { align-items: flex-start; }.history-modal header h2 { margin-bottom: 0; }.history-modal header p { margin: 5px 0 0; }.history-list { margin-top: 20px; border-top: 1px solid #edf1ee; }.history-list article { padding: 12px 0; border-bottom: 1px solid #edf1ee; }.history-list article div { display: grid; gap: 4px; }.history-list span, .empty-history { color: #70857e; font-size: 12px; }.empty-history { margin: 28px 0 8px; }
.reminder-modal header { display: flex; justify-content: space-between; gap: 16px; }.reminder-modal header h2 { margin-bottom: 0; }.reminder-modal header p { margin: 5px 0 18px; }.reminder-modal textarea { box-sizing: border-box; width: 100%; resize: vertical; border: 1px solid #dce7e1; border-radius: 8px; padding: 10px; font: inherit; line-height: 1.45; }
.reminder-actions button:disabled { cursor: not-allowed; opacity: 0.45; }
@media (max-width: 920px) { .summary-grid { grid-template-columns: 1fr; }.receivables article { grid-template-columns: 1fr auto; }.amounts { text-align: left; }.status { justify-self: end; }.actions { grid-column: 1 / -1; justify-content: flex-start; } }
</style>
