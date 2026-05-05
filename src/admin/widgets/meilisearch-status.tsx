import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Container, Heading, Badge, Button, Text } from "@medusajs/ui"
import { useState, useEffect, useCallback } from "react"

type MeilisearchStatus = {
  available: boolean
  healthy?: boolean
  documentCount?: number
}

const MeilisearchStatusWidget = () => {
  const [status, setStatus] = useState<MeilisearchStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [reindexing, setReindexing] = useState(false)
  const [message, setMessage] = useState<{
    text: string
    type: "success" | "error"
  } | null>(null)

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch("/admin/meilisearch/status", {
        credentials: "include",
      })
      const data = await res.json()
      setStatus(data)
    } catch {
      setStatus({ available: false })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchStatus()
  }, [fetchStatus])

  const triggerReindex = async () => {
    setReindexing(true)
    setMessage(null)
    try {
      const res = await fetch("/admin/meilisearch/reindex", {
        method: "POST",
        credentials: "include",
      })
      const data = await res.json()
      if (res.ok) {
        setMessage({
          text: `Reindexed ${data.count ?? 0} products`,
          type: "success",
        })
        await fetchStatus()
      } else {
        setMessage({
          text: data.message || "Reindex failed",
          type: "error",
        })
      }
    } catch {
      setMessage({ text: "Reindex failed — network error", type: "error" })
    } finally {
      setReindexing(false)
    }
  }

  if (loading) {
    return (
      <Container className="divide-y p-0">
        <div style={{ padding: "16px 24px" }}>
          <Text size="small" leading="compact" className="text-ui-fg-muted">
            Loading Meilisearch status…
          </Text>
        </div>
      </Container>
    )
  }

  if (!status?.available) {
    return (
      <Container className="divide-y p-0">
        <div style={{ padding: "16px 24px" }}>
          <Text size="small" leading="compact" className="text-ui-fg-muted">
            Meilisearch is not configured
          </Text>
        </div>
      </Container>
    )
  }

  return (
    <Container className="divide-y p-0">
      <div
        style={{
          padding: "16px 24px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "16px",
          flexWrap: "wrap",
        }}
      >
        <div
          style={{ display: "flex", alignItems: "center", gap: "16px" }}
        >
          <Heading level="h2">Meilisearch</Heading>

          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                backgroundColor: status.healthy ? "#10b981" : "#ef4444",
                display: "inline-block",
                flexShrink: 0,
              }}
            />
            <Badge color={status.healthy ? "green" : "red"} size="2xsmall">
              {status.healthy ? "Healthy" : "Unreachable"}
            </Badge>
          </div>

          <Text size="small" leading="compact" className="text-ui-fg-muted">
            {status.documentCount ?? 0} indexed documents
          </Text>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          {message && (
            <Text
              size="small"
              leading="compact"
              style={{
                color: message.type === "success" ? "#10b981" : "#ef4444",
              }}
            >
              {message.text}
            </Text>
          )}
          <Button
            variant="secondary"
            size="small"
            onClick={triggerReindex}
            disabled={reindexing || !status.healthy}
          >
            {reindexing ? "Reindexing…" : "Reindex Now"}
          </Button>
        </div>
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "product.list.before",
})

export default MeilisearchStatusWidget
