CREATE UNIQUE INDEX uq_users_email_lower ON public.users (LOWER(email));

DROP INDEX public.uq_users_company_email;
DROP INDEX public.uq_users_superadmin_email;
DROP INDEX public.idx_users_email;
