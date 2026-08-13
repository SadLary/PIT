import { defineStore } from "pinia";
import type { Project } from "@/types/domain";

const TIMER_STORAGE_KEY = "pit-active-timer";

type FinishedSession = {
  projectId: string;
  startedAt: number;
  endedAt: number;
  durationSeconds: number;
  hourlyRate: number | null;
  currencyCode: string;
};

type TimerState = {
  activeProjectId: string | null;
  activeProjectName: string | null;
  hourlyRate: number | null;
  currencyCode: string;
  sessionStartedAt: number | null;
  runStartedAt: number | null;
  elapsedBeforeRun: number;
};

function defaultTimerState(): TimerState {
  return { activeProjectId: null, activeProjectName: null, hourlyRate: null, currencyCode: "RUB", sessionStartedAt: null, runStartedAt: null, elapsedBeforeRun: 0 };
}

function readTimerState(): TimerState {
  try {
    const saved = localStorage.getItem(TIMER_STORAGE_KEY);
    return saved ? { ...defaultTimerState(), ...JSON.parse(saved) } : defaultTimerState();
  } catch {
    return defaultTimerState();
  }
}

export const useAppStore = defineStore("app", {
  state: (): TimerState => readTimerState(),
  getters: {
    isTimerRunning: (state) => state.runStartedAt !== null,
    hasActiveTimer: (state) => state.activeProjectId !== null,
  },
  actions: {
    persist() {
      localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify({ activeProjectId: this.activeProjectId, activeProjectName: this.activeProjectName, hourlyRate: this.hourlyRate, currencyCode: this.currencyCode, sessionStartedAt: this.sessionStartedAt, runStartedAt: this.runStartedAt, elapsedBeforeRun: this.elapsedBeforeRun }));
    },
    hydrate() {
      Object.assign(this, readTimerState());
    },
    elapsedSeconds(now = Date.now()) {
      const currentRun = this.runStartedAt
        ? Math.floor((now - this.runStartedAt) / 1000)
        : 0;
      return this.elapsedBeforeRun + Math.max(0, currentRun);
    },
    startForProject(project: Project) {
      const isSameProject = this.activeProjectId === project.id;
      if (!isSameProject) {
        this.activeProjectId = project.id;
        this.activeProjectName = project.name;
        this.hourlyRate = project.hourlyRate;
        this.currencyCode = project.currencyCode;
        this.sessionStartedAt = Date.now();
        this.elapsedBeforeRun = 0;
      }
      this.runStartedAt = Date.now();
      this.persist();
    },
    pause(now = Date.now()) {
      this.elapsedBeforeRun = this.elapsedSeconds(now);
      this.runStartedAt = null;
      this.persist();
    },
    resume() {
      if (this.activeProjectId) {
        this.runStartedAt = Date.now();
        this.persist();
      }
    },
    discardIdle(seconds: number, now = Date.now()) {
      const safeSeconds = Math.max(0, Math.floor(seconds));
      if (this.runStartedAt) {
        this.elapsedBeforeRun = Math.max(0, this.elapsedSeconds(now) - safeSeconds);
        this.runStartedAt = now;
      } else {
        this.elapsedBeforeRun = Math.max(0, this.elapsedBeforeRun - safeSeconds);
      }
      this.persist();
    },
    finish(): FinishedSession | null {
      if (!this.activeProjectId || !this.sessionStartedAt) return null;
      const endedAt = Date.now();
      const session: FinishedSession = {
        projectId: this.activeProjectId,
        startedAt: this.sessionStartedAt,
        endedAt,
        durationSeconds: this.elapsedSeconds(endedAt),
        hourlyRate: this.hourlyRate,
        currencyCode: this.currencyCode,
      };
      Object.assign(this, defaultTimerState());
      this.persist();
      return session;
    },
  },
});
