# Feature 02: Transactional Email Notifications

## Why This Matters

Currently, the only email the system sends is the **order confirmation** on `order.placed`.
A real ecommerce store needs to communicate with customers at every major touchpoint:
when their order ships, if it's canceled, when a return is processed, when they first
sign up, and when they request a password reset.

The infrastructure is already built — the Resend notification module works, the subscriber
pattern is established. This feature is about adding more subscriber + email template pairs
following the exact same pattern.

## Technical Approach

### Existing Pattern (Follow This Exactly)

The codebase already has a clean, working pattern:

1. **Email template function** in `src/modules/notification-resend/emails/{name}.ts`
   - Accepts typed data, returns `{ subject: string, html: string }`
   - Uses `formatCurrency()` for monetary values
   - Produces clean, inline-styled HTML (email clients don't support CSS classes)

2. **Subscriber** in `src/subscribers/{event-name}.ts`
   - Listens to a Medusa event
   - Resolves the relevant module service (ORDER, CUSTOMER, etc.)
   - Fetches the data needed for the email
   - Calls `notificationService.createNotifications()` with `channel: "email"`

3. **No config changes needed** — the notification module and Resend provider are
   already registered in `medusa-config.ts`.

### Emails to Implement

| # | Email | Medusa Event | Data Source | Priority |
|---|-------|-------------|-------------|----------|
| 1 | Shipment Confirmation | `order.fulfillment_created` | Order + fulfillment details | High |
| 2 | Order Canceled | `order.canceled` | Order details | High |
| 3 | Return Confirmed | TBD (see notes) | Return + order details | Medium |
| 4 | Customer Welcome | `customer.created` | Customer profile | Medium |
| 5 | Password Reset | TBD (see notes) | Reset token + customer | Medium |

## Implementation Details

### Email 1: Shipment Confirmation

**Event**: Verify the exact event name — likely `order.fulfillment_created` or
`fulfillment.created` in Medusa v2.13. Check `@medusajs/framework/utils` for the
event constant.

**File**: `src/modules/notification-resend/emails/shipment-confirmation.ts`

The email should include:
- Order number (display_id)
- Customer name
- Items being shipped (fulfillment may be partial — only include fulfilled items)
- Shipping address
- Tracking number (if available from the fulfillment data)
- Estimated delivery (optional, based on shipping option type)

**Template structure**:
```ts
type ShipmentData = {
  order_id: string
  display_id?: number
  customer_name: string
  items: { title: string; quantity: number }[]
  shipping_address?: { /* same shape as order-confirmation */ }
  tracking_number?: string
}

export function shipmentConfirmationEmail(data: ShipmentData): {
  subject: string
  html: string
}
```

**Subscriber**: `src/subscribers/order-fulfilled.ts`

```ts
// Pattern:
// 1. Resolve Modules.NOTIFICATION and Modules.ORDER
// 2. The event data should contain the order_id or fulfillment_id
// 3. Retrieve the order with relations: ["items", "shipping_address"]
// 4. Retrieve fulfillment details if needed for tracking info
// 5. Build email data, call notificationService.createNotifications()
```

### Email 2: Order Canceled

**Event**: `order.canceled`

**File**: `src/modules/notification-resend/emails/order-canceled.ts`

The email should include:
- Order number
- Customer name
- Items that were in the order
- Total amount
- Note about refund (if payment was captured, mention refund will be processed)

**Subscriber**: `src/subscribers/order-canceled.ts`

Same pattern as order-placed — resolve ORDER module, retrieve order with items,
build email, send notification.

### Email 3: Return Confirmed / Received

**Event**: Verify the exact event — could be `return.received`, `return.created`,
or `order.return_received` in Medusa v2.13. Check Medusa source or docs.

**File**: `src/modules/notification-resend/emails/return-confirmation.ts`

The email should include:
- Order number (the original order)
- Items being returned
- Refund amount (if known)
- Return status

**Subscriber**: `src/subscribers/return-received.ts`

This one is trickier — the return event data may only contain a return ID, requiring
you to fetch the return and then the associated order. Use Query graph if needed.

### Email 4: Customer Welcome

**Event**: `customer.created`

**File**: `src/modules/notification-resend/emails/welcome.ts`

The email should include:
- Customer first name
- A warm welcome message
- Link to the storefront (use `process.env.MEDUSA_STOREFRONT_URL`)
- Brief mention of what they can do (browse products, track orders)

Keep it short — this is a relationship-building email, not a transactional one.

**Subscriber**: `src/subscribers/customer-created.ts`

```ts
// 1. Resolve Modules.NOTIFICATION and Modules.CUSTOMER
// 2. Retrieve customer by event.data.id
// 3. If no email, return early
// 4. Build welcome email, send notification
```

### Email 5: Password Reset

**Event**: This is the most complex one. In Medusa v2, password reset works through
the Auth module. The flow is:

1. Customer hits `POST /auth/customer/emailpass/reset-password` with their email
2. Medusa generates a reset token
3. An event should be emitted (check if it's `auth.password_reset` or similar)
4. Subscriber sends email with reset link

**Important**: Check if Medusa v2.13 emits a password reset event automatically. If it
uses the notification system directly (some versions do), you may only need to create
the email template. If it emits an event, create the subscriber too.

**File**: `src/modules/notification-resend/emails/password-reset.ts`

The email should include:
- Customer name (if available)
- Reset link: `{MEDUSA_STOREFRONT_URL}/reset-password?token={token}&email={email}`
- Expiration note ("This link expires in 1 hour")
- Security note ("If you didn't request this, ignore this email")

**Subscriber**: `src/subscribers/password-reset.ts` (if event-based)

### Shared Email Utilities

All email templates currently duplicate the `formatCurrency` function. Consider
extracting shared utilities:

**File**: `src/modules/notification-resend/emails/_shared.ts`

```ts
export function formatCurrency(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amount)
}

export const emailWrapper = (content: string) => `
  <div style="max-width: 600px; margin: 0 auto; font-family: Arial, sans-serif; color: #333;">
    ${content}
    <p style="margin-top: 30px; color: #666; font-size: 14px;">
      If you have any questions, reply to this email.
    </p>
  </div>
`
```

Then refactor `order-confirmation.ts` to import from `_shared.ts` instead of defining
its own `formatCurrency`.

## File Summary

| File | Action |
|------|--------|
| `src/modules/notification-resend/emails/_shared.ts` | **Create** — shared email utilities |
| `src/modules/notification-resend/emails/order-confirmation.ts` | **Refactor** — import from `_shared` |
| `src/modules/notification-resend/emails/shipment-confirmation.ts` | **Create** |
| `src/modules/notification-resend/emails/order-canceled.ts` | **Create** |
| `src/modules/notification-resend/emails/return-confirmation.ts` | **Create** |
| `src/modules/notification-resend/emails/welcome.ts` | **Create** |
| `src/modules/notification-resend/emails/password-reset.ts` | **Create** |
| `src/subscribers/order-fulfilled.ts` | **Create** |
| `src/subscribers/order-canceled.ts` | **Create** |
| `src/subscribers/return-received.ts` | **Create** |
| `src/subscribers/customer-created.ts` | **Create** |
| `src/subscribers/password-reset.ts` | **Create** (if event-based) |

## Verification

For each email:
1. Trigger the event (create fulfillment, cancel order, etc. via admin panel)
2. Check Resend dashboard for the sent email (or email inbox)
3. If `RESEND_API_KEY` is not set, the local notification provider should log to the
   admin feed — check the admin Notifications section

For dev testing without Resend:
- Temporarily add `console.log` in the subscriber to verify the event fires
- Check that the email template function returns valid HTML
- Use a tool like https://htmlemail.io/inline/ to preview the HTML

## Important Notes

- **Event names**: The exact Medusa v2.13 event names MUST be verified against the
  Medusa source code or docs. Search the `@medusajs/framework/utils` package for
  event constants, or check `node_modules/@medusajs/medusa/dist/subscribers/` for
  examples of built-in subscribers.
- **Graceful degradation**: If `RESEND_API_KEY` is not set, emails should not crash.
  The notification module routes to the local provider (feed channel) when email
  channel has no provider. But verify the subscriber doesn't throw if notification
  creation fails — wrap in try/catch like the existing order-placed subscriber.
- **No new dependencies**: Resend SDK is already installed. No new packages needed.

---

## Ready-to-Paste Prompt

```
Implement a complete transactional email notification system for the Medusa v2 backend.
The Resend email provider is already built and working — we need more email templates
and event subscribers.

Read docs/features/02-transactional-emails.md for the full specification.

Key context about existing patterns to follow:
- src/subscribers/order-placed.ts — existing subscriber pattern (copy this structure)
- src/modules/notification-resend/emails/order-confirmation.ts — existing email template
- src/modules/notification-resend/services/resend.ts — the Resend provider service
- medusa-config.ts — notification module already configured (no changes needed)

What to implement (in this order):

1. Create src/modules/notification-resend/emails/_shared.ts with formatCurrency() and
   an emailWrapper() helper function. Refactor order-confirmation.ts to import from it.

2. Create these email templates in src/modules/notification-resend/emails/:
   - shipment-confirmation.ts (order shipped — items, address, tracking number)
   - order-canceled.ts (order canceled — items, total, refund note)
   - return-confirmation.ts (return received — items, refund amount)
   - welcome.ts (customer welcome — use MEDUSA_STOREFRONT_URL for store link)
   - password-reset.ts (password reset — use MEDUSA_STOREFRONT_URL for reset link)

3. Create these subscribers in src/subscribers/:
   - order-fulfilled.ts — listens to fulfillment event, sends shipment email
   - order-canceled.ts — listens to order.canceled, sends cancellation email
   - return-received.ts — listens to return event, sends return confirmation
   - customer-created.ts — listens to customer.created, sends welcome email
   - password-reset.ts — listens to password reset event, sends reset email

CRITICAL: Before implementing, look up the exact Medusa v2.13 event names by searching
the codebase's node_modules/@medusajs/ for event constants. The event names must be
correct or the subscribers won't fire. Check @medusajs/framework/utils or
@medusajs/utils for event enums/constants.

For password reset: check if Medusa v2 handles this through the auth module
automatically or if it needs a subscriber. Search for "password_reset" or
"reset_password" in node_modules/@medusajs/.

Follow the exact same code style as the existing order-placed.ts subscriber and
order-confirmation.ts template. Use consistent email HTML styling across all templates.
All emails should use the shared emailWrapper for consistent look and feel.
No new packages needed — Resend SDK is already installed.
```
