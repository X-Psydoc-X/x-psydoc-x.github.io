# Інструкція розгортання PsyDoc Clinical Practice Lab на GitHub Pages

1. **Збережіть резервну копію:** тримайте `BACKUP_Original_PsyDoc_Site_2026_12_23.zip` у надійному місці для миттєвого відкату.
2. **Оновлення репозиторію `x-psydoc-x/x-psydoc-x.github.io`:**
   - Скопіюйте папку `lab/` у корінь репозиторію.
   - Оновіть 8 HTML-файлів (доданий 1 пункт меню `Practice Lab`) та `sitemap.xml` (або влийте гілку `feat/clinical-practice-lab-mvp` у `main`).
3. **Публікація:** виконайте `git add . && git commit -m "Add PsyDoc Clinical Practice Lab MVP v1.0" && git push origin main`.
4. **Перевірка (через 1–3 хв):** відкрийте `https://x-psydoc-x.github.io/lab/`, перевірте перемикач тем, пошук по 64 главах, Blind/Guided режими 100 кейсів, симулятор інтерв’ю та експорт/імпорт JSON.
5. **Відкат (за потреби):** `git revert HEAD` або відновлення файлів із `BACKUP_Original_PsyDoc_Site_2026_12_23.zip`.
