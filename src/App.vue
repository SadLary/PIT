<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import AppSidebar from "@/components/AppSidebar.vue";

const route = useRoute();
const isWidget = computed(() => route.name === "widget");
const showExitDialog = ref(false);
let unlistenCloseRequest: (() => void) | undefined;

onMounted(async () => {
  unlistenCloseRequest = await listen("pit:close-requested", () => {
    showExitDialog.value = true;
  });
});
onBeforeUnmount(() => unlistenCloseRequest?.());

async function hideToTray() {
  showExitDialog.value = false;
  await invoke("hide_main_window");
}
async function quitApplication() {
  await invoke("quit_application");
}
</script>

<template>
  <div class="app-shell" :class="{ widget: isWidget }">
    <AppSidebar v-if="!isWidget" />
    <main class="app-content">
      <RouterView v-slot="{ Component, route: currentRoute }">
        <Transition name="page" mode="out-in">
          <div :key="currentRoute.path" class="page-view">
            <component :is="Component" />
          </div>
        </Transition>
      </RouterView>
    </main>
    <Transition name="modal">
      <div v-if="showExitDialog" class="exit-backdrop">
        <section class="exit-dialog" role="dialog" aria-modal="true" aria-labelledby="exit-title">
          <h2 id="exit-title">Закрыть PIT?</h2>
          <p>Таймер продолжит работать, если свернуть приложение в трей.</p>
          <footer>
            <button class="tray-button" @click="hideToTray">Свернуть в трей</button>
            <button class="exit-button" @click="quitApplication">Полностью закрыть</button>
          </footer>
        </section>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.exit-backdrop { position: fixed; z-index: 50; inset: 0; display: grid; place-items: center; padding: 20px; background: #1e365a66; }.exit-dialog { width: min(100%, 410px); border-radius: 18px; padding: 25px; background: #fff; box-shadow: 0 24px 80px #203b6540; }.exit-dialog h2 { margin: 0; color: #263a55; font-size: 23px; }.exit-dialog p { margin: 9px 0 22px; color: #71849e; line-height: 1.45; }.exit-dialog footer { display: flex; justify-content: flex-end; gap: 10px; }.tray-button, .exit-button { border-radius: 10px; padding: 11px 14px; font-weight: 750; }.tray-button { border: 0; background: #bdd6f2; color: #263a55; }.exit-button { border: 1px solid #dfb8b7; background: #fff; color: #a24d4b; }
</style>
