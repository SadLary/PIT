import { createRouter, createWebHistory } from "vue-router";
import DashboardView from "@/views/DashboardView.vue";
import TimerView from "@/views/TimerView.vue";
import TimeEntriesView from "@/views/TimeEntriesView.vue";
import DocumentsView from "@/views/DocumentsView.vue";
import SettingsView from "@/views/SettingsView.vue";
import WidgetView from "@/views/WidgetView.vue";
import ClientsView from "@/views/ClientsView.vue";
import ArchivedProjectsView from "@/views/ArchivedProjectsView.vue";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", name: "dashboard", component: DashboardView },
    { path: "/clients", name: "clients", component: ClientsView },
    { path: "/projects/archive", name: "archived-projects", component: ArchivedProjectsView },
    { path: "/timer", name: "timer", component: TimerView },
    { path: "/time", name: "time", component: TimeEntriesView },
    { path: "/documents", name: "documents", component: DocumentsView },
    { path: "/payments", redirect: { name: "documents" } },
    { path: "/settings", name: "settings", component: SettingsView },
    { path: "/widget", name: "widget", component: WidgetView },
  ],
});

export default router;
