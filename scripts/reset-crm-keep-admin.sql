-- DESTRUCTIVE, MANUAL OPERATION. Back up the CRM database first.
-- Run only in the CRM Supabase project, never the Vell Infotech website project.
-- Clears all listed CRM business tables, files stored in those tables, sessions,
-- audit history and other users. Retains the existing admin row and password.
-- No database connection is made merely by saving this file.
BEGIN;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '120s';

DO $reset$
DECLARE
    admin_id constant integer := 1;
    admin_email constant text := 'admin@gmail.com';
    tables_to_clear constant text[] := ARRAY[
        'sessions', 'user_profiles', 'courses', 'leads',
        'recorded_demo_shares', 'notes', 'enrolments', 'batches',
        'class_sessions', 'batch_attendance', 'course_transfers', 'placement_profiles',
        'placement_notifications', 'recorded_demo_deliveries', 'payments', 'audit',
        'crm_accounts', 'crm_contacts', 'crm_deals', 'crm_conversions',
        'crm_activities', 'crm_notes', 'crm_deal_enrolments',
        'website_submissions', 'website_assignment', 'learning_tasks',
        'learning_task_files', 'learning_submissions', 'learning_files',
        'learning_events', 'learning_messages', 'learning_message_files',
        'learning_message_replies', 'placement_mock_interviews',
        'placement_jobs', 'placement_applications', 'placement_application_events',
        'delivery_plans', 'delivery_topics', 'delivery_reports', 'delivery_report_topics'
    ];
    qualified_tables text;
    table_name text;
    remaining_rows bigint;
    unlisted_dependencies text;
BEGIN
    -- Freeze user changes while checking the one account that must survive.
    LOCK TABLE public.users IN ACCESS EXCLUSIVE MODE;
    IF NOT EXISTS (
        SELECT 1 FROM public.users
        WHERE id = admin_id AND lower(email) = admin_email
          AND role = 'admin' AND active = 1
          AND access_profile IN ('', 'administrator')
    ) THEN
        RAISE EXCEPTION 'Reset cancelled: active administrator ID 1 with email admin@gmail.com was not found.';
    END IF;

    -- The live database may have newer modules than this checkout. List ALL
    -- immediate unlisted dependencies before changing anything, including user
    -- references, rather than discovering them one TRUNCATE failure at a time.
    SELECT string_agg(DISTINCT format('%I.%I', child_ns.nspname, child.relname), ', ')
    INTO unlisted_dependencies
    FROM pg_constraint AS fk
    JOIN pg_class AS child ON child.oid = fk.conrelid
    JOIN pg_namespace AS child_ns ON child_ns.oid = child.relnamespace
    WHERE fk.contype = 'f'
      AND fk.confrelid IN (
          SELECT to_regclass(format('%I.%I', 'public', candidate))
          FROM unnest(array_append(tables_to_clear, 'users')) AS target(candidate)
      )
      AND NOT (
          child_ns.nspname = 'public'
          AND child.relname = ANY(array_append(tables_to_clear, 'users'))
      );

    IF unlisted_dependencies IS NOT NULL THEN
        RAISE EXCEPTION 'Reset cancelled before deletion. Review these additional linked tables first: %', unlisted_dependencies;
    END IF;

    SELECT string_agg(format('%I.%I', 'public', candidate), ', ' ORDER BY candidate)
    INTO qualified_tables
    FROM unnest(tables_to_clear) AS target(candidate)
    WHERE to_regclass(format('%I.%I', 'public', candidate)) IS NOT NULL;

    IF qualified_tables IS NOT NULL THEN
        -- All known referencing CRM tables are named together. Deliberately no
        -- CASCADE: an unexpected external dependency aborts instead of deleting it.
        EXECUTE 'TRUNCATE TABLE ' || qualified_tables || ' RESTART IDENTITY';
    END IF;

    DELETE FROM public.users WHERE id <> admin_id;

    FOREACH table_name IN ARRAY tables_to_clear LOOP
        IF to_regclass(format('%I.%I', 'public', table_name)) IS NOT NULL THEN
            EXECUTE format('SELECT count(*) FROM %I.%I', 'public', table_name) INTO remaining_rows;
            IF remaining_rows <> 0 THEN
                RAISE EXCEPTION 'Reset cancelled: table % is not empty.', table_name;
            END IF;
        END IF;
    END LOOP;
    IF (SELECT count(*) FROM public.users) <> 1 THEN
        RAISE EXCEPTION 'Reset cancelled: expected exactly one administrator.';
    END IF;
END
$reset$;

COMMIT;

-- Final confirmation excludes the retained password and other credentials.
SELECT id, name, email, role, active FROM public.users ORDER BY id;

-- Prisma migration records, table definitions and RLS settings are preserved.
-- External website, Supabase Auth and Storage data are outside this operation.
