<script setup lang="ts">
import { onMounted, ref } from "vue";
import ClientsModal from "@/components/ClientsModal.vue";
import { createClient, deleteClient, listClients, updateClient } from "@/services/projects";
import type { Client, ClientInput } from "@/types/domain";

const clients = ref<Client[]>([]);
const saving = ref(false);

async function load() {
  clients.value = await listClients();
}

async function create(input: ClientInput) {
  saving.value = true;
  try {
    await createClient(input);
    await load();
  } finally {
    saving.value = false;
  }
}

async function update(id: string, input: ClientInput) {
  saving.value = true;
  try {
    await updateClient(id, input);
    await load();
  } finally {
    saving.value = false;
  }
}

async function remove(client: Client) {
  if (!confirm(`Удалить клиента «${client.name}»?`)) return;
  await deleteClient(client.id);
  await load();
}

onMounted(load);
</script>

<template>
  <ClientsModal
    embedded
    :clients="clients"
    :saving="saving"
    @create="create"
    @update="update"
    @remove="remove"
  />
</template>
