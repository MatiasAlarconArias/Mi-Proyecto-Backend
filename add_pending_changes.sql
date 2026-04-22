-- Agrega columna para solicitudes de cambio de datos sensibles pendientes de aprobación RRHH
ALTER TABLE employees
  ADD COLUMN IF NOT EXISTS pending_changes JSONB;
