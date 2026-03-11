/**
 * Integration tests for OrderRepository.
 *
 * Requires a real PostgreSQL instance.
 * Set DATABASE_URL env variable before running:
 *   DATABASE_URL=postgres://user:pass@localhost:5432/testdb npm run test:integration
 *
 * In CI (GitHub Actions), Postgres is provided via `services:` block in ci.yml.
 */

import { OrderRepository } from "../src/orderRepository";
import { Order } from "../src/orderService";

const DB_URL = process.env.DATABASE_URL;

// Skip all integration tests if DATABASE_URL is not set (local dev without Docker)
const describeIfDb = DB_URL ? describe : describe.skip;

describeIfDb("OrderRepository (integration)", () => {
    let repo: OrderRepository;

    beforeAll(async () => {
        repo = new OrderRepository(DB_URL!);
        await repo.init();
    });

    afterAll(async () => {
        await repo.close();
    });

    afterEach(async () => {
        await repo.deleteAll(); // clean between tests
    });

    test("save and findById returns the saved order", async () => {
        // Given
        const order: Order = {
            id: "ord_test001",
            userEmail: "integration@example.com",
            items: [{ sku: "SKU-A", qty: 2, price: 10.0 }],
            couponCode: null,
            createdAtIso: new Date().toISOString(),
        };

        // When
        await repo.save(order, 2165); // some totalCents

        // Then
        const found = await repo.findById("ord_test001");
        expect(found).not.toBeNull();
        expect(found!.id).toBe("ord_test001");
        expect(found!.userEmail).toBe("integration@example.com");
        expect(found!.totalCents).toBe(2165);
    });

    test("findById returns null for non-existent id", async () => {
        const found = await repo.findById("ord_does_not_exist");
        expect(found).toBeNull();
    });

    test("save multiple orders and retrieve each independently", async () => {
        const makeOrder = (id: string, email: string): Order => ({
            id,
            userEmail: email,
            items: [{ sku: "X", qty: 1, price: 5 }],
            couponCode: "SAVE10",
            createdAtIso: new Date().toISOString(),
        });

        await repo.save(makeOrder("ord_A", "a@example.com"), 1000);
        await repo.save(makeOrder("ord_B", "b@example.com"), 2000);

        const a = await repo.findById("ord_A");
        const b = await repo.findById("ord_B");

        expect(a!.totalCents).toBe(1000);
        expect(b!.totalCents).toBe(2000);
    });

    test("deleteAll removes all records", async () => {
        const order: Order = {
            id: "ord_cleanup",
            userEmail: "clean@example.com",
            items: [],
            couponCode: null,
            createdAtIso: new Date().toISOString(),
        };
        await repo.save(order, 500);
        await repo.deleteAll();

        const found = await repo.findById("ord_cleanup");
        expect(found).toBeNull();
    });
});
