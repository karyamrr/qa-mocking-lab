# QA Mocking Lab — Mocking, Integration Tests & CI/CD

## Швидкий старт

```bash
npm install
npm test              # unit-тести (без інтеграційних)
npm run test:coverage # unit-тести + coverage (мінімум 80%)
```

## Запуск інтеграційних тестів локально

Потрібен Docker:

```bash
# 1. Підняти Postgres
docker run -d \
  --name pg-test \
  -e POSTGRES_USER=testuser \
  -e POSTGRES_PASSWORD=testpass \
  -e POSTGRES_DB=testdb \
  -p 5432:5432 \
  postgres:16

# 2. Запустити integration-тести
DATABASE_URL=postgres://testuser:testpass@localhost:5432/testdb npm run test:integration

# 3. Зупинити контейнер
docker stop pg-test && docker rm pg-test
```

## Структура тестів

| Файл | Тип | Опис |
|------|-----|------|
| `tests/orderService.test.ts` | Unit (mock) | ~40 тестів, всі гілки OrderService |
| `tests/orderRepository.integration.test.ts` | Integration | CRUD через реальний Postgres |

## Що покрито

- **Validation** — email, items, sku, qty, price (всі граничні випадки)
- **Coupons** — SAVE10, SAVE20, WELCOME (cap), FREESHIP, unknown, case-insensitive, trim
- **Shipping** — безкоштовна >= 5000 cents, платна USD 799 / EUR 699
- **Tax** — USD 8.25%, EUR VAT 20%, taxable ≤ 0
- **Risk rules** — tempmail, amount too high, plus-alias
- **Payment** — approved (email sent 1×), declined (no email, throw), mock assertions
- **Edge cases** — дрібні ціни, кілька items, discount не < 0

## CI/CD (GitHub Actions)

Workflow запускається на `push` до `main` та `pull_request`.

Два jobs:
1. **test** — `npm ci` → `npm run test:coverage` (провалить PR якщо coverage < 80%)
2. **integration** — Postgres service → `npm run test:integration`

## Coverage-вимоги

Statements / Branches / Functions / Lines: **≥ 80%**

Налаштовано у `jest.config.ts` через `coverageThresholds`.
