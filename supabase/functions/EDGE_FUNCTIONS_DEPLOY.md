# Deploying Supabase Edge Functions & Secrets

All Gemini API calls and privileged database actions run strictly inside Supabase Edge Functions — never in the React frontend.

## 1. Apply Database Migrations & Verify RLS First
> Back up the production database (Supabase Dashboard → Database → Backups) before applying new migrations.
> Deployed migrations (`0001`–`0003`) are immutable — always apply forward-only migrations in order:

Run migrations in order in **Supabase Dashboard → SQL Editor**:
1. `supabase/migrations/0001_auth_profiles_roles.sql`
2. `supabase/migrations/0002_core_schema_rls_storage.sql`
3. `supabase/migrations/0003_retrieval_and_admin_rpcs.sql`
4. `supabase/migrations/0004_fix_security_definer_role_check.sql` *(fixes `SECURITY DEFINER` role checks and explicitly revokes `EXECUTE` from `anon`)*
5. `supabase/migrations/0005_chat_images.sql` *(private `campus-images` bucket, `chat_images` owner-only RLS, `chat_messages.image_id`, `usage_logs` `'image'` type)*
6. `supabase/migrations/0006_smart_study_mode.sql` *(server-only `study_tests`, owner-only `study_attempts` & `study_attempt_answers` RLS, `usage_logs` `'study'` type)*
7. `supabase/migrations/0007_smart_pyq_analyzer.sql` *(owner-only `pyq_practice_attempts` RLS, `usage_logs` `'pyq'` type)*
8. `supabase/migrations/0008_migration_hardening_indexes.sql` *(forward-only safety hardening: `lock_timeout`/`statement_timeout`, `NOT VALID` + `VALIDATE CONSTRAINT`, FK & pending-review partial indexes, explicit table `REVOKE` from `public, anon`)*
9. `supabase/migrations/0009_admin_usage_analytics_rpc.sql` *(admin-only aggregate analytics RPC `get_admin_usage_analytics` reusing `usage_logs`, `user_roles`, and `documents` — zero private content)*
10. `supabase/migrations/0010_dual_mode_chat.sql` *(adds `chat_messages.mode` CHECK `('rag', 'closed-book')` and `'closed_book_chat'` usage tracking)*
11. `supabase/migrations/0011_image_generation_telemetry.sql` *(adds `'image_gen'` usage tracking for automatic AI image generation; reuses `chat_images` and `campus-images`)*
12. `supabase/migrations/0012_college_services.sql` *(deployed live — tables, RLS, triggers, atomic `register_for_event`, in-app `notifications`, and private buckets `service-public-assets` & `service-private-docs`)*
13. `supabase/migrations/0013_four_college_services.sql` *(forward-only, data-safe update aligning constraints for the 4 active College Services + `rejection_reason` + Library `availability_status`/`borrowing_guidelines`/`resources` + admin-only `get_college_services_overview_stats()` RPC)*
14. `supabase/migrations/0014_analytics_admin_student_only.sql` *(forward-only update to `get_admin_usage_analytics()` classifying strictly Admin vs Student and counting `closed_book_chat` queries)*

Then run `supabase/tests/rls_isolation_test.sql` (wrapped in `BEGIN ... ROLLBACK`) and confirm the `PASS` notice.

Paired rollback scripts live in `supabase/rollbacks/` (`0004_down.sql`–`0014_down.sql`), kept outside `supabase/migrations/` so the CLI never auto-runs them.

## 2. Verify Current Gemini Models
Before setting secrets, verify which model IDs are active on your Google AI Studio key:
```bash
curl "https://generativelanguage.googleapis.com/v1beta/models?key=YOUR_GEMINI_API_KEY"
```

## 3. Authenticate & Link Supabase CLI
```bash
npx supabase login
npx supabase link --project-ref sfhyddgjolqdtybsuuux
```

## 4. Configure Server-Side Secrets
For production, set `APP_ORIGIN` strictly to your deployed frontend URL (comma-separated if including localhost). Do **not** leave it unset (`*`).
```bash
npx supabase secrets set \
  GEMINI_API_KEY="YOUR_GEMINI_API_KEY" \
  GEMINI_GENERATION_MODEL="YOUR_VERIFIED_GEN_MODEL" \
  GEMINI_EMBEDDING_MODEL="YOUR_VERIFIED_EMBED_MODEL" \
  GEMINI_EMBEDDING_DIMENSIONS="768" \
  APP_ORIGIN="http://localhost:5173"
```
> Note: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by Supabase Edge Functions.
> Keep `GEMINI_EMBEDDING_DIMENSIONS` equal to the pgvector column dimension (`vector(768)` in migration `0002`).

## 5. Deploy All 15 Edge Functions
```bash
npx supabase functions deploy upload-document
npx supabase functions deploy process-document
npx supabase functions deploy delete-document
npx supabase functions deploy cleanup-temporary
npx supabase functions deploy chat
npx supabase functions deploy analyze-image
npx supabase functions deploy generate-image
npx supabase functions deploy request-document-sharing
npx supabase functions deploy review-document
npx supabase functions deploy admin-events
npx supabase functions deploy planner
npx supabase functions deploy translate-answer
npx supabase functions deploy feedback
npx supabase functions deploy smart-study
npx supabase functions deploy smart-pyq
```
