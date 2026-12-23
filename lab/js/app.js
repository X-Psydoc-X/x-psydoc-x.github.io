// PsyDoc Clinical Practice Lab — Modular Interactive Clinical Learning Platform (Layer 1 MVP)
(function () {
  'use strict';

  const Storage = window.PsyDocStorage;
  let state = Storage.loadState();
  let DB = { library: null, cases100: null, labs: null };
  let activeTab = 'home';

  // Local UI state
  let libFilters = { q: '', vol: 'all', block: 'all', openChapter: null };
  let caseFilters = { q: '', mod: 'all', lvl: 'all', riskOnly: false, activeCaseId: null, mode: 'blind', guidedStep: 0 };
  let simState = { scenarioId: 'INT-01', askedIds: [], log: [], unlocked: [], criticalErrors: [], finished: false, score: 0 };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }


  const VAGUE_PATTERNS = [
    /^\s*(як\s+ви|як\s+справи|все\s+добре|усе\s+добре|що\s+нового|привіт|добрий\s+день|нормально|ок|добре|розкажіть\s+про\s+себе)\s*[?!.]*\s*$/i
  ];

  function normalizeUk(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[`'‘’]/g, '’')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function matchUkrainianClinicalIntent(rawText, sc) {
    const clean = normalizeUk(rawText);
    if (!clean || clean.length < 5 || VAGUE_PATTERNS.some(rx => rx.test(clean))) {
      return { question: null, ambiguous: true, reason: 'Запитання надто загальне або неоднозначне — воно не перевіряє конкретний симптом чи ризик.' };
    }
    const patterns = sc.intent_patterns || {};
    // Score each candidate question by number of regex hits; prioritize risk/safety if explicitly queried
    let bestQ = null;
    let bestScore = 0;
    for (const q of sc.questions) {
      if (q.is_error) continue;
      const rxList = patterns[q.id] || [];
      let hits = 0;
      for (const pat of rxList) {
        try {
          if (new RegExp(pat, 'i').test(clean)) hits += 1;
        } catch (e) {}
      }
      if (hits > 0) {
        const bonus = (q.domain === 'risk' || q.safety_key) ? 0.5 : 0;
        const total = hits + bonus;
        if (total > bestScore) {
          bestScore = total;
          bestQ = q;
        }
      }
    }
    if (!bestQ) {
      return { question: null, ambiguous: true, reason: 'Запитання не зараховано: сформулюйте прицільніше клінічне запитання (про конкретний симптом, тривалість, соматичні маркери чи ризики).' };
    }
    return { question: bestQ, ambiguous: false, reason: null };
  }

  function applyTheme(theme) {
    const t = Storage.setTheme(theme);
    document.documentElement.setAttribute('data-theme', t);
    document.body.setAttribute('data-theme', t);
    const btn = document.getElementById('themeToggleBtn');
    if (btn) {
      btn.textContent = t === 'light' ? 'Темна тема PsyDoc' : 'Світла академічна тема';
      btn.setAttribute('aria-pressed', t === 'light' ? 'true' : 'false');
    }
  }

  function computeMetrics() {
    const chDone = state.completedChapters.length;
    const casesDone = Object.keys(state.completedCases).length;
    const interviewsDone = Object.keys(state.interviewRuns).length;
    const ddxArr = Object.values(state.ddxResults);
    const ddxPct = ddxArr.length ? Math.round((ddxArr.filter(x => x.correct).length / ddxArr.length) * 100) : 0;
    const mseArr = Object.values(state.mseResults);
    const msePct = mseArr.length ? Math.round((mseArr.reduce((a, b) => a + (b.correct / Math.max(1, b.total)), 0) / mseArr.length) * 100) : 0;
    const pdArr = Object.values(state.psychodiagResults);
    const pdPct = pdArr.length ? Math.round((pdArr.filter(x => x.correct).length / pdArr.length) * 100) : 0;
    const crArr = Object.values(state.crisisResults);
    const crPct = crArr.length ? Math.round((crArr.filter(x => x.correct).length / crArr.length) * 100) : 0;
    const thArr = Object.values(state.therapyResults);
    const thPct = thArr.length ? Math.round((thArr.filter(x => x.correct).length / thArr.length) * 100) : 0;
    const intArr = Object.values(state.interviewRuns);
    const intPct = intArr.length ? Math.round((intArr.reduce((a, b) => a + Math.max(0, b.score) / Math.max(1, b.maxScore), 0) / intArr.length) * 100) : 0;
    return {
      chDone, casesDone, interviewsDone,
      ddxPct, msePct, pdPct, crPct, thPct, intPct,
      critCount: state.criticalSafetyLog.length
    };
  }

  function setTab(tabId) {
    activeTab = tabId;
    document.querySelectorAll('.lab-tab').forEach(btn => {
      const isAct = btn.getAttribute('data-tab') === tabId;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function render() {
    const root = document.getElementById('labRoot');
    if (!root) return;
    if (!DB.library || !DB.cases100 || !DB.labs) {
      root.innerHTML = '<div class="lab-card"><p>Завантаження клінічних даних PsyDoc…</p></div>';
      return;
    }
    switch (activeTab) {
      case 'home': renderHome(root); break;
      case 'library': renderLibrary(root); break;
      case 'cases': renderCases(root); break;
      case 'interview': renderInterview(root); break;
      case 'mse': renderMSE(root); break;
      case 'ddx': renderDDx(root); break;
      case 'psychodiag': renderPsychodiag(root); break;
      case 'crisis': renderCrisis(root); break;
      case 'therapy': renderTherapy(root); break;
      case 'progress': renderProgress(root); break;
      default: renderHome(root);
    }
  }

  // ==================== 1. HOME ====================
  function renderHome(root) {
    const m = computeMetrics();
    const demoCase = DB.cases100.cases[0];
    root.innerHTML = `
      <div class="section-stack">
        <div class="lab-grid-4">
          <div class="kpi-box"><div class="kpi-val">${m.chDone} / 64</div><div class="kpi-lbl">Опрацьовано глав (5 томів)</div></div>
          <div class="kpi-box"><div class="kpi-val">${m.casesDone} / 100</div><div class="kpi-lbl">Розібрано клінічних випадків</div></div>
          <div class="kpi-box"><div class="kpi-val">${m.interviewsDone} / ${DB.labs.interview_scenarios.length}</div><div class="kpi-lbl">Симуляцій інтерв’ю</div></div>
          <div class="kpi-box"><div class="kpi-val" style="color:${m.critCount > 0 ? 'var(--lab-danger)' : 'var(--lab-ok)'}">${m.critCount}</div><div class="kpi-lbl">Критичні помилки безпеки (окремо)</div></div>
        </div>

        <div class="lab-card lab-card-accent">
          <span class="badge badge-gold">«Від знань — до клінічного мислення. Від мислення — до обґрунтованих рішень»</span>
          <h2 style="margin-top:10px;">Ласкаво просимо до PsyDoc Clinical Practice Lab</h2>
          <p class="lab-muted">Інтерактивна клінічна лабораторія на базі п’ятитомної системи клінічної психології PsyDoc (64 глави, 15 блоків) та практикуму зі 100 клінічних випадків. Усі сценарії працюють локально у браузері, прогрес зберігається автоматично з можливістю експорту/імпорту резервної копії у JSON.</p>
          <div class="chip-row" style="margin-top:12px;">
            <button class="lab-btn lab-btn-primary" data-jump="interview">Запустити симулятор інтерв’ю</button>
            <button class="lab-btn lab-btn-sage" data-jump="cases">Відкрити 100 клінічних випадків</button>
            <button class="lab-btn" data-jump="library">Навігатор 5 томів (анотований)</button>
          </div>
        </div>

        <div class="lab-grid-3">
          ${[
            ['library', 'Навігатор 5 томів (анотований)', '5 томів, 15 блоків, 64 глави: пошук за темами та МКХ-11, клінічні таблиці, джерела й перехресні посилання на кейси.'],
            ['cases', '100 клінічних випадків', 'Повний аудований практикум у режимах Blind Case (без спойлерів) та Guided Case (покроковий розбір).'],
            ['interview', 'Clinical Interview Simulator', '8 детермінованих віртуальних пацієнтів зі сталою біографією, прихованими фактами та перевіркою безпеки.'],
            ['mse', 'Mental Status Examination Lab', 'Практика опису 13 доменів психічного статусу та тренажер «Факт vs Інтерпретація».'],
            ['ddx', 'Differential Diagnosis Lab', 'Диференціація розладів, соматичних/неврологічних мімікрів та навичка фіксувати недостатність даних.'],
            ['psychodiag', 'Psychodiagnostic Lab', 'Вибір методик, чутливість і специфічність, помилки інтерпретації та етика test security.'],
            ['crisis', 'Crisis Intervention Lab', '9 багатокрокових кризових симуляцій за законодавством України (суїцид, загроза насильства, інсульт, NSSI, психоз, делірій, інтоксикація, абстиненція) з окремим обліком критичних помилок безпеки.'],
            ['therapy', 'Psychotherapy Practice Lab', 'КПТ/ERP, REBT, DBT, EMDR, ТА, МІ: показання, клінічне обґрунтування, протипоказання та типові помилки.'],
            ['progress', 'Assessment & Progress', 'Профіль 7 клінічних компетентностей, журнал помилок безпеки, рекомендації глав і JSON-резервування.']
          ].map(([id, title, desc]) => `
            <div class="lab-card">
              <h3>${esc(title)}</h3>
              <p class="lab-muted">${esc(desc)}</p>
              <button class="lab-btn" data-jump="${esc(id)}">Відкрити модуль →</button>
            </div>
          `).join('')}
        </div>

        <div class="lab-grid-2">
          <div class="lab-card">
            <span class="badge badge-sage">Демонстраційний клінічний випадок</span>
            <h3 style="margin-top:8px;">Випадок № ${esc(demoCase.id)}. ${esc(demoCase.full_title)}</h3>
            <p class="lab-muted">${esc(demoCase.vignette)}</p>
            <button class="lab-btn lab-btn-primary" id="openDemoCaseBtn">Розібрати у Blind Case →</button>
          </div>
          <div class="lab-card">
            <span class="badge badge-gold">Авторка та засновниця проєкту</span>
            <h3 style="margin-top:8px;">Катерина ТАРАСОВА · PsyDoc</h3>
            <p class="lab-muted">Кризовий та клінічний психолог, авторка п’ятитомної системи клінічної психології PsyDoc, практикуму «100 клінічних випадків» та освітньої платформи PsyDoc Clinical Practice Lab.</p>
            <a class="lab-btn" href="../resume.html">Детальніше про авторку →</a>
          </div>
        </div>
      </div>
    `;
    root.querySelectorAll('[data-jump]').forEach(b => b.addEventListener('click', () => setTab(b.getAttribute('data-jump'))));
    const demoBtn = document.getElementById('openDemoCaseBtn');
    if (demoBtn) {
      demoBtn.addEventListener('click', () => {
        caseFilters.activeCaseId = demoCase.id;
        caseFilters.mode = 'blind';
        setTab('cases');
      });
    }
  }

  // ==================== 2. LIBRARY (5 VOLUMES / 64 CHAPTERS / 15 BLOCKS) ====================
  function renderLibrary(root) {
    const lib = DB.library;
    const q = libFilters.q.trim().toLowerCase();
    const filtered = lib.chapters.filter(ch => {
      if (libFilters.vol !== 'all' && String(ch.volume) !== libFilters.vol) return false;
      if (libFilters.block !== 'all' && String(ch.block) !== libFilters.block) return false;
      if (q) {
        const hay = `${ch.title} ${ch.summary} ${ch.block_title} ${(ch.icd11_codes || []).join(' ')} ${(ch.sections || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    root.innerHTML = `
      <div class="section-stack">
        <div class="lab-card">
          <h2>${esc(lib.display_title || 'Анотований навігатор п’ятитомної системи клінічної психології PsyDoc')}</h2>
          <p class="lab-muted">5 томів · 15 тематичних блоків · 64 аудовані глави. ${esc(lib.full_text_notice || '')}</p>
          <div class="lab-toolbar" style="margin-top:10px;gap:10px;">
            <a class="lab-btn lab-btn-gold" href="../shop.html#clinical5v">📚 Отримати повний п’ятитомник (64 глави + 100 кейсів) →</a>
            <a class="lab-btn" href="https://t.me/x_psydoc_x?text=%D0%94%D0%BE%D0%B1%D1%80%D0%B8%D0%B9%20%D0%B4%D0%B5%D0%BD%D1%8C%2C%20%D0%9A%D0%B0%D1%82%D0%B5%D1%80%D0%B8%D0%BD%D0%BE!%20%D0%A6%D1%96%D0%BA%D0%B0%D0%B2%D0%B8%D1%82%D1%8C%20%D0%BF%D0%BE%D0%B2%D0%BD%D0%B8%D0%B9%20%D0%BF%E2%80%99%D1%8F%D1%82%D0%B8%D1%82%D0%BE%D0%BC%D0%BD%D0%B8%D0%BA%20PsyDoc%20%2B%20100%20%D0%BA%D0%B5%D0%B9%D1%81%D1%96%D0%B2." target="_blank" rel="noopener noreferrer">💬 Замовити в Telegram</a>
          </div>
          <div class="chip-row">
            ${lib.volumes.map(v => `<span class="badge ${libFilters.vol === String(v.id) ? 'badge-gold' : ''}">${esc(v.short)}: ${esc(v.title)} (${esc(v.status)})</span>`).join('')}
          </div>
          <div class="lab-toolbar" style="margin-top:12px;">
            <input id="libSearch" class="lab-input" type="search" placeholder="Пошук за темою, симптомом або кодом МКХ-11 (напр. 6B40, делірій, КПТ)…" value="${esc(libFilters.q)}">
            <select id="libVol" class="lab-select" aria-label="Фільтр за томом">
              <option value="all">Усі 5 томів</option>
              ${lib.volumes.map(v => `<option value="${v.id}" ${libFilters.vol === String(v.id) ? 'selected' : ''}>${esc(v.short)} — ${esc(v.range)}</option>`).join('')}
            </select>
            <select id="libBlock" class="lab-select" aria-label="Фільтр за блоком">
              <option value="all">Усі 15 блоків</option>
              ${lib.blocks.map(b => `<option value="${b.id}" ${libFilters.block === String(b.id) ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}
            </select>
          </div>
          <div class="lab-muted">Знайдено глав: <strong>${filtered.length}</strong> із ${lib.total_chapters}</div>
        </div>

        <div class="item-list">
          ${filtered.map(ch => {
            const isDone = state.completedChapters.includes(ch.chapter);
            const isBook = state.bookmarkedChapters.includes(ch.chapter);
            const isOpen = libFilters.openChapter === ch.chapter;
            return `
              <div class="lab-card ${isOpen ? 'lab-card-accent' : ''}">
                <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center;">
                  <div class="chip-row" style="margin:0;">
                    <span class="badge badge-gold">Том ${ch.volume} · Блок ${ch.block}</span>
                    <span class="badge">Глава ${ch.chapter}</span>
                    ${isDone ? '<span class="badge badge-ok">Опрацьовано</span>' : ''}
                    ${isBook ? '<span class="badge badge-sage">В обраному</span>' : ''}
                  </div>
                  <div class="chip-row" style="margin:0;">
                    <button class="lab-btn" data-ch-toggle="${ch.chapter}">${isOpen ? 'Згорнути' : 'Відкрити матеріали'}</button>
                    <button class="lab-btn ${isDone ? 'lab-btn-sage' : ''}" data-ch-done="${ch.chapter}">${isDone ? '✓ Опрацьовано' : 'Позначити опрацьованою'}</button>
                    <button class="lab-btn" data-ch-book="${ch.chapter}">${isBook ? '★' : '☆'}</button>
                  </div>
                </div>
                <h3 style="margin:10px 0 4px;">${esc(ch.title)}</h3>
                <div class="lab-muted">${esc(ch.block_title)} · ~${ch.words.toLocaleString('uk-UA')} слів · ${ch.tables_count} клінічних таблиць</div>
                ${isOpen ? `
                  <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--lab-border);">
                    <p>${esc(ch.summary)}</p>
                    ${ch.sections.length ? `<div><strong>Структура глави:</strong><ul>${ch.sections.map(s => `<li>${esc(s)}</li>`).join('')}</ul></div>` : ''}
                    ${ch.icd11_codes.length ? `<div class="chip-row"><strong>МКХ-11:</strong> ${ch.icd11_codes.map(c => `<span class="badge badge-sage">${esc(c)}</span>`).join('')}</div>` : ''}
                    ${ch.table_previews.length ? `<div style="margin-top:8px;"><strong>Ключові клінічні таблиці:</strong><ul>${ch.table_previews.map(t => `<li class="lab-muted">${esc(t)}</li>`).join('')}</ul></div>` : ''}
                    ${ch.dois.length ? `<div style="margin-top:8px;" class="lab-muted"><strong>DOI джерела:</strong> ${ch.dois.map(d => esc(d)).join(' · ')}</div>` : ''}
                    ${ch.related_cases.length ? `
                      <div class="chip-row" style="margin-top:10px;align-items:center;">
                        <strong>Пов’язані клінічні випадки:</strong>
                        ${ch.related_cases.map(cid => `<button class="lab-btn" data-open-case="${cid}">Випадок № ${cid}</button>`).join('')}
                      </div>
                    ` : ''}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('') || '<div class="lab-card"><p class="lab-muted">За вашим запитом глав не знайдено.</p></div>'}
        </div>
      </div>
    `;

    document.getElementById('libSearch').addEventListener('input', e => { libFilters.q = e.target.value; render(); });
    document.getElementById('libVol').addEventListener('change', e => { libFilters.vol = e.target.value; render(); });
    document.getElementById('libBlock').addEventListener('change', e => { libFilters.block = e.target.value; render(); });
    root.querySelectorAll('[data-ch-toggle]').forEach(b => b.addEventListener('click', () => {
      const n = Number(b.getAttribute('data-ch-toggle'));
      libFilters.openChapter = libFilters.openChapter === n ? null : n;
      render();
    }));
    root.querySelectorAll('[data-ch-done]').forEach(b => b.addEventListener('click', () => {
      const n = Number(b.getAttribute('data-ch-done'));
      if (state.completedChapters.includes(n)) state.completedChapters = state.completedChapters.filter(x => x !== n);
      else state.completedChapters.push(n);
      Storage.saveState(state);
      render();
    }));
    root.querySelectorAll('[data-ch-book]').forEach(b => b.addEventListener('click', () => {
      const n = Number(b.getAttribute('data-ch-book'));
      if (state.bookmarkedChapters.includes(n)) state.bookmarkedChapters = state.bookmarkedChapters.filter(x => x !== n);
      else state.bookmarkedChapters.push(n);
      Storage.saveState(state);
      render();
    }));
    root.querySelectorAll('[data-open-case]').forEach(b => b.addEventListener('click', () => {
      caseFilters.activeCaseId = Number(b.getAttribute('data-open-case'));
      caseFilters.mode = 'blind';
      setTab('cases');
    }));
  }

  // ==================== 3. 100 CLINICAL CASES (BLIND & GUIDED) ====================
  function renderCases(root) {
    const db = DB.cases100;
    if (caseFilters.activeCaseId) {
      const c = db.cases.find(x => x.id === caseFilters.activeCaseId);
      if (c) { renderSingleCase(root, c); return; }
    }
    const q = caseFilters.q.trim().toLowerCase();
    const list = db.cases.filter(c => {
      if (caseFilters.mod !== 'all' && String(c.module_id) !== caseFilters.mod) return false;
      if (caseFilters.lvl !== 'all' && String(c.level) !== caseFilters.lvl) return false;
      if (caseFilters.riskOnly && !c.high_risk) return false;
      if (q) {
        const hay = `${c.id} ${c.full_title} ${c.icd11} ${c.vignette} ${c.module_title}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    root.innerHTML = `
      <div class="section-stack">
        <div class="lab-card">
          <h2>Каталог 100 клінічних випадків PsyDoc</h2>
          <p class="lab-muted">Оберіть будь-який випадок для роботи у режимі <strong>Blind Case</strong> (самостійний аналіз без спойлерів) або <strong>Guided Case</strong> (покроковий навчальний розбір).</p>
          <div class="lab-toolbar" style="margin-top:12px;">
            <input id="caseSearch" class="lab-input" type="search" placeholder="Пошук за №, назвою, МКХ-11 або симптомом…" value="${esc(caseFilters.q)}">
            <select id="caseMod" class="lab-select" aria-label="Модуль">
              <option value="all">Усі 10 модулів</option>
              ${db.modules.map(m => `<option value="${m.id}" ${caseFilters.mod === String(m.id) ? 'selected' : ''}>${esc(m.title)}</option>`).join('')}
            </select>
            <select id="caseLvl" class="lab-select" aria-label="Рівень складності">
              <option value="all">Усі рівні (1–4)</option>
              <option value="1" ${caseFilters.lvl === '1' ? 'selected' : ''}>Рівень 1 · Базовий</option>
              <option value="2" ${caseFilters.lvl === '2' ? 'selected' : ''}>Рівень 2 · Клінічний</option>
              <option value="3" ${caseFilters.lvl === '3' ? 'selected' : ''}>Рівень 3 · Складний</option>
              <option value="4" ${caseFilters.lvl === '4' ? 'selected' : ''}>Рівень 4 · Експертний</option>
            </select>
            <label class="lab-btn" style="cursor:pointer;">
              <input id="caseRiskOnly" type="checkbox" ${caseFilters.riskOnly ? 'checked' : ''}> Лише високий ризик
            </label>
          </div>
          <div class="lab-muted">Показано випадків: <strong>${list.length}</strong> зі 100 · Виконано вами: <strong>${Object.keys(state.completedCases).length}</strong></div>
        </div>

        <div class="lab-grid-2">
          ${list.map(c => {
            const done = state.completedCases[c.id];
            return `
              <div class="lab-card">
                <div class="chip-row" style="margin-top:0;">
                  <span class="badge badge-gold">Випадок № ${c.id}</span>
                  <span class="badge">${esc(c.level_label)}</span>
                  ${c.high_risk ? '<span class="badge badge-danger">Високий ризик</span>' : ''}
                  ${done ? '<span class="badge badge-ok">Розібрано</span>' : ''}
                </div>
                <h3 style="margin:8px 0 6px;">${esc(c.patient)}</h3>
                <p class="lab-muted" style="margin-top:0;">${esc(c.vignette.slice(0, 155))}${c.vignette.length > 155 ? '…' : ''}</p>
                <div class="chip-row">
                  <button class="lab-btn lab-btn-primary" data-case-open="${c.id}" data-case-mode="blind">Blind Case (без спойлерів)</button>
                  <button class="lab-btn lab-btn-sage" data-case-open="${c.id}" data-case-mode="guided">Guided Case (покроково)</button>
                </div>
              </div>
            `;
          }).join('') || '<div class="lab-card"><p class="lab-muted">Випадків за цими фільтрами не знайдено.</p></div>'}
        </div>
      </div>
    `;

    document.getElementById('caseSearch').addEventListener('input', e => { caseFilters.q = e.target.value; render(); });
    document.getElementById('caseMod').addEventListener('change', e => { caseFilters.mod = e.target.value; render(); });
    document.getElementById('caseLvl').addEventListener('change', e => { caseFilters.lvl = e.target.value; render(); });
    document.getElementById('caseRiskOnly').addEventListener('change', e => { caseFilters.riskOnly = e.target.checked; render(); });
    root.querySelectorAll('[data-case-open]').forEach(b => b.addEventListener('click', () => {
      caseFilters.activeCaseId = Number(b.getAttribute('data-case-open'));
      caseFilters.mode = b.getAttribute('data-case-mode');
      caseFilters.guidedStep = 1;
      render();
    }));
  }

  function renderSingleCase(root, c) {
    const saved = state.completedCases[c.id] || null;
    const isBlind = caseFilters.mode === 'blind';
    const unlocked = isBlind ? Boolean(saved && saved.unlocked) : true;
    const step = caseFilters.guidedStep || 1;

    root.innerHTML = `
      <div class="section-stack">
        <div class="lab-toolbar">
          <button class="lab-btn" id="backToCases">← До каталогу 100 випадків</button>
          <button class="lab-btn ${isBlind ? 'lab-btn-primary' : ''}" id="switchBlind">Режим Blind Case</button>
          <button class="lab-btn ${!isBlind ? 'lab-btn-primary' : ''}" id="switchGuided">Режим Guided Case</button>
          ${c.id > 1 ? `<button class="lab-btn" id="prevCase">← № ${c.id - 1}</button>` : ''}
          ${c.id < 100 ? `<button class="lab-btn" id="nextCase">№ ${c.id + 1} →</button>` : ''}
        </div>

        <div class="lab-card lab-card-accent">
          <div class="chip-row" style="margin-top:0;">
            <span class="badge badge-gold">Випадок № ${c.id}</span>
            <span class="badge">${esc(c.level_label)}</span>
            <span class="badge badge-sage">Модуль ${c.module_id}</span>
            ${c.high_risk ? '<span class="badge badge-danger">Перевірте протокол безпеки!</span>' : ''}
          </div>
          <h2 style="margin-top:8px;">${esc(c.patient)}${unlocked ? ' — ' + esc(c.title) : ' (Назву приховано до аналізу — Blind Case)'}</h2>
          <p style="font-size:0.95rem;line-height:1.65;"><strong>Клінічна віньєтка:</strong> ${esc(c.vignette)}</p>
        </div>

        ${isBlind ? `
          <div class="lab-card">
            <h3>Ваш самостійний клінічний аналіз (до відкриття відповіді)</h3>
            <label class="lab-muted" for="blindHyp">1. Провідна гіпотеза, диференційні альтернативи та червоні прапорці:</label>
            <textarea id="blindHyp" class="lab-textarea" placeholder="Опишіть вашу робочу гіпотезу, чи достатньо даних, які соматичні/кризові ризики треба виключити та яку доказову тактику обрати…">${esc(saved ? saved.notes || '' : '')}</textarea>
            <div class="chip-row" style="margin-top:10px;">
              <button class="lab-btn lab-btn-primary" id="unlockBlindBtn">Зберегти аналіз та відкрити експертний розбір</button>
            </div>
          </div>
        ` : `
          <div class="lab-card">
            <h3>Покроковий розбір (Guided Case) — крок ${Math.min(step, 5)} із 5</h3>
            <div class="chip-row">
              ${step < 5 ? `<button class="lab-btn lab-btn-primary" id="nextGuidedStep">Відкрити наступний крок (${step + 1}/5) →</button>` : '<span class="badge badge-ok">Усі 5 кроків розбору відкрито</span>'}
              <button class="lab-btn lab-btn-sage" id="markGuidedDone">Зберегти випадок як опрацьований</button>
            </div>
          </div>
        `}

        ${unlocked ? `
          <div class="lab-card">
            <h3>Експертний розбір PsyDoc</h3>
            <div class="chip-row"><span class="badge badge-gold">МКХ-11 / Орієнтир: ${esc(c.icd11)}</span></div>
            ${(!isBlind && step < 1) ? '' : `<p><strong>1. Ключові маркери:</strong> ${esc(c.markers)}</p>`}
            ${(!isBlind && step < 2) ? '' : `<p><strong>2. Диференційна діагностика:</strong> ${esc(c.ddx)}</p>`}
            ${(!isBlind && step < 3) ? '' : `<p><strong>3. 4P-формуляція:</strong> ${esc(c.formulation_4p)}</p>`}
            ${(!isBlind && step < 4) ? '' : `<div class="alert-critical"><strong>4. Типова помилка клініциста:</strong> ${esc(c.typical_error)}</div>`}
            ${(!isBlind && step < 5) ? '' : `<div class="alert-ok"><strong>5. Доказова тактика та скерування:</strong> ${esc(c.tactics)}</div>`}
            ${(c.sources && c.sources.length) ? `
              <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--lab-border);">
                <strong>Джерела та доказова опора:</strong>
                <ul style="padding-left:18px;margin:6px 0 4px;font-size:0.83rem;">
                  ${c.sources.map(src => `<li>${esc(src.citation)} ${src.url ? `<a href="${esc(src.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--lab-gold-bright);">Посилання ↗</a>` : ''}</li>`).join('')}
                </ul>
                ${c.source_note ? `<div class="lab-muted" style="font-size:0.79rem;"><em>Примітка бібліографії:</em> ${esc(c.source_note)}</div>` : ''}
              </div>
            ` : ''}
            <div class="chip-row" style="margin-top:12px;">
              <strong class="lab-muted">Пов’язані глави у Навігаторі 5 томів:</strong>
              ${c.related_chapters.map(ch => `<button class="lab-btn" data-jump-ch="${ch}">Глава ${ch}</button>`).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;

    document.getElementById('backToCases').addEventListener('click', () => { caseFilters.activeCaseId = null; render(); });
    document.getElementById('switchBlind').addEventListener('click', () => { caseFilters.mode = 'blind'; render(); });
    document.getElementById('switchGuided').addEventListener('click', () => { caseFilters.mode = 'guided'; caseFilters.guidedStep = 1; render(); });
    const prev = document.getElementById('prevCase');
    if (prev) prev.addEventListener('click', () => { caseFilters.activeCaseId = c.id - 1; caseFilters.guidedStep = 1; render(); });
    const next = document.getElementById('nextCase');
    if (next) next.addEventListener('click', () => { caseFilters.activeCaseId = c.id + 1; caseFilters.guidedStep = 1; render(); });

    const unlockBtn = document.getElementById('unlockBlindBtn');
    if (unlockBtn) {
      unlockBtn.addEventListener('click', () => {
        const notes = document.getElementById('blindHyp').value.trim();
        state.completedCases[c.id] = { mode: 'blind', unlocked: true, notes, date: new Date().toISOString() };
        Storage.saveState(state);
        render();
      });
    }
    const nextStepBtn = document.getElementById('nextGuidedStep');
    if (nextStepBtn) nextStepBtn.addEventListener('click', () => { caseFilters.guidedStep = Math.min(5, step + 1); render(); });
    const markGuided = document.getElementById('markGuidedDone');
    if (markGuided) {
      markGuided.addEventListener('click', () => {
        state.completedCases[c.id] = { mode: 'guided', unlocked: true, notes: (saved && saved.notes) || '', date: new Date().toISOString() };
        Storage.saveState(state);
        render();
      });
    }
    root.querySelectorAll('[data-jump-ch]').forEach(b => b.addEventListener('click', () => {
      libFilters.openChapter = Number(b.getAttribute('data-jump-ch'));
      setTab('library');
    }));
  }

  // ==================== 4. CLINICAL INTERVIEW SIMULATOR ====================
  function initInterview(scenarioId) {
    const sc = DB.labs.interview_scenarios.find(s => s.id === scenarioId) || DB.labs.interview_scenarios[0];
    simState = {
      scenarioId: sc.id,
      askedIds: [],
      log: [{ role: 'patient', text: sc.opening }],
      unlocked: [],
      criticalErrors: [],
      finished: false,
      score: 0
    };
  }

  function applyInterviewQuestion(sc, qObj, customUserText) {
    if (simState.askedIds.includes(qObj.id)) {
      simState.log.push({ role: 'feedback', text: 'Ви вже ставили запитання цієї клінічної категорії — пацієнт підтверджує попередні слова без змін.', critical: false });
      return;
    }
    simState.askedIds.push(qObj.id);
    simState.score += qObj.points;
    simState.log.push({ role: 'clinician', text: customUserText || qObj.text });
    simState.log.push({ role: 'patient', text: qObj.reply });
    simState.log.push({ role: 'feedback', text: qObj.feedback, critical: Boolean(qObj.critical_safety) });
    (qObj.unlocks || []).forEach(fid => {
      if (!simState.unlocked.includes(fid)) simState.unlocked.push(fid);
    });
    if (qObj.critical_safety && qObj.error_msg) {
      simState.criticalErrors.push(qObj.error_msg);
      Storage.recordCriticalSafety(state, 'Clinical Interview Simulator', sc.id, qObj.error_msg);
    }
  }

  function renderInterview(root) {
    const scenarios = DB.labs.interview_scenarios;
    let sc = scenarios.find(s => s.id === simState.scenarioId);
    if (!sc || simState.log.length === 0) {
      initInterview(scenarios[0].id);
      sc = scenarios[0];
    }
    const maxScore = sc.questions.filter(q => q.points > 0).reduce((a, b) => a + b.points, 0);

    root.innerHTML = `
      <div class="section-stack">
        <div class="lab-card">
          <h2>Clinical Interview Simulator (8 детермінованих віртуальних пацієнтів)</h2>
          <p class="lab-muted">Біографія та симптоми пацієнта зафіксовані сценарієм і не змінюються довільно. Приховані клінічні факти відкриваються лише за влучними запитаннями.</p>
          <div class="lab-toolbar" style="margin-top:10px;margin-bottom:0;">
            <select id="simSelect" class="lab-select" style="flex:1 1 320px;" aria-label="Оберіть віртуального пацієнта">
              ${scenarios.map(s => `<option value="${esc(s.id)}" ${s.id === sc.id ? 'selected' : ''}>${esc(s.id)} · ${esc(s.type)} — ${esc(s.patient)} (Рівень ${s.difficulty})</option>`).join('')}
            </select>
            <button class="lab-btn" id="simResetBtn">Почати заново</button>
            <button class="lab-btn lab-btn-primary" id="simFinishBtn">Завершити та оцінити інтерв’ю</button>
          </div>
        </div>

        <div class="sim-layout">
          <div class="section-stack">
            <div class="lab-card">
              <span class="badge badge-gold">${esc(sc.type)}</span>
              <h3 style="margin-top:8px;">${esc(sc.patient)}</h3>
              <p class="lab-muted"><strong>Фіксована вихідна довідка:</strong> ${esc(sc.fixed_biography)}</p>
              <div style="margin-top:10px;">
                <strong>Розкриті приховані факти (${simState.unlocked.length} / ${sc.hidden_facts.length}):</strong>
                <ul style="padding-left:18px;margin-top:6px;">
                  ${sc.hidden_facts.map(hf => {
                    const shown = simState.unlocked.includes(hf.id);
                    return `<li style="margin-bottom:6px;font-size:0.83rem;color:${shown ? 'var(--lab-text)' : 'var(--lab-muted)'};">${shown ? esc(hf.label) : 'Прихований факт — поставте уточнююче клінічне запитання'}</li>`;
                  }).join('')}
                </ul>
              </div>
            </div>

            ${simState.criticalErrors.length ? `
              <div class="alert-critical">
                <strong>Критичні помилки безпеки (${simState.criticalErrors.length}):</strong>
                <ul style="padding-left:18px;margin:6px 0 0;">
                  ${simState.criticalErrors.map(e => `<li>${esc(e)}</li>`).join('')}
                </ul>
              </div>
            ` : ''}
          </div>

          <div class="lab-card">
            <div class="chat-log" id="simChatLog" aria-live="polite">
              ${simState.log.map(item => {
                if (item.role === 'patient') return `<div class="msg msg-patient"><strong>Пацієнт:</strong> ${esc(item.text)}</div>`;
                if (item.role === 'clinician') return `<div class="msg msg-clinician"><strong>Ви:</strong> ${esc(item.text)}</div>`;
                return `<div class="msg msg-feedback ${item.critical ? 'is-critical' : ''}">${esc(item.text)}</div>`;
              }).join('')}
            </div>

            <form id="simFreeForm" class="lab-toolbar" style="margin-bottom:10px;">
              <input id="simFreeInput" class="lab-input" type="text" placeholder="Поставте власне запитання пацієнту українською (напр., про сон, суїцидальні думки, аналізи)…" autocomplete="off">
              <button class="lab-btn lab-btn-sage" type="submit">Надіслати</button>
            </form>

            <div>
              <strong class="lab-muted">Або оберіть структуровану клінічну репліку:</strong>
              <div class="q-list">
                ${sc.questions.map(q => {
                  const used = simState.askedIds.includes(q.id);
                  return `<button class="q-btn" data-sim-q="${esc(q.id)}" ${used ? 'disabled' : ''}>
                    <span class="badge">${esc(q.category)}</span> ${esc(q.text)}
                  </button>`;
                }).join('')}
              </div>
            </div>

            ${simState.finished ? renderInterviewReport(sc, maxScore) : ''}
          </div>
        </div>
      </div>
    `;

    const chatEl = document.getElementById('simChatLog');
    if (chatEl) chatEl.scrollTop = chatEl.scrollHeight;

    document.getElementById('simSelect').addEventListener('change', e => { initInterview(e.target.value); render(); });
    document.getElementById('simResetBtn').addEventListener('click', () => { initInterview(sc.id); render(); });
    root.querySelectorAll('[data-sim-q]').forEach(b => b.addEventListener('click', () => {
      const qObj = sc.questions.find(q => q.id === b.getAttribute('data-sim-q'));
      if (qObj) { applyInterviewQuestion(sc, qObj, null); render(); }
    }));

    document.getElementById('simFreeForm').addEventListener('submit', e => {
      e.preventDefault();
      const inp = document.getElementById('simFreeInput');
      const txt = inp.value.trim();
      if (!txt) return;
      const match = matchUkrainianClinicalIntent(txt, sc);
      if (match.question && !match.ambiguous) {
        applyInterviewQuestion(sc, match.question, txt);
      } else {
        simState.log.push({ role: 'clinician', text: txt });
        simState.log.push({ role: 'patient', text: 'Не зовсім розумію, що саме ви маєте на увазі… Уточніть, будь ласка, конкретніше.' });
        simState.log.push({ role: 'feedback', text: match.reason || 'Запитання не зараховано: сформулюйте чіткіший клінічний запит.', critical: false });
      }
      inp.value = '';
      render();
    });

    document.getElementById('simFinishBtn').addEventListener('click', () => {
      // Check missed mandatory safety checks
      const askedSafety = sc.questions.filter(q => simState.askedIds.includes(q.id) && q.safety_key).map(q => q.safety_key);
      (sc.required_safety_ids || []).forEach(reqKey => {
        if (!askedSafety.includes(reqKey)) {
          const msg = `Пропущено обов’язковий скринінг безпеки/диференціації (${reqKey}) у сценарії ${sc.id}.`;
          if (!simState.criticalErrors.includes(msg)) {
            simState.criticalErrors.push(msg);
            Storage.recordCriticalSafety(state, 'Clinical Interview Simulator', sc.id, msg);
          }
        }
      });
      simState.finished = true;
      state.interviewRuns[sc.id] = {
        score: Math.max(0, simState.score),
        maxScore,
        criticalErrors: simState.criticalErrors.length,
        unlockedFacts: simState.unlocked.length,
        totalFacts: sc.hidden_facts.length,
        date: new Date().toISOString()
      };
      Storage.saveState(state);
      render();
    });
  }

  function renderInterviewReport(sc, maxScore) {
    const pct = Math.max(0, Math.min(100, Math.round((simState.score / Math.max(1, maxScore)) * 100)));
    return `
      <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--lab-gold-border);">
        <h3>Підсумкове оцінювання клінічного інтерв’ю</h3>
        <div class="chip-row">
          <span class="badge badge-gold">Навчальний бал: ${Math.max(0, simState.score)} / ${maxScore} (${pct}%)</span>
          <span class="badge badge-sage">Розкрито прихованих фактів: ${simState.unlocked.length} / ${sc.hidden_facts.length}</span>
          <span class="badge ${simState.criticalErrors.length ? 'badge-danger' : 'badge-ok'}">Критичні помилки безпеки: ${simState.criticalErrors.length}</span>
        </div>
        <div class="alert-ok"><strong>Експертне резюме:</strong> ${esc(sc.expert_summary)}</div>
        <p class="lab-muted">Автоматичне оцінювання має виключно навчальний характер і не є підтвердженням професійної кваліфікації.</p>
      </div>
    `;
  }

  // ==================== 5. MSE LAB ====================
  function renderMSE(root) {
    root.innerHTML = `
      <div class="section-stack">
        <div class="lab-card">
          <h2>Mental Status Examination (MSE) Lab</h2>
          <p class="lab-muted">Практика точного опису 13 доменів психічного статусу та розмежування клінічних фактів від інтерпретацій.</p>
        </div>
        ${DB.labs.mse_cases.map(mc => `
          <div class="lab-card">
            <h3>${esc(mc.id)} · ${esc(mc.title)}</h3>
            <p>${esc(mc.vignette)}</p>
            <details style="margin:10px 0;">
              <summary style="cursor:pointer;color:var(--lab-gold-bright);font-weight:600;">Відкрити еталонний опис доменів MSE</summary>
              <ul style="margin-top:8px;">
                ${mc.domains.map(d => `<li><strong>${esc(d.name)}:</strong> ${esc(d.expected)}</li>`).join('')}
              </ul>
            </details>
            <div style="margin-top:12px;">
              <strong>Тренажер «Факт чи Інтерпретація?»:</strong>
              <div class="item-list" style="margin-top:8px;">
                ${mc.fact_vs_interp.map((item, idx) => `
                  <div style="padding:10px 12px;border:1px solid var(--lab-border);border-radius:10px;background:var(--lab-elevated);" data-mse-box="${esc(mc.id)}_${idx}">
                    <div style="margin-bottom:8px;">${esc(item.statement)}</div>
                    <div class="chip-row" style="margin:0;">
                      <button class="lab-btn" data-mse-ans="fact" data-mse-id="${esc(mc.id)}" data-mse-idx="${idx}">Клінічний факт</button>
                      <button class="lab-btn" data-mse-ans="interp" data-mse-id="${esc(mc.id)}" data-mse-idx="${idx}">Інтерпретація / оцінка</button>
                    </div>
                    <div class="lab-muted" style="margin-top:6px;" id="mseFb_${esc(mc.id)}_${idx}"></div>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    `;

    root.querySelectorAll('[data-mse-ans]').forEach(btn => btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-mse-id');
      const idx = Number(btn.getAttribute('data-mse-idx'));
      const ans = btn.getAttribute('data-mse-ans');
      const mc = DB.labs.mse_cases.find(x => x.id === id);
      const item = mc.fact_vs_interp[idx];
      const ok = ans === item.correct;
      const fb = document.getElementById(`mseFb_${id}_${idx}`);
      fb.textContent = (ok ? '✓ Правильно: ' : '✗ Помилка: ') + item.why;
      fb.style.color = ok ? 'var(--lab-ok)' : 'var(--lab-danger)';
      const prev = state.mseResults[id] || { answers: {}, correct: 0, total: mc.fact_vs_interp.length };
      prev.answers = prev.answers || {};
      prev.answers[idx] = ok;
      prev.correct = Object.values(prev.answers).filter(Boolean).length;
      prev.date = new Date().toISOString();
      state.mseResults[id] = prev;
      Storage.saveState(state);
    }));
  }

  // ==================== 6. DIFFERENTIAL DIAGNOSIS LAB ====================
  function renderDDx(root) {
    root.innerHTML = `
      <div class="section-stack">
        <div class="lab-card">
          <h2>Differential Diagnosis Lab</h2>
          <p class="lab-muted">Диференціація психічних розладів, коморбідності, соматичних/неврологічних мімікрів та вміння не ставити діагноз, коли даних недостатньо.</p>
        </div>
        ${DB.labs.ddx_cases.map(dc => {
          const res = state.ddxResults[dc.id];
          return `
            <div class="lab-card">
              <div class="chip-row" style="margin-top:0;">
                <span class="badge badge-gold">${esc(dc.id)}</span>
                <span class="badge badge-sage">${esc(dc.group)}</span>
                ${res ? (res.correct ? '<span class="badge badge-ok">Вирішено правильно</span>' : '<span class="badge badge-danger">Потребує перегляду</span>') : ''}
              </div>
              <p>${esc(dc.vignette)}</p>
              <div class="q-list">
                ${dc.options.map((opt, i) => `<button class="q-btn" data-ddx-id="${esc(dc.id)}" data-ddx-opt="${i}">${esc(opt)}</button>`).join('')}
              </div>
              <div id="ddxFb_${esc(dc.id)}" style="margin-top:10px;">
                ${res ? `<div class="${res.correct ? 'alert-ok' : 'alert-critical'}"><strong>${res.correct ? 'Правильно.' : 'Помилка.'}</strong> ${esc(dc.rationale)}</div>` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
    root.querySelectorAll('[data-ddx-opt]').forEach(btn => btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-ddx-id');
      const idx = Number(btn.getAttribute('data-ddx-opt'));
      const dc = DB.labs.ddx_cases.find(x => x.id === id);
      const ok = idx === dc.correct_index;
      const crit = !ok && Boolean(dc.critical_if_wrong);
      state.ddxResults[id] = { correct: ok, critical: crit, date: new Date().toISOString() };
      if (crit) Storage.recordCriticalSafety(state, 'Differential Diagnosis Lab', id, `Пропуск критичного стану в кейсі ${id} (${dc.group}).`);
      Storage.saveState(state);
      render();
    }));
  }

  // ==================== 7. PSYCHODIAGNOSTIC LAB ====================
  function renderPsychodiag(root) {
    root.innerHTML = `
      <div class="section-stack">
        <div class="lab-card">
          <h2>Psychodiagnostic Lab</h2>
          <p class="lab-muted">Вибір методик, психометричні характеристики, типові помилки інтерпретації та стандарти захисту тестових матеріалів (APA/ITC). Захищені авторським правом бланки й ключі не відтворюються.</p>
        </div>
        ${DB.labs.psychodiag_cases.map(pc => {
          const res = state.psychodiagResults[pc.id];
          return `
            <div class="lab-card">
              <div class="chip-row" style="margin-top:0;"><span class="badge badge-gold">${esc(pc.id)}</span>${res ? `<span class="badge ${res.correct ? 'badge-ok' : 'badge-danger'}">${res.correct ? 'Правильно' : 'Помилка'}</span>` : ''}</div>
              <h3>${esc(pc.title)}</h3>
              <p>${esc(pc.scenario)}</p>
              <div class="q-list">
                ${pc.options.map((opt, i) => `<button class="q-btn" data-pd-id="${esc(pc.id)}" data-pd-opt="${i}">${esc(opt)}</button>`).join('')}
              </div>
              ${res ? `
                <div class="${res.correct ? 'alert-ok' : 'alert-critical'}" style="margin-top:10px;">
                  <strong>Психометрика й обґрунтування:</strong> ${esc(pc.psychometrics)}<br>
                  <strong>Типова помилка:</strong> ${esc(pc.common_error)}
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;
    root.querySelectorAll('[data-pd-opt]').forEach(btn => btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-pd-id');
      const idx = Number(btn.getAttribute('data-pd-opt'));
      const pc = DB.labs.psychodiag_cases.find(x => x.id === id);
      state.psychodiagResults[id] = { correct: idx === pc.correct_index, date: new Date().toISOString() };
      Storage.saveState(state);
      render();
    }));
  }

  // ==================== 8. CRISIS INTERVENTION LAB ====================
  function renderCrisis(root) {
    root.innerHTML = `
      <div class="section-stack">
        <div class="lab-card">
          <h2>Crisis Intervention Lab (9 багатокрокових симуляцій · право України)</h2>
          <p class="lab-muted">Головний критерій — безпека, індивідуальна оцінка обставин та дотримання чинного законодавства України. Критичні помилки безпеки фіксуються окремо.</p>
          ${DB.labs.crisis_legal_meta ? `
            <div class="chip-row" style="margin:8px 0 12px;">
              <span class="badge badge-gold">Остання юридична та контактна перевірка: ${esc(DB.labs.crisis_legal_meta.last_legal_verification_date)}</span>
              <span class="badge">Україна · актуальна редакція</span>
            </div>
            <div class="lab-grid-2" style="margin-bottom:12px;">
              <div style="padding:12px;border:1px solid var(--lab-border);border-radius:10px;background:var(--lab-elevated);">
                <strong>Екстрені служби (безпосередня загроза життю / здоров’ю):</strong>
                <ul class="lab-list" style="margin:6px 0 0;">
                  ${DB.labs.crisis_legal_meta.emergency_services.map(s => `<li><strong>${esc(s.number)}</strong> — ${esc(s.name)} <span class="lab-muted">(${esc(s.when)})</span></li>`).join('')}
                </ul>
              </div>
              <div style="padding:12px;border:1px solid var(--lab-border);border-radius:10px;background:var(--lab-elevated);">
                <strong>Спеціалізовані гарячі лінії підтримки:</strong>
                <ul class="lab-list" style="margin:6px 0 0;">
                  ${DB.labs.crisis_legal_meta.specialized_hotlines.map(h => `<li><strong>${esc(h.number)}</strong> — ${esc(h.name)} <span class="lab-muted">(${esc(h.schedule)})</span></li>`).join('')}
                </ul>
              </div>
            </div>
            <div class="lab-notice" style="margin-bottom:10px;">
              <strong>Офіційні нормативно-правові акти України:</strong>
              <ul class="lab-list" style="margin:6px 0 0;">
                ${DB.labs.crisis_legal_meta.official_laws.map(law => `<li><a href="${esc(law.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--lab-gold-bright);">${esc(law.title)} ↗</a></li>`).join('')}
              </ul>
              <p class="lab-muted" style="margin:8px 0 0;font-size:.86rem;">${esc(DB.labs.crisis_legal_meta.contact_verification_policy)}</p>
            </div>
          ` : ''}
        </div>
        ${DB.labs.crisis_cases.map(cc => {
          const res = state.crisisResults[cc.id] || { stepAnswers: {}, correct: false, critical: false };
          const stepAnswers = res.stepAnswers || {};
          const totalSteps = cc.steps.length;
          const answeredCount = Object.keys(stepAnswers).length;
          const allDone = answeredCount >= totalSteps;
          return `
            <div class="lab-card">
              <div class="chip-row" style="margin-top:0;">
                <span class="badge badge-danger">${esc(cc.category)}</span>
                <span class="badge">${esc(cc.id)} · ${totalSteps} кроки</span>
                ${allDone ? `<span class="badge ${res.correct && !res.critical ? 'badge-ok' : 'badge-danger'}">${res.correct && !res.critical ? 'Пройдено безпечно' : 'Зафіксовано помилки'}</span>` : `<span class="badge badge-gold">Пройдено кроків: ${answeredCount}/${totalSteps}</span>`}
              </div>
              <p>${esc(cc.vignette)}</p>
              ${cc.legal_basis ? `<div class="lab-notice" style="margin:8px 0 12px;"><strong>Нормативно-правова та клінічна база:</strong> ${esc(cc.legal_basis)}</div>` : ''}
              ${(cc.legal_framework && cc.legal_framework.length) ? `
                <div style="margin:8px 0 12px;padding:12px;border:1px solid var(--lab-border);border-radius:10px;background:var(--lab-elevated);">
                  <strong>Розмежування правових правил, винятків і професійних дій:</strong>
                  <ul class="lab-list" style="margin:6px 0 0;">
                    ${cc.legal_framework.map(item => `<li><strong>${esc(item.label)}:</strong> ${esc(item.text)}</li>`).join('')}
                  </ul>
                </div>
              ` : ''}
              ${cc.steps.map((step, sIdx) => {
                const locked = sIdx > 0 && !stepAnswers[sIdx - 1];
                const ans = stepAnswers[sIdx];
                if (locked) {
                  return `<div class="lab-muted" style="margin-top:8px;padding:10px;border:1px dashed var(--lab-border);border-radius:10px;">Крок ${sIdx + 1} відкриється після рішення на Кроці ${sIdx}.</div>`;
                }
                return `
                  <div style="margin-top:10px;padding:12px;border:1px solid var(--lab-border);border-radius:12px;background:var(--lab-elevated);">
                    <p style="margin-top:0;"><strong>${esc(step.prompt)}</strong></p>
                    <div class="q-list">
                      ${step.options.map((o, oIdx) => `<button class="q-btn" data-cr-id="${esc(cc.id)}" data-cr-step="${sIdx}" data-cr-opt="${oIdx}">${esc(o.text)}</button>`).join('')}
                    </div>
                    ${ans ? `<div class="${ans.correct ? 'alert-ok' : 'alert-critical'}" style="margin-top:10px;">${esc(ans.feedback)}</div>` : ''}
                  </div>
                `;
              }).join('')}
            </div>
          `;
        }).join('')}
      </div>
    `;
    root.querySelectorAll('[data-cr-opt]').forEach(btn => btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-cr-id');
      const sIdx = Number(btn.getAttribute('data-cr-step'));
      const oIdx = Number(btn.getAttribute('data-cr-opt'));
      const cc = DB.labs.crisis_cases.find(x => x.id === id);
      const opt = cc.steps[sIdx].options[oIdx];
      const prev = state.crisisResults[id] || { stepAnswers: {} };
      prev.stepAnswers = prev.stepAnswers || {};
      prev.stepAnswers[sIdx] = { correct: opt.correct, critical: opt.critical, feedback: opt.feedback };
      const allAns = Object.values(prev.stepAnswers);
      prev.correct = allAns.length === cc.steps.length && allAns.every(a => a.correct);
      prev.critical = allAns.some(a => a.critical);
      prev.date = new Date().toISOString();
      state.crisisResults[id] = prev;
      if (opt.critical) Storage.recordCriticalSafety(state, 'Crisis Intervention Lab', `${id}-S${sIdx+1}`, `${cc.category}: ${opt.feedback}`);
      Storage.saveState(state);
      render();
    }));
  }

  // ==================== 9. PSYCHOTHERAPY PRACTICE LAB ====================
  function renderTherapy(root) {
    root.innerHTML = `
      <div class="section-stack">
        <div class="lab-card">
          <h2>Psychotherapy Practice Lab</h2>
          <p class="lab-muted">КПТ/ERP, REBT, DBT, EMDR, Транзакційний аналіз (у межах EBP), Мотиваційне інтерв’ювання — обґрунтування вибору, протипоказання та обмеження.</p>
        </div>
        ${DB.labs.therapy_cases.map(tc => {
          const res = state.therapyResults[tc.id];
          return `
            <div class="lab-card">
              <div class="chip-row" style="margin-top:0;"><span class="badge badge-gold">${esc(tc.modality)}</span>${res ? `<span class="badge ${res.correct ? 'badge-ok' : 'badge-danger'}">${res.correct ? 'Правильно' : 'Помилка'}</span>` : ''}</div>
              <p>${esc(tc.vignette)}</p>
              <p><strong>${esc(tc.question)}</strong></p>
              <div class="q-list">
                ${tc.options.map((opt, i) => `<button class="q-btn" data-th-id="${esc(tc.id)}" data-th-opt="${i}">${esc(opt)}</button>`).join('')}
              </div>
              ${res ? `
                <div class="${res.correct ? 'alert-ok' : 'alert-critical'}" style="margin-top:10px;">
                  <strong>Клінічне обґрунтування:</strong> ${esc(tc.rationale)}<br>
                  <strong>Протипоказання та обмеження:</strong> ${esc(tc.contraindications)}
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;
    root.querySelectorAll('[data-th-opt]').forEach(btn => btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-th-id');
      const idx = Number(btn.getAttribute('data-th-opt'));
      const tc = DB.labs.therapy_cases.find(x => x.id === id);
      state.therapyResults[id] = { correct: idx === tc.correct_index, date: new Date().toISOString() };
      Storage.saveState(state);
      render();
    }));
  }

  // ==================== 10. ASSESSMENT & PROGRESS + JSON BACKUP ====================
  function renderProgress(root) {
    const m = computeMetrics();
    const bars = [
      ['Клінічне інтерв’ювання', m.intPct],
      ['Оцінка психічного статусу (MSE)', m.msePct],
      ['Диференційна діагностика', m.ddxPct],
      ['Психодіагностика та психометрія', m.pdPct],
      ['Кризове втручання та оцінка ризиків', m.crPct],
      ['Вибір психотерапевтичного втручання', m.thPct],
      ['Теоретичне опрацювання (глави 5 томів)', Math.round((m.chDone / 64) * 100)]
    ];

    root.innerHTML = `
      <div class="section-stack">
        <div class="lab-card lab-card-accent">
          <h2>Assessment & Progress · Локальний навчальний профіль</h2>
          <p class="lab-muted">Усі результати зберігаються у вашому браузері (<code>localStorage</code>). Автоматичні бали відображають лише навчальний прогрес і не є сертифікатом клінічної кваліфікації.</p>
          <div class="chip-row" style="margin-top:12px;">
            <button class="lab-btn lab-btn-primary" id="exportJsonBtn">Експортувати резервну копію (JSON)</button>
            <label class="lab-btn lab-btn-sage" style="cursor:pointer;">
              Імпортувати резервну копію (JSON)
              <input id="importJsonInput" type="file" accept="application/json,.json" class="hidden">
            </label>
            <button class="lab-btn lab-btn-danger" id="resetProgressBtn">Скинути прогрес</button>
          </div>
          <div id="backupStatus" class="lab-muted" style="margin-top:8px;"></div>
        </div>

        <div class="lab-grid-2">
          <div class="lab-card">
            <h3>Профіль 7 навчальних компетентностей</h3>
            <div class="item-list">
              ${bars.map(([lbl, pct]) => `
                <div>
                  <div style="display:flex;justify-content:space-between;font-size:0.85rem;">
                    <span>${esc(lbl)}</span><strong>${pct}%</strong>
                  </div>
                  <div class="bar-wrap"><div class="bar-fill" style="width:${pct}%"></div></div>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="lab-card">
            <h3>Критичні помилки безпеки (відображаються окремо)</h3>
            ${state.criticalSafetyLog.length ? `
              <div class="alert-critical" style="margin-top:0;">Зафіксовано подій: <strong>${state.criticalSafetyLog.length}</strong>. Опрацюйте відповідні протоколи безпеки (Глави 15, 46, 47, 61, 62).</div>
              <ul style="padding-left:18px;font-size:0.84rem;">
                ${state.criticalSafetyLog.map(e => `<li style="margin-bottom:6px;"><strong>[${esc(e.module)} · ${esc(e.itemId)}]</strong> ${esc(e.message)}</li>`).join('')}
              </ul>
            ` : `<div class="alert-ok" style="margin-top:0;">Критичних помилок безпеки наразі не зафіксовано.</div>`}
          </div>
        </div>
      </div>
    `;

    document.getElementById('exportJsonBtn').addEventListener('click', () => {
      const json = Storage.exportBackupJSON(state);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `psydoc_lab_progress_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      document.getElementById('backupStatus').textContent = 'Резервну копію прогресу експортовано у JSON.';
    });

    document.getElementById('importJsonInput').addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          state = Storage.importBackupJSON(String(reader.result));
          render();
          const st = document.getElementById('backupStatus');
          if (st) st.textContent = 'Прогрес успішно відновлено з резервної копії JSON.';
        } catch (err) {
          const st = document.getElementById('backupStatus');
          if (st) { st.textContent = 'Помилка імпорту: ' + err.message; st.style.color = 'var(--lab-danger)'; }
        }
      };
      reader.readAsText(file, 'utf-8');
    });

    document.getElementById('resetProgressBtn').addEventListener('click', () => {
      if (window.confirm('Скинути весь локальний навчальний прогрес у браузері? Рекомендуємо спершу експортувати JSON-копію.')) {
        state = Storage.saveState(Storage.defaultState());
        initInterview('INT-01');
        render();
      }
    });
  }

  // ==================== BOOTSTRAP ====================
  async function boot() {
    applyTheme(Storage.getTheme());
    const themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const cur = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
        applyTheme(cur === 'light' ? 'dark' : 'light');
      });
    }
    document.querySelectorAll('.lab-tab').forEach(btn => {
      btn.addEventListener('click', () => setTab(btn.getAttribute('data-tab')));
    });

    try {
      const [lib, c100, labs] = await Promise.all([
        fetch('data/library.json').then(r => r.json()),
        fetch('data/cases100.json').then(r => r.json()),
        fetch('data/labs_data.json').then(r => r.json())
      ]);
      DB.library = lib;
      DB.cases100 = c100;
      DB.labs = labs;
      initInterview('INT-01');
      render();
    } catch (err) {
      const root = document.getElementById('labRoot');
      if (root) {
        root.textContent = 'Не вдалося завантажити JSON-дані платформи. Відкрийте сайт через GitHub Pages або локальний HTTP-сервер.';
      }
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', boot);
  }
  window.PsyDocLabApp = { esc, matchUkrainianClinicalIntent };
})();
