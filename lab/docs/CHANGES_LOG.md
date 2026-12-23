# Журнал змін — PsyDoc Clinical Practice Lab (MVP v1.0, Layer 1)

**Дата:** 23 грудня 2026  
**Гілка Git:** `feat/clinical-practice-lab-mvp`  
**Резервна копія оригіналу:** `BACKUP_Original_PsyDoc_Site_2026_12_23.zip` (створена до внесення змін)

## 1. Мінімальні хірургічні правки в чинних файлах (0 видалень)
- `index.html`, `resume.html`, `practice.html`, `ai-help.html`, `tests.html`, `courses.html`, `shop.html`, `contacts.html`: додано рівно 1 рядок `<a href="lab/index.html">Practice Lab</a>` у блок `.top-nav` одразу після посилання `tests.html`. Жоден інший рядок контенту, стилів або скриптів не змінювався.
- `sitemap.xml`: додано запис `https://x-psydoc-x.github.io/lab/`.

## 2. Нові файли платформи у `/lab/`
- `lab/index.html` — головна сторінка та 10-модульна оболонка платформи.
- `lab/css/lab.css` — стилі клінічної лабораторії (успадковує `../theme.css` + світла академічна тема `[data-theme="light"]`).
- `lab/js/storage.js` — безпечне локальне збереження (`localStorage`), журнал критичних помилок безпеки, валідація експорту/імпорту JSON.
- `lab/js/app.js` — інтерактивна логіка всіх 10 модулів з обов’язковим HTML-екрануванням (`esc()`) для захисту від XSS.
- `lab/data/library.json` — фактичний каталог 5 томів, 15 блоків, 64 глав (витягнуто з фінальних аудованих DOCX без змін оригіналів).
- `lab/data/cases100.json` — усі 100 аудованих клінічних випадків PsyDoc (10 модулів, рівні 1–4, режими Blind та Guided).
- `lab/data/labs_data.json` — 8 детермінованих віртуальних пацієнтів, 3 кейси MSE, 8 кейсів DDx, 4 кейси психодіагностики, 4 кризові симуляції, 6 кейсів психотерапії.
