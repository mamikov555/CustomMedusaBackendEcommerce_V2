# Feature 04: Admin Dashboard Widgets

## Why This Matters

The Medusa admin panel works out of the box for managing products, orders, customers,
and settings. But the store has custom infrastructure (Meilisearch) and operational
needs (quick overview of store health) that the stock admin doesn't surface.

Custom admin widgets give the store operator at-a-glance visibility without needing to
open Railway logs or external dashboards.

## Technical Approach

### How Medusa v2 Admin Extensions Work

Admin widgets are React components placed in `src/admin/widgets/`. Each file exports:

1. A **default React component** — the widget UI
2. A **`config` object** using `defineWidgetConfig()` — specifies where the widget
   appears (the "zone")

```tsx
import { defineWidgetConfig } from "@medusajs/admin-sdk"

const MyWidget = () => {
  return <div>Widget content</div>
}

export const config = defineWidgetConfig({
  zone: "product.details.after",
})

export default MyWidget
```

Available zones (relevant ones):
- `"order.list.before"` / `"order.list.after"` — order list page
- `"order.details.after"` — order detail page
- `"product.list.before"` / `"product.list.after"` — product list page
- `"product.details.after"` — product detail page
- `"customer.list.before"` — customer list page

Widgets can fetch data from the Medusa Admin API using `fetch()` with the admin
session cookie (same-origin requests are authenticated automatically).

### Widgets to Implement

| # | Widget | Zone | Purpose |
|---|--------|------|---------|
| 1 | Meilisearch Status | `product.list.before` | Search health, doc count, reindex button |
| 2 | Store Overview | `order.list.before` | Today's orders, recent revenue, low stock count |

## Implementation Details

### Widget 1: Meilisearch Status & Reindex

**File**: `src/admin/widgets/meilisearch-status.tsx`

**Zone**: `product.list.before` — appears at the top of the product listing page,
which is the most relevant context (search is about products).

**What it shows**:
- Health status indicator (green dot = healthy, red = unreachable)
- Number of indexed documents
- A "Reindex Now" button that calls `POST /admin/meilisearch/reindex`
- Loading/success/error states

**Implementation approach**:

The widget needs two things:
1. A way to check Meilisearch health and get stats
2. A way to trigger reindex (the endpoint already exists)

For health/stats, there are two options:
- **Option A**: Create a new admin API route `GET /admin/meilisearch/status` that
  returns health + document count from the Meilisearch service
- **Option B**: Call Meilisearch directly using the admin API key (less clean)

**Recommended: Option A** — Create `src/api/admin/meilisearch/status/route.ts`:

```ts
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  let meilisearchService: any
  try {
    meilisearchService = req.scope.resolve("meilisearch")
  } catch {
    return res.status(503).json({ available: false })
  }

  const health = await meilisearchService.getHealth()
  // Also get index stats (document count, last update, etc.)
  // Return { available, healthy, documentCount, lastUpdate }
}
```

**Widget component structure**:

```tsx
import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { useState, useEffect } from "react"

type MeilisearchStatus = {
  available: boolean
  healthy?: boolean
  documentCount?: number
}

const MeilisearchStatusWidget = () => {
  const [status, setStatus] = useState<MeilisearchStatus | null>(null)
  const [reindexing, setReindexing] = useState(false)
  const [message, setMessage] = useState("")

  useEffect(() => {
    fetchStatus()
  }, [])

  const fetchStatus = async () => {
    try {
      const res = await fetch("/admin/meilisearch/status", {
        credentials: "include",
      })
      const data = await res.json()
      setStatus(data)
    } catch {
      setStatus({ available: false })
    }
  }

  const triggerReindex = async () => {
    setReindexing(true)
    setMessage("")
    try {
      const res = await fetch("/admin/meilisearch/reindex", {
        method: "POST",
        credentials: "include",
      })
      const data = await res.json()
      setMessage(`Reindexed ${data.count ?? 0} products`)
      await fetchStatus() // refresh stats
    } catch (err) {
      setMessage("Reindex failed")
    } finally {
      setReindexing(false)
    }
  }

  // Display: status card with health indicator, doc count, reindex button
  // Use inline styles (admin extensions support them)
  // Match the Medusa admin visual style (clean, minimal, muted colors)
}

export const config = defineWidgetConfig({
  zone: "product.list.before",
})

export default MeilisearchStatusWidget
```

**Styling notes**:
- Use the Medusa admin's UI components if available (`@medusajs/ui` package)
- Check if `@medusajs/ui` is available in the project's dependencies — if so, use
  its `Container`, `Heading`, `Badge`, `Button` components for a native look
- If not available, use inline styles with colors matching the admin theme
  (white cards, subtle borders, the admin's font stack)
- Keep it compact — a single row/card, not a massive dashboard

### Widget 2: Store Overview (Quick Stats)

**File**: `src/admin/widgets/store-overview.tsx`

**Zone**: `order.list.before` — appears at the top of the order listing page,
giving the admin a quick pulse of the store before diving into orders.

**What it shows** (a row of stat cards):
- Orders today (count)
- Revenue today (sum of completed order totals, in default currency)
- Pending orders (orders needing fulfillment)
- Low stock items (count of inventory items below threshold)

**Implementation approach**:

Create a new admin API route `GET /admin/dashboard/stats` that aggregates these numbers
server-side (much more efficient than multiple client-side queries):

**File**: `src/api/admin/dashboard/stats/route.ts`

```ts
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  const today = new Date()
  today.setHours(0, 0, 0, 0)

  // Query orders created today
  // Query orders needing fulfillment (status = "pending" or similar)
  // Query inventory levels below threshold
  // Aggregate and return

  res.json({
    orders_today: 0,
    revenue_today: 0,
    currency_code: "eur",
    pending_fulfillments: 0,
    low_stock_count: 0,
  })
}
```

**Widget component structure**:

```tsx
import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { useState, useEffect } from "react"

const StoreOverviewWidget = () => {
  const [stats, setStats] = useState(null)

  useEffect(() => {
    fetch("/admin/dashboard/stats", { credentials: "include" })
      .then(res => res.json())
      .then(setStats)
      .catch(() => {})
  }, [])

  // Display: row of 4 stat cards (orders, revenue, pending, low stock)
  // Each card: icon/emoji (optional), number, label
  // Use grid layout: display: grid, grid-template-columns: repeat(4, 1fr)
}

export const config = defineWidgetConfig({
  zone: "order.list.before",
})

export default StoreOverviewWidget
```

## File Summary

| File | Action |
|------|--------|
| `src/api/admin/meilisearch/status/route.ts` | **Create** — health + stats endpoint |
| `src/api/admin/dashboard/stats/route.ts` | **Create** — store overview stats endpoint |
| `src/admin/widgets/meilisearch-status.tsx` | **Create** — search status widget |
| `src/admin/widgets/store-overview.tsx` | **Create** — quick stats widget |

## Dependencies

Check if `@medusajs/ui` is available (it may already be a transitive dependency of
`@medusajs/admin-sdk`). If available, use its components:

```tsx
import { Container, Heading, Badge, Button, Text } from "@medusajs/ui"
```

If not available as a direct dependency, install it:
```
yarn add @medusajs/ui
```

Or use plain JSX with inline styles matching the admin theme.

## Verification

1. Start the backend in dev mode (`yarn dev`)
2. Log into the admin panel
3. Navigate to Products — the Meilisearch Status widget should appear above the list
4. Click "Reindex Now" — should show a success message with document count
5. Navigate to Orders — the Store Overview widget should appear with stats
6. Create a test order — the stats should reflect it on next page load

## Important Notes

- **Admin extensions require a rebuild** in production. When deploying with `--fast`
  flag (which skips admin build), widgets won't update. Run a full deploy to see
  widget changes in production.
- **Admin API routes are authenticated** — the admin session cookie handles auth
  automatically for same-origin `fetch()` calls from widgets.
- **Error handling**: Widgets should NEVER crash the admin page. Always wrap API calls
  in try/catch and show graceful fallback UI when data is unavailable.
- **Performance**: The stats endpoint should use efficient queries. Avoid loading all
  orders/inventory into memory — use COUNT queries and aggregations where possible.

---

## Ready-to-Paste Prompt

```
Implement two admin dashboard widgets for the Medusa v2 backend admin panel, plus their
supporting API endpoints.

Read docs/features/04-admin-widgets.md for the full specification.

Key context about the codebase:
- src/admin/README.md shows the Medusa v2 admin widget pattern (defineWidgetConfig)
- src/api/admin/meilisearch/reindex/route.ts — existing admin API route pattern
- src/modules/meilisearch/service.ts — has getHealth() and index management methods
- The admin already has Bulgarian translations in src/admin/i18n/

What to implement:

1. Create GET /admin/meilisearch/status API route (src/api/admin/meilisearch/status/route.ts)
   - Returns Meilisearch health status, document count, availability
   - Gracefully handles Meilisearch module not being configured (503)
   - Follow the same pattern as the existing reindex route

2. Create GET /admin/dashboard/stats API route (src/api/admin/dashboard/stats/route.ts)
   - Returns: orders_today, revenue_today, currency_code, pending_fulfillments, low_stock_count
   - Use efficient COUNT/SUM queries via the Query graph, not loading all records
   - Use today's date (midnight UTC) as the cutoff

3. Create Meilisearch Status widget (src/admin/widgets/meilisearch-status.tsx)
   - Zone: "product.list.before"
   - Shows health indicator (green/red), indexed document count
   - "Reindex Now" button that POSTs to /admin/meilisearch/reindex
   - Loading, success, and error states
   - Compact card design

4. Create Store Overview widget (src/admin/widgets/store-overview.tsx)
   - Zone: "order.list.before"
   - Shows 4 stat cards in a row: orders today, revenue today, pending fulfillments,
     low stock items
   - Clean grid layout matching admin theme

Check if @medusajs/ui is available (it likely is as a transitive dep of
@medusajs/admin-sdk). If available, use its Container, Heading, Badge, Button, and
Text components for a native admin look. If not, use inline styles.

All widgets must handle errors gracefully — never crash the admin page. Use try/catch
on all fetch calls and show fallback UI. Follow React best practices (useEffect for
data fetching, proper cleanup, loading states).
```
