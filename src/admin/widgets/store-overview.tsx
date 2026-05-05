import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Container, Heading, Text } from "@medusajs/ui"
import { useState, useEffect } from "react"

type DashboardStats = {
  orders_today: number
  revenue_today: number
  currency_code: string
  pending_fulfillments: number
  low_stock_count: number
}

function formatCurrency(amount: number, currencyCode: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currencyCode.toUpperCase(),
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(amount / 100)
  } catch {
    return `${(amount / 100).toFixed(2)} ${currencyCode.toUpperCase()}`
  }
}

const CARD_STYLE: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "4px",
  padding: "16px",
  borderRadius: "8px",
  border: "1px solid var(--border-base, #e5e7eb)",
  backgroundColor: "var(--bg-base, #fff)",
  minWidth: 0,
}

const StoreOverviewWidget = () => {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelled = false

    const fetchStats = async () => {
      try {
        const res = await fetch("/admin/dashboard/stats", {
          credentials: "include",
        })
        if (!res.ok) throw new Error("Failed to fetch stats")
        const data = await res.json()
        if (!cancelled) {
          setStats(data)
          setError(false)
        }
      } catch {
        if (!cancelled) setError(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    fetchStats()
    return () => {
      cancelled = true
    }
  }, [])

  if (loading) {
    return (
      <Container className="divide-y p-0">
        <div style={{ padding: "16px 24px" }}>
          <Text size="small" leading="compact" className="text-ui-fg-muted">
            Loading store overview…
          </Text>
        </div>
      </Container>
    )
  }

  if (error || !stats) {
    return (
      <Container className="divide-y p-0">
        <div style={{ padding: "16px 24px" }}>
          <Text size="small" leading="compact" className="text-ui-fg-muted">
            Could not load store overview
          </Text>
        </div>
      </Container>
    )
  }

  const cards: { label: string; value: string; highlight?: boolean }[] = [
    {
      label: "Orders Today",
      value: String(stats.orders_today),
    },
    {
      label: "Revenue Today",
      value: formatCurrency(stats.revenue_today, stats.currency_code),
    },
    {
      label: "Pending Fulfillments",
      value: String(stats.pending_fulfillments),
      highlight: stats.pending_fulfillments > 0,
    },
    {
      label: "Low Stock Items",
      value: String(stats.low_stock_count),
      highlight: stats.low_stock_count > 0,
    },
  ]

  return (
    <Container className="divide-y p-0">
      <div style={{ padding: "16px 24px" }}>
        <Heading level="h2" style={{ marginBottom: "12px" }}>
          Today&apos;s Overview
        </Heading>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: "12px",
          }}
        >
          {cards.map((card) => (
            <div key={card.label} style={CARD_STYLE}>
              <Text
                size="small"
                leading="compact"
                className="text-ui-fg-muted"
              >
                {card.label}
              </Text>
              <Text
                size="xlarge"
                leading="compact"
                weight="plus"
                style={card.highlight ? { color: "#f59e0b" } : undefined}
              >
                {card.value}
              </Text>
            </div>
          ))}
        </div>
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.list.before",
})

export default StoreOverviewWidget
