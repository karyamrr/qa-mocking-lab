import { Pool, PoolClient } from "pg";
import { Order } from "./orderService";

/**
 * Simple OrderRepository using raw pg.
 * Used in integration tests (real Postgres).
 */
export class OrderRepository {
    private pool: Pool;

    constructor(connectionString: string) {
        this.pool = new Pool({ connectionString });
    }

    async init(): Promise<void> {
        await this.pool.query(`
            CREATE TABLE IF NOT EXISTS orders (
                id          TEXT PRIMARY KEY,
                user_email  TEXT NOT NULL,
                coupon_code TEXT,
                total_cents INTEGER NOT NULL,
                created_at  TEXT NOT NULL
            )
        `);
    }

    async save(order: Order, totalCents: number): Promise<void> {
        await this.pool.query(
            `INSERT INTO orders (id, user_email, coupon_code, total_cents, created_at)
             VALUES ($1, $2, $3, $4, $5)`,
            [order.id, order.userEmail, order.couponCode ?? null, totalCents, order.createdAtIso]
        );
    }

    async findById(id: string): Promise<{ id: string; userEmail: string; totalCents: number } | null> {
        const res = await this.pool.query(
            `SELECT id, user_email AS "userEmail", total_cents AS "totalCents" FROM orders WHERE id = $1`,
            [id]
        );
        return res.rows[0] ?? null;
    }

    async deleteAll(): Promise<void> {
        await this.pool.query("DELETE FROM orders");
    }

    async close(): Promise<void> {
        await this.pool.end();
    }
}
