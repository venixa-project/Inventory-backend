import { testPostgresConnection } from './postgres.js';
import { ENV } from '../config/env.js';
import { MigrationEngine } from './migrationEngine.js';
import { db } from './db.js';
export const runMigrations = async () => {
    try {
        const result = await MigrationEngine.autoMigrate();
        if (result.appliedMigrations.length > 0) {
            console.log(`[MigrationEngine] 🚀 Successfully applied ${result.appliedMigrations.length} incremental migration(s):`, result.appliedMigrations);
        }
        else {
            console.log('[MigrationEngine] ℹ️ All migrations are up to date. No pending migrations.');
        }
        return result.success;
    }
    catch (err) {
        console.error('❌ Migration failed:', err.message);
        throw err;
    }
};
export const seedDatabaseIfEmpty = async () => {
    // Auto-seeding of fake/demo records is permanently disabled.
    // All tenants, users, and inventory records come directly from live PostgreSQL data.
    return true;
};
/**
 * Automatically initializes database connections, applies migrations, and hydrates live PostgreSQL state.
 */
export const autoInitializeDatabase = async () => {
    if (!ENV.ENABLE_POSTGRES) {
        console.log('💾 Storage Engine: Resilient Multi-Tenant Store (PostgreSQL disabled in .env)');
        return false;
    }
    console.log('🐘 Testing PostgreSQL connection...');
    const isConnected = await testPostgresConnection();
    if (!isConnected) {
        console.log('ℹ️ PostgreSQL not reachable or credentials pending.');
        return false;
    }
    try {
        console.log('🚀 [AutoMigration] Synchronizing schemas, new tables & versioned migrations...');
        await runMigrations();
        await db.loadFromPostgres();
        console.log('✨ [AutoMigration] PostgreSQL database synchronized and hydrated cleanly!');
        return true;
    }
    catch (err) {
        console.warn('⚠️ Auto-initialization encountered an issue:', err.message);
        return false;
    }
};
// If run directly via CLI (tsx src/models/migrate.ts)
if (process.argv[1] && process.argv[1].endsWith('migrate.ts')) {
    if (process.argv.includes('--status')) {
        MigrationEngine.getStatus()
            .then((status) => {
            console.log('\n📊 === Database Migration Status ===');
            console.log(`Applied Migrations (${status.applied.length}):`);
            status.applied.forEach((m) => {
                console.log(`  ✓ ${m.name} (Applied: ${m.applied_at}, Time: ${m.execution_time_ms}ms)`);
            });
            console.log(`\nPending Migrations (${status.pending.length}):`);
            if (status.pending.length === 0) {
                console.log('  None. All migrations up-to-date!');
            }
            else {
                status.pending.forEach((m) => {
                    console.log(`  ⏳ ${m}`);
                });
            }
            console.log('====================================\n');
            process.exit(0);
        })
            .catch((err) => {
            console.error(err);
            process.exit(1);
        });
    }
    else {
        autoInitializeDatabase()
            .then(() => process.exit(0))
            .catch(() => process.exit(1));
    }
}
