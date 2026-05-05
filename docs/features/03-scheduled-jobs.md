# Feature 03: Scheduled Background Jobs

## Why This Matters

A live ecommerce store generates operational tasks that should happen automatically:
abandoned carts pile up and waste database space, search indexes can drift out of sync,
and admins need alerts when stock runs low. Without scheduled jobs, these tasks require
manual intervention or go unnoticed until they cause problems.

The `src/jobs/` directory exists but is empty. Medusa v2 has a built-in scheduled jobs
API that makes this straightforward.

## Technical Approach

### How Medusa v2 Scheduled Jobs Work

Each job is a single TypeScript file in `src/jobs/`. It exports:

1. A **default async function** that receives the Medusa container
2. A **`config` object** with `name` (unique string) and `schedule` (cron expression)

```ts
import { MedusaContainer } from "@medusajs/framework/types"

export default async function myJob(container: MedusaContainer) {
  // job logic here
}

export const config = {
  name: "my-job-name",
  schedule: "0 0 * * *",  // cron expression
}
```

No registration needed — Medusa auto-discovers files in `src/jobs/`.

### Jobs to Implement

| # | Job | Schedule | Purpose |
|---|-----|----------|---------|
| 1 | Abandoned Cart Cleanup | Daily at 3 AM | Delete draft carts older than 7 days |
| 2 | Meilisearch Health Monitor | Every 30 minutes | Check index health, auto-reindex if needed |
| 3 | Low Stock Alert | Daily at 8 AM | Notify admin when inventory drops below threshold |

## Implementation Details

### Job 1: Abandoned Cart Cleanup

**File**: `src/jobs/abandoned-cart-cleanup.ts`

**Schedule**: `0 3 * * *` (daily at 3:00 AM UTC)

**Logic**:
1. Resolve the Cart module service (`Modules.CART`) and Query
2. Query for carts where:
   - `status` is `"draft"` (not completed)
   - `created_at` is older than 7 days
3. Delete those carts in batches (to avoid overwhelming the DB)
4. Log the count of deleted carts

**Key considerations**:
- Only delete carts that are NOT in an active checkout state (no payment session)
- Use batched deletion (e.g., 100 at a time) to avoid long-running queries
- Log count for operational visibility
- The cart module in Medusa v2 uses `ICartModuleService` — check available methods:
  `listCarts()` with filters, `deleteCarts()`

```ts
import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

export default async function abandonedCartCleanup(container: MedusaContainer) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const DAYS_THRESHOLD = 7
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - DAYS_THRESHOLD)

  // Query for old draft carts
  // Use the Query graph to find carts older than the threshold
  // Delete in batches
  // Log results

  logger.info(`[abandoned-cart-cleanup] Deleted ${count} abandoned carts`)
}

export const config = {
  name: "abandoned-cart-cleanup",
  schedule: "0 3 * * *",
}
```

**Important**: The exact cart querying API depends on Medusa v2.13. Check:
- `ICartModuleService` interface for `listCarts` with date filters
- Whether `deleteCarts` accepts an array of IDs
- Or whether you need to use the Query graph with filters on `created_at`

### Job 2: Meilisearch Health Monitor

**File**: `src/jobs/meilisearch-health-monitor.ts`

**Schedule**: `*/30 * * * *` (every 30 minutes)

**Logic**:
1. Try to resolve the `"meilisearch"` module (may not exist if not configured)
2. If not available, return silently
3. Call `getHealth()` on the Meilisearch service
4. If unhealthy, log a warning
5. Check document count vs product count — if they differ significantly, trigger
   a reindex using the existing `fullReindex` logic

**Key considerations**:
- The Meilisearch module is optional — the job MUST handle the case where it's not
  registered (wrap the container.resolve in try/catch)
- Reindex should only trigger if document count is significantly off (e.g., more than
  10% drift) to avoid unnecessary reindexing
- Use the same `transformProduct` function from `src/modules/meilisearch/transformer.ts`
  that the reindex script already uses
- Log health status at `info` level, issues at `warn` level

```ts
import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

export default async function meilisearchHealthMonitor(container: MedusaContainer) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

  let meilisearchService: any
  try {
    meilisearchService = container.resolve("meilisearch")
  } catch {
    return // Meilisearch not configured — skip silently
  }

  const health = await meilisearchService.getHealth()
  if (!health) {
    logger.warn("[meilisearch-health] Meilisearch is unreachable")
    return
  }

  // Compare index document count with DB product count
  // If significant drift (>10%), trigger reindex
  // Log health status
}

export const config = {
  name: "meilisearch-health-monitor",
  schedule: "*/30 * * * *",
}
```

### Job 3: Low Stock Alert

**File**: `src/jobs/low-stock-alert.ts`

**Schedule**: `0 8 * * *` (daily at 8:00 AM UTC)

**Logic**:
1. Resolve the Inventory module and Notification module
2. Query all inventory levels
3. Filter for items where `stocked_quantity` is below a threshold (e.g., 10)
4. If any low-stock items found, send a notification to the admin feed
5. Optionally send an email to the store admin

**Key considerations**:
- The stock threshold could be configurable via env var (`LOW_STOCK_THRESHOLD`)
  with a sensible default (e.g., 10)
- Group the alert into a single notification (not one per item)
- Use the `"feed"` channel for admin notification (always available via local provider)
- Optionally also use `"email"` channel if a store admin email is configured
- Look up the Inventory module service for `listInventoryLevels()` or use Query graph

```ts
import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

export default async function lowStockAlert(container: MedusaContainer) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const notificationService = container.resolve(Modules.NOTIFICATION)

  const THRESHOLD = parseInt(process.env.LOW_STOCK_THRESHOLD || "10", 10)

  // Query inventory levels
  // Filter for stocked_quantity <= THRESHOLD
  // If any found, build a summary and send notification

  // Admin feed notification (always works, no email needed):
  // await notificationService.createNotifications({
  //   to: "admin",
  //   channel: "feed",
  //   template: "low-stock-alert",
  //   content: {
  //     subject: `Low Stock Alert: ${lowStockItems.length} items below threshold`,
  //     html: summaryHtml,
  //   },
  // })

  logger.info(`[low-stock-alert] ${lowStockCount} items below threshold of ${THRESHOLD}`)
}

export const config = {
  name: "low-stock-alert",
  schedule: "0 8 * * *",
}
```

## File Summary

| File | Action |
|------|--------|
| `src/jobs/abandoned-cart-cleanup.ts` | **Create** |
| `src/jobs/meilisearch-health-monitor.ts` | **Create** |
| `src/jobs/low-stock-alert.ts` | **Create** |
| `.env.template` | **Update** — add `LOW_STOCK_THRESHOLD` |

## Environment Variables

| Variable | Default | Purpose |
|----------|---------|---------|
| `LOW_STOCK_THRESHOLD` | `10` | Inventory quantity below which admin is alerted |

## Verification

1. **Abandoned cart cleanup**: Create a few test carts via the Store API (don't complete
   them). Manually set their `created_at` to 8+ days ago in the database. Run the job
   manually or wait for the schedule. Verify carts are deleted.

2. **Meilisearch health**: Check the Medusa logs for health check messages every 30 min.
   To test drift detection: manually delete a document from Meilisearch, wait for the
   next check, verify it triggers a reindex.

3. **Low stock alert**: Set an inventory item's `stocked_quantity` to below the threshold
   via the admin panel. Wait for 8 AM or manually trigger. Check the admin Notifications
   feed for the alert.

**Manual trigger for testing**: You can temporarily change the cron schedule to
`* * * * *` (every minute) during development to quickly verify jobs fire correctly.

---

## Ready-to-Paste Prompt

```
Implement three scheduled background jobs for the Medusa v2 backend.

Read docs/features/03-scheduled-jobs.md for the full specification.

Key context about the codebase:
- src/jobs/README.md shows the Medusa v2 scheduled job API pattern
- src/modules/meilisearch/service.ts has getHealth() and fullReindex() methods
- src/modules/meilisearch/transformer.ts has transformProduct() for reindexing
- medusa-config.ts registers the notification module with local feed + Resend email
- The Meilisearch module is optional (may not be registered if MEILISEARCH_HOST unset)

What to implement:

1. src/jobs/abandoned-cart-cleanup.ts
   - Runs daily at 3 AM (cron: "0 3 * * *")
   - Finds and deletes draft carts older than 7 days
   - Deletes in batches of 100 to avoid long queries
   - Logs the count of deleted carts
   - Look up the exact Medusa v2.13 ICartModuleService API for listing/deleting carts

2. src/jobs/meilisearch-health-monitor.ts
   - Runs every 30 minutes (cron: "*/30 * * * *")
   - Must gracefully handle Meilisearch not being configured (try/catch on resolve)
   - Calls getHealth() on the meilisearch service
   - Compares index document count with DB product count
   - If >10% drift, triggers reindex using the same pattern as
     src/scripts/reindex-meilisearch.ts
   - Logs health status

3. src/jobs/low-stock-alert.ts
   - Runs daily at 8 AM (cron: "0 8 * * *")
   - Queries inventory levels below LOW_STOCK_THRESHOLD env var (default: 10)
   - Sends a summary notification to the admin feed channel
   - Logs the count of low-stock items

Also add LOW_STOCK_THRESHOLD to .env.template with a comment, following the existing
documentation style in that file.

Follow the existing code patterns — use ContainerRegistrationKeys.LOGGER for logging,
Modules.* for service resolution, and the Query graph for data access. Handle all edge
cases gracefully (empty results, missing modules, etc.).
```
