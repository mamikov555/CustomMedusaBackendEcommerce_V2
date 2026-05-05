# Best Practices for Third-Party Data Syncing in MedusaJS

> Reference document for implementing the MicroInvest ERP sync and any future third-party integrations.
> Source: [Medusa Docs - Third-Party Sync](https://docs.medusajs.com/learn/best-practices/third-party-sync)

---

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Step 1: Define Syncing Logic in a Workflow](#step-1-define-syncing-logic-in-a-workflow)
3. [Step 2: Execute from Scheduled Jobs or Subscribers](#step-2-execute-from-scheduled-jobs-or-subscribers)
4. [Best Practice: Stream Data from External APIs](#best-practice-stream-data-from-external-apis)
5. [Best Practice: Retrieve Only Necessary Fields](#best-practice-retrieve-only-necessary-fields)
6. [Best Practice: Use Async Generators](#best-practice-use-async-generators)
7. [Best Practice: Handle Backpressure](#best-practice-handle-backpressure)
8. [Best Practice: Retry with Exponential Backoff](#best-practice-retry-with-exponential-backoff)
9. [Best Practice: Set Request Timeouts](#best-practice-set-request-timeouts)
10. [Best Practice: Yield to the Event Loop](#best-practice-yield-to-the-event-loop)
11. [Scheduled Jobs: Interval vs Cron](#scheduled-jobs-interval-vs-cron)
12. [Full Reference Implementation](#full-reference-implementation)

---

## Architecture Overview

Third-party syncing in Medusa follows a two-layer pattern:

```
Scheduled Job / Subscriber (trigger)
  └── Workflow (syncing logic)
        └── Medusa built-in workflows (e.g. batchProductsWorkflow)
```

### Common Issues to Avoid

| Issue | Cause |
|-------|-------|
| Out-of-memory (OOM) errors | Loading entire API responses into memory |
| Slow syncs blocking event loop | Processing 50k+ items synchronously |
| Application crashes in production | No retry logic, no timeouts, no backpressure |

---

## Step 1: Define Syncing Logic in a Workflow

Workflows provide compensation, retries, and async execution. Use Medusa's built-in `batchProductsWorkflow` for product create/update operations:

```ts
import { MedusaContainer } from "@medusajs/framework/types"
import { batchProductsWorkflow } from "@medusajs/medusa/core-flows"

export default async function syncProductsJob(container: MedusaContainer) {
  // ... fetch and prepare data ...
  await batchProductsWorkflow(container).run({
    input: {
      create: productsToCreate,
      update: productsToUpdate,
    },
  })
}
```

---

## Step 2: Execute from Scheduled Jobs or Subscribers

| Trigger | Use When |
|---------|----------|
| **Scheduled Job** | Periodic syncs (e.g., hourly inventory sync from MicroInvest) |
| **Subscriber** | Event-driven syncs (e.g., sync on product update, order placed) |

> **Important:** If you've set up server and worker instances, the worker handles execution so syncing won't block the main server process.

```ts
// Scheduled job example
export default async function syncProductsJob(container: MedusaContainer) {
  const productStream = streamProductsFromApi()
  const batchedProducts = batchProducts(productStream, 50)

  for await (const batch of batchedProducts) {
    const { productsToCreate, productsToUpdate } = await prepareProducts(batch)

    await batchProductsWorkflow(container).run({
      input: {
        create: productsToCreate,
        update: productsToUpdate,
      },
    })
  }
}
```

---

## Best Practice: Stream Data from External APIs

**Problem:** `response.json()` loads the entire response into memory — dangerous with 50k+ products.

**Solution:** Use `stream-json` to parse JSON incrementally.

```bash
yarn add stream-json @types/stream-json
```

```ts
import { Readable } from "stream"
import { parser } from "stream-json"
import { pick } from "stream-json/filters/Pick"
import { streamArray } from "stream-json/streamers/StreamArray"
import { chain } from "stream-chain"

const API_FETCH_SIZE = 200

async function* streamProductsFromApi() {
  let offset = 0
  let hasMore = true

  while (hasMore) {
    const url = `https://third-party-api.com/products?limit=${API_FETCH_SIZE}&offset=${offset}`
    const response = await fetchWithRetry(url)

    // Convert web ReadableStream to Node.js Readable
    const nodeStream = Readable.fromWeb(response.body as any)

    // Streaming JSON parser pipeline:
    // 1. Parse JSON incrementally
    // 2. Pick only the "products" array
    // 3. Stream each array item individually
    const pipeline = chain([
      nodeStream,
      parser(),
      pick({ filter: "products" }),
      streamArray(),
    ])

    let productCount = 0

    try {
      for await (const { value } of pipeline) {
        yield value
        productCount++

        // Yield to event loop every 100 items
        if (productCount % 100 === 0) {
          await new Promise((resolve) => setImmediate(resolve))
        }
      }
    } catch (streamError: any) {
      if (
        streamError.code === "UND_ERR_SOCKET" ||
        streamError.code === "ECONNRESET"
      ) {
        throw new MedusaError(
          MedusaError.Types.UNEXPECTED_STATE,
          `Stream interrupted after ${productCount} products: ${streamError.message}`
        )
      }
      throw streamError
    }

    if (productCount < API_FETCH_SIZE) {
      hasMore = false
    } else {
      offset += productCount
    }
  }
}
```

> **Key insight:** Only JSON tokens and the current product are held in memory, never the entire dataset.

---

## Best Practice: Retrieve Only Necessary Fields

**Don't** retrieve all fields:

```ts
// BAD — fetches everything
const { data } = await query.graph({
  entity: "product",
  fields: ["*"],
  filters: { external_id: externalIds },
})
```

**Do** request only what you need and use a `Map` for lookups:

```ts
// GOOD — minimal fields + efficient lookup
const { data: existingProducts } = await query.graph({
  entity: "product",
  fields: ["id", "updated_at", "external_id"],
  filters: { external_id: externalIds },
})

const existingByExternalId = new Map(
  existingProducts.map((p) => [p.external_id, {
    id: p.id,
    updatedAt: p.updated_at,
  }])
)
```

---

## Best Practice: Use Async Generators

Async generators yield data items one at a time — only the current batch lives in memory.

```ts
async function* batchProducts(
  products: AsyncGenerator,
  batchSize: number
): AsyncGenerator<any[]> {
  let batch: any[] = []

  for await (const product of products) {
    batch.push(product)

    if (batch.length >= batchSize) {
      yield batch
      batch = [] // Release reference for garbage collection
    }
  }

  // Yield remaining products
  if (batch.length > 0) {
    yield batch
  }
}
```

**Usage:**

```ts
const productStream = streamProductsFromApi()
const batchedProducts = batchProducts(productStream, 50)

for await (const batch of batchedProducts) {
  // Process batch — next batch won't be fetched until this completes
}
```

> **Critical:** Set `batch = []` (not `batch.length = 0`) to release the reference for garbage collection.

---

## Best Practice: Handle Backpressure

`for await...of` loops naturally provide backpressure — the next batch isn't fetched until the current one is fully processed.

```ts
for await (const batch of batchedProducts) {
  // Process and sync batch...
  // The next batch won't be fetched until this completes
}
```

Without backpressure, fast API fetches overwhelm processing, causing high memory usage and potential crashes.

---

## Best Practice: Retry with Exponential Backoff

```ts
const MAX_RETRIES = 3
const RETRY_DELAY_MS = 1000
const FETCH_TIMEOUT_MS = 30000

async function fetchWithRetry(
  url: string,
  retries = MAX_RETRIES
): Promise<Response> {
  let lastError: Error | null = null

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

      const response = await fetch(url, {
        signal: controller.signal,
        headers: { "Connection": "keep-alive" },
      })

      clearTimeout(timeoutId)

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }

      return response
    } catch (error: any) {
      lastError = error
      const isRetryable =
        error.code === "UND_ERR_SOCKET" ||
        error.code === "ECONNREFUSED" ||
        error.code === "ECONNRESET" ||
        error.code === "ETIMEDOUT" ||
        error.name === "AbortError"

      if (isRetryable && attempt < retries) {
        // Exponential backoff: 1s → 2s → 4s
        const delay = RETRY_DELAY_MS * Math.pow(2, attempt - 1)
        await new Promise((resolve) => setTimeout(resolve, delay))
      } else {
        break
      }
    }
  }

  throw lastError
}
```

---

## Best Practice: Set Request Timeouts

Always use `AbortController` to prevent indefinite blocking:

```ts
const controller = new AbortController()
const timeoutId = setTimeout(() => controller.abort(), 30000) // 30s

const response = await fetch(url, { signal: controller.signal })
clearTimeout(timeoutId)
```

---

## Best Practice: Yield to the Event Loop

Prevent blocking the event loop during heavy processing using `setImmediate`:

```ts
for await (const { value } of pipeline) {
  yield value
  productCount++

  // Every 100 items, let other tasks execute
  if (productCount % 100 === 0) {
    await new Promise((resolve) => setImmediate(resolve))
  }
}
```

---

## Scheduled Jobs: Interval vs Cron

### Interval-Based

```ts
export const config = {
  name: "sync-every-hour",
  schedule: {
    interval: 3600000, // 1 hour in ms
  },
}
```

- Timer starts when app starts
- Resets after each execution
- **Will always run** after the interval, even under heavy load

### Cron-Based

```ts
export const config = {
  name: "sync-at-midnight",
  schedule: "0 0 * * *", // midnight daily
}
```

- Runs at specific times
- **May miss** execution if system is busy at scheduled time

### When to Use Which

| Requirement | Use |
|-------------|-----|
| Must run consistently, timing doesn't matter | **Interval** |
| Must run at specific times of day | **Cron** |
| MicroInvest hourly sync | **Interval** (more reliable) |
| Daily report generation | **Cron** (specific time needed) |

---

## Full Reference Implementation

The complete pattern for a production-ready sync job:

```ts
// src/jobs/sync-products.ts
import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { batchProductsWorkflow } from "@medusajs/medusa/core-flows"
import { Readable } from "stream"
import { parser } from "stream-json"
import { pick } from "stream-json/filters/Pick"
import { streamArray } from "stream-json/streamers/StreamArray"
import { chain } from "stream-chain"

const API_FETCH_SIZE = 200
const PROCESS_BATCH_SIZE = 50
const MAX_RETRIES = 3
const RETRY_DELAY_MS = 1000
const FETCH_TIMEOUT_MS = 30000

// 1. Fetch with retry + timeout
async function fetchWithRetry(url: string, retries = MAX_RETRIES): Promise<Response> {
  let lastError: Error | null = null
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { "Connection": "keep-alive" },
      })
      clearTimeout(timeoutId)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return response
    } catch (error: any) {
      lastError = error
      const isRetryable = ["UND_ERR_SOCKET", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT"]
        .includes(error.code) || error.name === "AbortError"
      if (isRetryable && attempt < retries) {
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS * Math.pow(2, attempt - 1)))
      } else break
    }
  }
  throw lastError
}

// 2. Stream products one at a time
async function* streamProductsFromApi() {
  let offset = 0, hasMore = true
  while (hasMore) {
    const response = await fetchWithRetry(
      `https://api.example.com/products?limit=${API_FETCH_SIZE}&offset=${offset}`
    )
    const nodeStream = Readable.fromWeb(response.body as any)
    const pipeline = chain([nodeStream, parser(), pick({ filter: "products" }), streamArray()])
    let count = 0
    for await (const { value } of pipeline) {
      yield value
      count++
      if (count % 100 === 0) await new Promise((r) => setImmediate(r))
    }
    hasMore = count >= API_FETCH_SIZE
    offset += count
  }
}

// 3. Batch into groups
async function* batchProducts(products: AsyncGenerator, size: number): AsyncGenerator<any[]> {
  let batch: any[] = []
  for await (const product of products) {
    batch.push(product)
    if (batch.length >= size) { yield batch; batch = [] }
  }
  if (batch.length > 0) yield batch
}

// 4. Main job
export default async function syncProductsJob(container: MedusaContainer) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const productStream = streamProductsFromApi()
  const batches = batchProducts(productStream, PROCESS_BATCH_SIZE)

  for await (const batch of batches) {
    const externalIds = batch.map((p) => p.id)
    const { data: existing } = await query.graph({
      entity: "product",
      fields: ["id", "updated_at", "external_id"],
      filters: { external_id: externalIds },
    })
    const existingMap = new Map(existing.map((p) => [p.external_id, p]))

    const productsToCreate = []
    const productsToUpdate = []

    for (const product of batch) {
      const ex = existingMap.get(product.id)
      if (ex) {
        productsToUpdate.push({ id: ex.id, /* mapped fields */ })
      } else {
        productsToCreate.push({ /* mapped fields */ })
      }
    }

    await batchProductsWorkflow(container).run({
      input: { create: productsToCreate, update: productsToUpdate },
    })
  }
}

export const config = {
  name: "sync-products-from-erp",
  schedule: { interval: 3600000 }, // every hour
}
```

---

## Applicability to Our Project

| Best Practice | Applies To |
|---------------|------------|
| Stream data | MicroInvest XML/CSV feed parsing (50k+ items) |
| Async generators + batching | Product upsert batches |
| Backpressure | Processing flow control |
| Retry + exponential backoff | MicroInvest feed URL, Speedy/Econt API calls |
| Request timeouts | All external HTTP calls |
| Event loop yielding | Batch processing loops |
| Interval vs Cron | MicroInvest sync schedule (recommend interval) |
