<script setup lang="ts">
import { ref } from "vue";
import { openTimerWidget } from "@/services/widget";
import pitLogo from "@/assets/pit-logo.png";

const isCollapsed = ref(false);

const navigation = [
  { label: "Проекты", to: "/", icon: "▦" },
  { label: "Клиенты", to: "/clients", icon: "◉" },
  { label: "Архив проектов", to: "/projects/archive", icon: "▤" },
  { label: "Таймер", to: "/timer", icon: "◷" },
  { label: "Рабочие сессии", to: "/time", icon: "◫" },
  { label: "Счета", to: "/documents", icon: "▤" },
  { label: "Настройки", to: "/settings", icon: "⚙" },
];
</script>

<template>
  <aside class="sidebar" :class="{ collapsed: isCollapsed }">
    <RouterLink to="/" class="brand">
      <img class="brand-mark" :src="pitLogo" alt="PIT" />
      <span>PIT</span>
    </RouterLink>
    <button
      class="sidebar-toggle"
      :aria-label="isCollapsed ? 'Развернуть меню' : 'Свернуть меню'"
      @click="isCollapsed = !isCollapsed"
    >
      {{ isCollapsed ? '›' : '‹' }}
    </button>

    <nav class="nav-list" aria-label="Основная навигация">
      <RouterLink
        v-for="item in navigation"
        :key="item.to"
        :to="item.to"
        class="nav-link"
      >
        <span class="nav-icon" aria-hidden="true">{{ item.icon }}</span>
        <span class="nav-label">{{ item.label }}</span>
      </RouterLink>
    </nav>

    <div class="sidebar-footer">
      <button class="widget-button" :aria-label="'Открыть мини-виджет'" @click="openTimerWidget"><span class="widget-icon">◫</span><span class="widget-label">Мини-виджет</span></button>
      <div class="offline-status">
        <span class="offline-dot"></span>
        <span class="offline-label">Данные хранятся на этом ПК</span>
      </div>
    </div>
  </aside>
</template>
