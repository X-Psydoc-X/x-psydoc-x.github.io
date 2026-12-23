# Технічний план Етапу 5: Backend, Особисті кабінети, 5 Ролей та AI Virtual Patient

> Статус: **Проєкт на майбутнє погодження власника.** Жодних платних або зовнішніх серверних підключень на етапі MVP не виконано.

## 1. Архітектура Шара 2
- **Frontend:** залишається на GitHub Pages (`https://x-psydoc-x.github.io/lab/`).
- **Auth + PostgreSQL БД + Синхронізація:** **Supabase** (Free Tier: 0 $/міс до 50 000 MAU / 500 МБ; Pro від $25/міс; обмеження Free Tier — пауза після 7 днів неактивності).
- **Serverless AI Proxy:** **Cloudflare Workers** або **Vercel Functions** (Free Tier: 0 $/міс до 100 000 запитів/добу). Усі API-ключі AI зберігаються виключно у серверних Secrets.
- **LLM для живого AI Virtual Patient:** **Gemini API** із жорстким системним JSON-паспортом пацієнта (стала біографія, симптоми, приховані факти, заборона вигадувати нові факти).

## 2. Модель даних (PostgreSQL + Row-Level Security)
- `profiles (id, email, full_name, role, created_at)` — ролі: `student`, `practicing_psychologist`, `clinical_psychologist`, `supervisor`, `admin`.
- `user_progress (user_id, schema_version, payload_json, updated_at)` — синхронізація прогресу між пристроями (сумісна з форматом `exportBackupJSON` із MVP!).
- `simulation_sessions (id, user_id, scenario_id, transcript_json, rubric_scores, critical_safety_errors, created_at)`.
- `supervisor_reviews (id, session_id, supervisor_id, feedback_text, status)` — доступно ролям `supervisor` і `admin`.

## 3. Безпека
- Нуль API-ключів у GitHub-репозиторії та frontend-коді.
- Rate limiting на AI Proxy (напр., 30 запитів/год на користувача).
- Журналювання критичних помилок безпеки та заборона введення реальних персональних даних пацієнтів.
