<?php
declare(strict_types=1);

/**
 * MeriMarzi – Shared PDO procedure executor module.
 *
 * All database access goes through CALL statements only.
 * This file exposes utility functions; it does NOT handle HTTP.
 */

/**
 * Create a PDO connection with the project's required settings
 * and run the per-connection init procedure.
 *
 * @param  array<string,mixed> $config  Config array (db_host, db_name, db_user, db_pass).
 * @return PDO
 */
function mm_connect(array $config): PDO
{
    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
        $config['db_host'],
        $config['db_port'] ?? 3306,
        $config['db_name']
    );

    $pdo = new PDO($dsn, $config['db_user'], $config['db_pass'], [
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_ERRMODE          => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);

    // Per-connection initialisation (timezone, sql_mode, etc.).
    $pdo->exec('CALL sp_mm_connection_init()');

    return $pdo;
}

/**
 * Execute a stored procedure by name and return the first meaningful result set.
 *
 * The procedure name is validated against a strict whitelist pattern so this
 * function can NEVER be used to run arbitrary SQL.
 *
 * @param  PDO               $pdo        Active connection.
 * @param  string            $procedure  Procedure name (must match ^sp_[a-z0-9_]+$).
 * @param  array<int,mixed>  $params     Positional parameter values.
 * @param  array<int,int>    $types      Map of param index => PDO::PARAM_* constant.
 *                                       Defaults to PDO::PARAM_STR for unset indices.
 * @return array<int,array<string,mixed>> Rows from the first result set (may be empty).
 *
 * @throws \InvalidArgumentException If the procedure name is invalid.
 * @throws \PDOException             On any database error.
 */
function mm_call(PDO $pdo, string $procedure, array $params = [], array $types = []): array
{
    // ── Validate procedure name ────────────────────────────────────────
    if (preg_match('/^sp_[a-z0-9_]+$/', $procedure) !== 1) {
        throw new \InvalidArgumentException(
            'Invalid procedure name: only sp_[a-z0-9_]+ is allowed.'
        );
    }

    // ── Build CALL statement ───────────────────────────────────────────
    $placeholders = count($params) > 0
        ? implode(',', array_fill(0, count($params), '?'))
        : '';

    $sql  = "CALL {$procedure}({$placeholders})";
    $stmt = $pdo->prepare($sql);

    // ── Bind parameters ────────────────────────────────────────────────
    foreach ($params as $index => $value) {
        $position = $index + 1; // PDO params are 1-based.

        if ($value === null) {
            $stmt->bindValue($position, null, PDO::PARAM_NULL);
        } else {
            $type = $types[$index] ?? PDO::PARAM_STR;
            $stmt->bindValue($position, $value, $type);
        }
    }

    // ── Execute & fetch ────────────────────────────────────────────────
    $stmt->execute();

    $originalException = null;

    try {
        // Fetch the first result set.
        $rows = $stmt->fetchAll();
        if ($rows === false) {
            $rows = [];
        }

        return $rows;
    } catch (\Throwable $e) {
        $originalException = $e;
        throw $e;
    } finally {
        // Drain ALL remaining result sets so the connection is left clean.
        try {
            while ($stmt->nextRowset()) {
                // discard
            }
        } catch (\Throwable $cleanupEx) {
            // If we already have an exception, keep the original.
            if ($originalException === null) {
                throw $cleanupEx;
            }
            // Otherwise swallow cleanup failure to preserve the original.
        }

        $stmt->closeCursor();
    }
}

/**
 * Execute a stored procedure and return only the first row, or null.
 *
 * Convenience wrapper around mm_call().
 *
 * @param  PDO               $pdo
 * @param  string            $procedure
 * @param  array<int,mixed>  $params
 * @param  array<int,int>    $types
 * @return array<string,mixed>|null
 */
function mm_call_one(PDO $pdo, string $procedure, array $params = [], array $types = []): ?array
{
    $rows = mm_call($pdo, $procedure, $params, $types);
    return $rows[0] ?? null;
}

/**
 * Hash a raw session token for storage.
 *
 * Returns raw binary SHA-256 (32 bytes), suitable for a BINARY(32) column.
 *
 * @param  string $rawToken  The raw random_bytes(32) token.
 * @return string            32-byte raw binary digest.
 */
function mm_session_hash(string $rawToken): string
{
    return hash('sha256', $rawToken, true);
}

/**
 * Helper to build a typed-parameter entry for binary/LOB values.
 *
 * Usage:
 *   $types = [];
 *   $types[2] = mm_param_binary($binaryValue)[1]; // PDO::PARAM_LOB
 *
 * Or use it to remind yourself of the constant:
 *   [$val, $type] = mm_param_binary($hash);
 *   $params[] = $val;
 *   $types[$i] = $type;
 *
 * @param  mixed $value  The binary value.
 * @return array{0: mixed, 1: int}  [$value, PDO::PARAM_LOB]
 */
function mm_param_binary(mixed $value): array
{
    return [$value, PDO::PARAM_LOB];
}
