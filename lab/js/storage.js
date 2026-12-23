// PsyDoc Clinical Practice Lab — Safe LocalStorage Persistence & JSON Backup/Restore
(function (global) {
  'use strict';

  const STORAGE_KEY = 'psydoc_clinical_practice_lab_v1';
  const THEME_KEY = 'psydoc_lab_theme_v1';

  function defaultState() {
    return {
      schemaVersion: 1,
      updatedAt: new Date().toISOString(),
      completedChapters: [],
      bookmarkedChapters: [],
      completedCases: {},      // caseId -> { mode, score, date, notes }
      interviewRuns: {},       // scenarioId -> { score, maxScore, criticalErrors, unlockedFacts, date }
      mseResults: {},          // mseId -> { correct, total, date }
      ddxResults: {},          // ddxId -> { correct, critical, date }
      psychodiagResults: {},   // pdId -> { correct, date }
      crisisResults: {},       // crId -> { correct, critical, date }
      therapyResults: {},      // thId -> { correct, date }
      criticalSafetyLog: []    // [{ module, itemId, message, date }]
    };
  }

  function sanitizeArrayOfNumbers(arr, maxLen) {
    if (!Array.isArray(arr)) return [];
    return [...new Set(arr.filter(n => typeof n === 'number' && Number.isFinite(n)))].slice(0, maxLen || 200);
  }

  function sanitizePlainObject(obj) {
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
  }

  function validateAndNormalize(raw) {
    const base = defaultState();
    if (!raw || typeof raw !== 'object') return base;
    base.updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 40) : base.updatedAt;
    base.completedChapters = sanitizeArrayOfNumbers(raw.completedChapters, 64);
    base.bookmarkedChapters = sanitizeArrayOfNumbers(raw.bookmarkedChapters, 64);
    base.completedCases = sanitizePlainObject(raw.completedCases);
    base.interviewRuns = sanitizePlainObject(raw.interviewRuns);
    base.mseResults = sanitizePlainObject(raw.mseResults);
    base.ddxResults = sanitizePlainObject(raw.ddxResults);
    base.psychodiagResults = sanitizePlainObject(raw.psychodiagResults);
    base.crisisResults = sanitizePlainObject(raw.crisisResults);
    base.therapyResults = sanitizePlainObject(raw.therapyResults);
    if (Array.isArray(raw.criticalSafetyLog)) {
      base.criticalSafetyLog = raw.criticalSafetyLog
        .filter(e => e && typeof e === 'object' && typeof e.message === 'string')
        .slice(-100)
        .map(e => ({
          module: String(e.module || '').slice(0, 60),
          itemId: String(e.itemId || '').slice(0, 40),
          message: String(e.message || '').slice(0, 400),
          date: String(e.date || '').slice(0, 40)
        }));
    }
    return base;
  }

  function loadState() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      return validateAndNormalize(JSON.parse(raw));
    } catch (e) {
      return defaultState();
    }
  }

  function saveState(state) {
    state.updatedAt = new Date().toISOString();
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('LocalStorage write failed:', e);
    }
    return state;
  }

  function recordCriticalSafety(state, moduleName, itemId, message) {
    const exists = state.criticalSafetyLog.some(
      e => e.module === moduleName && e.itemId === itemId && e.message === message
    );
    if (!exists) {
      state.criticalSafetyLog.push({
        module: String(moduleName),
        itemId: String(itemId),
        message: String(message),
        date: new Date().toISOString()
      });
    }
    return saveState(state);
  }

  function exportBackupJSON(state) {
    return JSON.stringify(validateAndNormalize(state), null, 2);
  }

  function importBackupJSON(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== 1) {
      throw new Error('Невірний формат файлу резервної копії PsyDoc Lab (очікується schemaVersion: 1).');
    }
    const clean = validateAndNormalize(parsed);
    saveState(clean);
    return clean;
  }

  function getTheme() {
    try {
      return global.localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
    } catch (e) {
      return 'dark';
    }
  }

  function setTheme(theme) {
    const t = theme === 'light' ? 'light' : 'dark';
    try { global.localStorage.setItem(THEME_KEY, t); } catch (e) {}
    return t;
  }

  global.PsyDocStorage = {
    defaultState,
    loadState,
    saveState,
    recordCriticalSafety,
    exportBackupJSON,
    importBackupJSON,
    validateAndNormalize,
    getTheme,
    setTheme
  };
})(typeof window !== 'undefined' ? window : globalThis);
