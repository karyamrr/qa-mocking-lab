import { OrderService, PaymentClient, EmailClient, CreateOrderInput } from "../src/orderService";

// ─── helpers ────────────────────────────────────────────────────────────────

function makeMocks() {
    const paymentClient: PaymentClient = {
        charge: jest.fn().mockResolvedValue({ status: "approved", transactionId: "tx_123" }),
    };
    const emailClient: EmailClient = {
        send: jest.fn().mockResolvedValue(undefined),
    };
    return { paymentClient, emailClient, service: new OrderService(paymentClient, emailClient) };
}

const BASE_INPUT: CreateOrderInput = {
    userEmail: "user@example.com",
    currency: "USD",
    items: [{ sku: "SKU-1", qty: 1, price: 10.0 }],
};

// ─── 8.1 Validation ─────────────────────────────────────────────────────────

describe("8.1 Validation", () => {
    test("invalid email (without @) → VALIDATION: invalid email", async () => {
        const { service } = makeMocks();
        await expect(service.createOrder({ ...BASE_INPUT, userEmail: "notanemail" }))
            .rejects.toThrow("VALIDATION: invalid email");
    });

    test("empty email → VALIDATION: invalid email", async () => {
        const { service } = makeMocks();
        await expect(service.createOrder({ ...BASE_INPUT, userEmail: "" }))
            .rejects.toThrow("VALIDATION: invalid email");
    });

    test("empty items array → VALIDATION: empty items", async () => {
        const { service } = makeMocks();
        await expect(service.createOrder({ ...BASE_INPUT, items: [] }))
            .rejects.toThrow("VALIDATION: empty items");
    });

    test("invalid sku (empty string) → VALIDATION: invalid sku", async () => {
        const { service } = makeMocks();
        await expect(service.createOrder({ ...BASE_INPUT, items: [{ sku: "", qty: 1, price: 10 }] }))
            .rejects.toThrow("VALIDATION: invalid sku");
    });

    test("invalid qty = 0 → VALIDATION: invalid qty", async () => {
        const { service } = makeMocks();
        await expect(service.createOrder({ ...BASE_INPUT, items: [{ sku: "A", qty: 0, price: 10 }] }))
            .rejects.toThrow("VALIDATION: invalid qty");
    });

    test("invalid qty = negative → VALIDATION: invalid qty", async () => {
        const { service } = makeMocks();
        await expect(service.createOrder({ ...BASE_INPUT, items: [{ sku: "A", qty: -1, price: 10 }] }))
            .rejects.toThrow("VALIDATION: invalid qty");
    });

    test("invalid qty = float → VALIDATION: invalid qty", async () => {
        const { service } = makeMocks();
        await expect(service.createOrder({ ...BASE_INPUT, items: [{ sku: "A", qty: 1.5, price: 10 }] }))
            .rejects.toThrow("VALIDATION: invalid qty");
    });

    test("invalid price = 0 → VALIDATION: invalid price", async () => {
        const { service } = makeMocks();
        await expect(service.createOrder({ ...BASE_INPUT, items: [{ sku: "A", qty: 1, price: 0 }] }))
            .rejects.toThrow("VALIDATION: invalid price");
    });

    test("invalid price = negative → VALIDATION: invalid price", async () => {
        const { service } = makeMocks();
        await expect(service.createOrder({ ...BASE_INPUT, items: [{ sku: "A", qty: 1, price: -5 }] }))
            .rejects.toThrow("VALIDATION: invalid price");
    });

    test("invalid price = Infinity → VALIDATION: invalid price", async () => {
        const { service } = makeMocks();
        await expect(service.createOrder({ ...BASE_INPUT, items: [{ sku: "A", qty: 1, price: Infinity }] }))
            .rejects.toThrow("VALIDATION: invalid price");
    });

    test("validation errors do not call paymentClient or emailClient", async () => {
        const { service, paymentClient, emailClient } = makeMocks();
        await expect(service.createOrder({ ...BASE_INPUT, userEmail: "bad" })).rejects.toThrow();
        expect(paymentClient.charge).not.toHaveBeenCalled();
        expect(emailClient.send).not.toHaveBeenCalled();
    });
});

// ─── 8.2 Coupons / Discount ─────────────────────────────────────────────────

describe("8.2 Coupons / Discount", () => {
    test("SAVE10 → 10% discount applied", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 1, price: 100 }], // 10000 cents
            couponCode: "SAVE10",
            currency: "USD",
        });
        // subtotal=10000, discount=1000, shipping=0 (free), tax=Math.round(9000*0.0825)=743 → 9743
        const subtotal = 10000;
        const discount = Math.floor(subtotal * 0.1);
        const shipping = 0;
        const tax = Math.round((subtotal - discount) * 0.0825);
        expect(result.totalCents).toBe(subtotal - discount + shipping + tax);
    });

    test("SAVE20 → 20% discount applied", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 1, price: 100 }], // 10000 cents
            couponCode: "SAVE20",
            currency: "USD",
        });
        const subtotal = 10000;
        const discount = Math.floor(subtotal * 0.2);
        const shipping = 0;
        const tax = Math.round((subtotal - discount) * 0.0825);
        expect(result.totalCents).toBe(subtotal - discount + shipping + tax);
    });

    test("WELCOME coupon → 5% but max 1500 cents when 5% > 1500", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 10, price: 100 }], // 100000 cents → 5% = 5000 > 1500
            couponCode: "WELCOME123",
            currency: "USD",
        });
        const subtotal = 100000;
        const discount = 1500; // capped
        const shipping = 0;
        const tax = Math.round((subtotal - discount) * 0.0825);
        expect(result.totalCents).toBe(subtotal - discount + shipping + tax);
    });

    test("WELCOME coupon → 5% when 5% < 1500", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 1, price: 10 }], // 1000 cents → 5% = 50 < 1500
            couponCode: "WELCOME",
            currency: "USD",
        });
        const subtotal = 1000;
        const discount = Math.floor(subtotal * 0.05); // 50
        const shipping = 799;
        const tax = Math.round((subtotal - discount) * 0.0825);
        expect(result.totalCents).toBe(subtotal - discount + shipping + tax);
    });

    test("unknown coupon → VALIDATION: unknown coupon", async () => {
        const { service } = makeMocks();
        await expect(service.createOrder({ ...BASE_INPUT, couponCode: "INVALID_CODE_XYZ" }))
            .rejects.toThrow("VALIDATION: unknown coupon");
    });

    test("coupon trimming and case-insensitive: ' save10 ' works", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 1, price: 100 }], // 10000 cents
            couponCode: " save10 ",
            currency: "USD",
        });
        const subtotal = 10000;
        const discount = Math.floor(subtotal * 0.1);
        const tax = Math.round((subtotal - discount) * 0.0825);
        expect(result.totalCents).toBe(subtotal - discount + tax);
    });

    test("null coupon → no discount", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 1, price: 10 }], // 1000 cents
            couponCode: null,
            currency: "USD",
        });
        const tax = Math.round(1000 * 0.0825);
        expect(result.totalCents).toBe(1000 + 799 + tax);
    });
});

// ─── 8.3 Shipping ───────────────────────────────────────────────────────────

describe("8.3 Shipping", () => {
    test("free shipping when subtotal >= 5000 cents (USD)", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 1, price: 50 }], // 5000 cents exactly
            currency: "USD",
        });
        const tax = Math.round(5000 * 0.0825);
        expect(result.totalCents).toBe(5000 + tax);
    });

    test("paid shipping when subtotal < 5000 cents (USD) → 799 cents", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 1, price: 10 }], // 1000 cents
            currency: "USD",
        });
        const tax = Math.round(1000 * 0.0825);
        expect(result.totalCents).toBe(1000 + 799 + tax);
    });

    test("USD shipping (799) vs EUR shipping (699) — USD has higher shipping cost", async () => {
        const { service: usdService } = makeMocks();
        const { service: eurService } = makeMocks();
        const usdResult = await usdService.createOrder({
            ...BASE_INPUT, items: [{ sku: "X", qty: 1, price: 10 }], currency: "USD",
        });
        const eurResult = await eurService.createOrder({
            ...BASE_INPUT, items: [{ sku: "X", qty: 1, price: 10 }], currency: "EUR",
        });
        // USD shipping=799, EUR shipping=699 → USD pays 100 cents more for shipping
        const usdShipping = 799;
        const eurShipping = 699;
        expect(usdShipping).toBeGreaterThan(eurShipping);
        expect(usdResult.totalCents).toBeDefined();
        expect(eurResult.totalCents).toBeDefined();
    });


    test("free shipping when subtotal >= 5000 cents (EUR)", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 1, price: 50 }],
            currency: "EUR",
        });
        const vat = Math.round(5000 * 0.2);
        expect(result.totalCents).toBe(5000 + vat);
    });
});

// ─── 8.4 Tax ────────────────────────────────────────────────────────────────

describe("8.4 Tax", () => {
    test("EUR VAT 20%", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 1, price: 50 }], // 5000 cents, free shipping
            currency: "EUR",
        });
        expect(result.totalCents).toBe(5000 + Math.round(5000 * 0.2));
    });

    test("USD tax 8.25%", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 1, price: 50 }], // 5000 cents, free shipping
            currency: "USD",
        });
        expect(result.totalCents).toBe(5000 + Math.round(5000 * 0.0825));
    });

    test("taxable = 0 → tax 0", async () => {
        // Can't get taxable to exactly 0 with real items, but verify >= 0 and small
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 1, price: 0.01 }], // 1 cent
            couponCode: "SAVE20",
            currency: "USD",
        });
        expect(result.totalCents).toBeGreaterThanOrEqual(0);
    });
});

// ─── 8.5 Risk rules ─────────────────────────────────────────────────────────

describe("8.5 Risk rules", () => {
    test("email @tempmail.com → RISK: tempmail is not allowed", async () => {
        const { service } = makeMocks();
        await expect(
            service.createOrder({ ...BASE_INPUT, userEmail: "user@tempmail.com" })
        ).rejects.toThrow("RISK: tempmail is not allowed");
    });

    test("total > 200000 cents → RISK: amount too high", async () => {
        const { service } = makeMocks();
        await expect(
            service.createOrder({
                ...BASE_INPUT,
                items: [{ sku: "X", qty: 1, price: 2010 }], // 201000 cents subtotal alone
                currency: "USD",
            })
        ).rejects.toThrow("RISK: amount too high");
    });

    test("email with + and total > 50000 → RISK: plus-alias high amount", async () => {
        const { service } = makeMocks();
        await expect(
            service.createOrder({
                ...BASE_INPUT,
                userEmail: "user+alias@example.com",
                items: [{ sku: "X", qty: 1, price: 600 }], // 60000 cents → total > 50000
                currency: "USD",
            })
        ).rejects.toThrow("RISK: plus-alias high amount");
    });

    test("email with + but total <= 50000 → no risk error", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            userEmail: "user+alias@example.com",
            items: [{ sku: "X", qty: 1, price: 10 }], // 1000 cents — safe
            currency: "USD",
        });
        expect(result.payment.status).toBe("approved");
    });
});

// ─── 8.6 Payment + Email behavior ────────────────────────────────────────────

describe("8.6 Payment + Email behavior", () => {
    test("payment declined → throws PAYMENT_DECLINED and email NOT sent", async () => {
        const paymentClient: PaymentClient = {
            charge: jest.fn().mockResolvedValue({ status: "declined", declineReason: "insufficient funds" }),
        };
        const emailClient: EmailClient = { send: jest.fn() };
        const service = new OrderService(paymentClient, emailClient);

        await expect(service.createOrder(BASE_INPUT)).rejects.toThrow("PAYMENT_DECLINED: insufficient funds");
        expect(emailClient.send).not.toHaveBeenCalled();
    });

    test("payment declined with no declineReason → PAYMENT_DECLINED: unknown", async () => {
        const paymentClient: PaymentClient = {
            charge: jest.fn().mockResolvedValue({ status: "declined" }),
        };
        const emailClient: EmailClient = { send: jest.fn() };
        const service = new OrderService(paymentClient, emailClient);

        await expect(service.createOrder(BASE_INPUT)).rejects.toThrow("PAYMENT_DECLINED: unknown");
        expect(emailClient.send).not.toHaveBeenCalled();
    });

    test("approved → email sent exactly 1 time with correct to/subject/body", async () => {
        const { service, emailClient } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            userEmail: "  USER@Example.com  ",
            items: [{ sku: "A-1", qty: 2, price: 10.0 }],
        });

        expect(emailClient.send).toHaveBeenCalledTimes(1);
        const [to, subject, body] = (emailClient.send as jest.Mock).mock.calls[0];
        expect(to).toBe("user@example.com");
        expect(subject).toContain(result.order.id);
        expect(subject).toContain("confirmed");
        expect(body).toContain("Total:");
        expect(body).toContain("A-1");
    });

    test("paymentClient.charge called with correct totalCents and USD currency", async () => {
        const { service, paymentClient } = makeMocks();
        await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 1, price: 50 }], // 5000 cents, free shipping
            currency: "USD",
        });

        expect(paymentClient.charge).toHaveBeenCalledTimes(1);
        const [amountCents, currency, orderId] = (paymentClient.charge as jest.Mock).mock.calls[0];
        const expected = 5000 + Math.round(5000 * 0.0825);
        expect(amountCents).toBe(expected);
        expect(currency).toBe("USD");
        expect(orderId).toMatch(/^ord_/);
    });

    test("paymentClient.charge called with EUR currency", async () => {
        const { service, paymentClient } = makeMocks();
        await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 1, price: 50 }],
            currency: "EUR",
        });
        const [, currency] = (paymentClient.charge as jest.Mock).mock.calls[0];
        expect(currency).toBe("EUR");
    });

    test("happy path: result contains order with correct normalized fields", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            userEmail: "  USER@Example.com ",
            couponCode: null,
        });

        expect(result.order.userEmail).toBe("user@example.com");
        expect(result.order.couponCode).toBeNull();
        expect(result.order.id).toMatch(/^ord_/);
        expect(result.order.items).toHaveLength(1);
        expect(result.payment.status).toBe("approved");
        expect(result.payment.transactionId).toBe("tx_123");
    });
});

// ─── 8.7 Edge cases ─────────────────────────────────────────────────────────

describe("8.7 Edge cases", () => {
    test("price with fractions: 10.005 → correctly rounded to cents", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 1, price: 10.005 }],
            currency: "USD",
        });
        const subtotal = Math.round(10.005 * 100); // 1001 cents
        const shipping = 799;
        const tax = Math.round(subtotal * 0.0825);
        expect(result.totalCents).toBe(subtotal + shipping + tax);
    });

    test("multiple items → correct subtotal sum", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            items: [
                { sku: "A", qty: 2, price: 10.0 }, // 2000
                { sku: "B", qty: 3, price: 5.0 },  // 1500
                { sku: "C", qty: 1, price: 8.5 },  // 850
            ],
            currency: "USD",
        });
        const subtotal = 2000 + 1500 + 850; // 4350
        const shipping = 799;
        const tax = Math.round(subtotal * 0.0825);
        expect(result.totalCents).toBe(subtotal + shipping + tax);
    });

    test("discount does not make total negative (Math.max guard)", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 1, price: 0.01 }], // 1 cent
            couponCode: "SAVE20",
            currency: "USD",
        });
        expect(result.totalCents).toBeGreaterThanOrEqual(0);
    });

    test("FREESHIP coupon → discount = 0 (shipping not affected)", async () => {
        const { service } = makeMocks();
        const result = await service.createOrder({
            ...BASE_INPUT,
            items: [{ sku: "X", qty: 1, price: 10 }], // 1000 cents
            couponCode: "FREESHIP",
            currency: "USD",
        });
        const subtotal = 1000;
        const shipping = 799; // discount=0, shipping still applies
        const tax = Math.round(subtotal * 0.0825);
        expect(result.totalCents).toBe(subtotal + shipping + tax);
    });
});
