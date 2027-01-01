CREATE OR REPLACE FUNCTION "ensure_vehicle_positions_partition"(day DATE) RETURNS BOOLEAN
LANGUAGE plpgsql AS $$
DECLARE
    partition_name TEXT := 'vehicle_positions_' || to_char(day, 'YYYYMMDD');
BEGIN
    IF to_regclass(quote_ident(partition_name)) IS NOT NULL THEN
        RETURN FALSE;
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext('vehicle_positions_partitions'));
    LOCK TABLE "collection_jobs", "collection_attempts" IN SHARE ROW EXCLUSIVE MODE;
    IF to_regclass(quote_ident(partition_name)) IS NOT NULL THEN
        RETURN FALSE;
    END IF;
    EXECUTE format(
        'CREATE TABLE %I PARTITION OF "vehicle_positions" FOR VALUES FROM (%L) TO (%L)',
        partition_name,
        day::TIMESTAMP AT TIME ZONE 'America/Sao_Paulo',
        (day + 1)::TIMESTAMP AT TIME ZONE 'America/Sao_Paulo'
    );
    RETURN TRUE;
END;
$$;
