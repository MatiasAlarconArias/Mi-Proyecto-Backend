-- Estos datos quedan fuera del alcance actual del producto.
-- La migracion tambien elimina cualquier columna creada previamente en ambientes existentes.
ALTER TABLE employees
    DROP COLUMN IF EXISTS pending_changes,
    DROP COLUMN IF EXISTS banco,
    DROP COLUMN IF EXISTS tipo_cuenta,
    DROP COLUMN IF EXISTS numero_cuenta,
    DROP COLUMN IF EXISTS afp,
    DROP COLUMN IF EXISTS isapre;
