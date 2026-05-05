import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Button, Container, Heading, Text } from "@medusajs/ui"
import type { FormEvent } from "react"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

type PromotionOption = {
  id: string
  code?: string
  status?: string
  title: string
  description?: string | null
  badge_label?: string | null
  limit?: number | null
  used?: number
  campaign_id?: string | null
  campaign?: {
    name?: string
    description?: string | null
    campaign_identifier?: string
    starts_at?: string | null
    ends_at?: string | null
  } | null
  application_method?: {
    type?: string
    target_type?: string
    value?: number
    currency_code?: string | null
  } | null
  has_banner?: boolean
  banner_id?: string | null
}

type HomepageBanner = {
  id: string
  promotion_id: string
  image_url: string
  mobile_image_url?: string | null
  alt?: string | null
  href?: string | null
  position?: number | null
  enabled?: boolean
  promotion?: PromotionOption | null
}

type BannerFormState = {
  promotion_id: string
  image_url: string
  mobile_image_url: string
  alt: string
  href: string
  position: string
  enabled: boolean
}

const emptyForm: BannerFormState = {
  promotion_id: "",
  image_url: "",
  mobile_image_url: "",
  alt: "",
  href: "",
  position: "0",
  enabled: true,
}

const fieldStyle = {
  display: "flex",
  flexDirection: "column" as const,
  gap: "6px",
}

const inputStyle = {
  border: "1px solid var(--border-base, #d1d5db)",
  borderRadius: "8px",
  padding: "8px 10px",
  backgroundColor: "var(--bg-base, #fff)",
  color: "var(--fg-base, #111827)",
}

const gridStyle = {
  display: "grid",
  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
  gap: "16px",
}

function optional(value: string) {
  return value.trim() || null
}

function formToPayload(form: BannerFormState) {
  return {
    promotion_id: form.promotion_id,
    image_url: form.image_url.trim(),
    mobile_image_url: optional(form.mobile_image_url),
    alt: optional(form.alt),
    href: optional(form.href),
    position: Number(form.position || 0),
    enabled: form.enabled,
  }
}

function toFormState(banner: HomepageBanner): BannerFormState {
  return {
    promotion_id: banner.promotion_id,
    image_url: banner.image_url ?? "",
    mobile_image_url: banner.mobile_image_url ?? "",
    alt: banner.alt ?? "",
    href: banner.href ?? "",
    position: String(banner.position ?? 0),
    enabled: banner.enabled !== false,
  }
}

function formatDate(
  value: string | null | undefined,
  noDateLabel: string,
  invalidDateLabel: string
) {
  if (!value) {
    return noDateLabel
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return invalidDateLabel
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date)
}

function promotionLabel(promotion: PromotionOption) {
  const code = promotion.code ? ` (${promotion.code})` : ""
  return `${promotion.title}${code}`
}

function mergePromotionOptions(
  promotions: PromotionOption[],
  banners: HomepageBanner[]
) {
  const byId = new Map(promotions.map((promotion) => [promotion.id, promotion]))

  for (const banner of banners) {
    if (banner.promotion && !byId.has(banner.promotion.id)) {
      byId.set(banner.promotion.id, banner.promotion)
    }
  }

  return [...byId.values()].sort((a, b) =>
    promotionLabel(a).localeCompare(promotionLabel(b))
  )
}

const HomepageBannersPage = () => {
  const { t } = useTranslation()
  const [banners, setBanners] = useState<HomepageBanner[]>([])
  const [promotions, setPromotions] = useState<PromotionOption[]>([])
  const [form, setForm] = useState<BannerFormState>(emptyForm)
  const [promotionSearch, setPromotionSearch] = useState("")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploadingField, setUploadingField] = useState<
    "image_url" | "mobile_image_url" | null
  >(null)
  const [message, setMessage] = useState<{
    type: "success" | "error"
    text: string
  } | null>(null)

  const promotionOptions = useMemo(
    () => mergePromotionOptions(promotions, banners),
    [promotions, banners]
  )

  const selectedPromotion = useMemo(
    () =>
      promotionOptions.find((promotion) => promotion.id === form.promotion_id) ??
      null,
    [promotionOptions, form.promotion_id]
  )

  const filteredPromotions = useMemo(() => {
    const query = promotionSearch.trim().toLowerCase()
    if (!query) {
      return promotionOptions
    }

    return promotionOptions.filter((promotion) =>
      [
        promotion.title,
        promotion.code,
        promotion.status,
        promotion.campaign?.campaign_identifier,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query)
    )
  }, [promotionOptions, promotionSearch])

  const sortedBanners = useMemo(
    () =>
      [...banners].sort(
        (a, b) =>
          (a.position ?? 0) - (b.position ?? 0) ||
          (a.promotion?.title ?? "").localeCompare(b.promotion?.title ?? "")
      ),
    [banners]
  )

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const [bannersRes, promotionsRes] = await Promise.all([
        fetch("/admin/homepage-banners?limit=100", { credentials: "include" }),
        fetch("/admin/homepage-banners/promotions?limit=200", {
          credentials: "include",
        }),
      ])
      const [bannersData, promotionsData] = await Promise.all([
        bannersRes.json(),
        promotionsRes.json(),
      ])

      if (!bannersRes.ok) {
        throw new Error(
          bannersData.message || t("homepageBanners.loadBannersFailed")
        )
      }

      if (!promotionsRes.ok) {
        throw new Error(
          promotionsData.message || t("homepageBanners.loadPromotionsFailed")
        )
      }

      setBanners(bannersData.banners ?? [])
      setPromotions(promotionsData.promotions ?? [])
    } catch (error: any) {
      setMessage({
        type: "error",
        text: error.message || t("homepageBanners.loadDataFailed"),
      })
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const updateForm = (field: keyof BannerFormState, value: string | boolean) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }))
  }

  const uploadFile = async (
    file: File | undefined,
    field: "image_url" | "mobile_image_url"
  ) => {
    if (!file) {
      return
    }

    setUploadingField(field)
    setMessage(null)

    try {
      const body = new FormData()
      body.append("files", file)

      const res = await fetch("/admin/uploads", {
        method: "POST",
        body,
        credentials: "include",
      })
      const data = await res.json()

      if (!res.ok || !data.files?.[0]?.url) {
        throw new Error(data.message || t("homepageBanners.uploadFailed"))
      }

      updateForm(field, data.files[0].url)
      setMessage({ type: "success", text: t("homepageBanners.imageUploaded") })
    } catch (error: any) {
      setMessage({
        type: "error",
        text: error.message || t("homepageBanners.uploadFailed"),
      })
    } finally {
      setUploadingField(null)
    }
  }

  const resetForm = () => {
    setForm(emptyForm)
    setEditingId(null)
    setPromotionSearch("")
    setMessage(null)
  }

  const saveBanner = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setMessage(null)

    try {
      if (!form.promotion_id) {
        throw new Error(t("homepageBanners.selectPromotionError"))
      }

      if (
        selectedPromotion?.has_banner &&
        selectedPromotion.banner_id !== editingId
      ) {
        throw new Error(t("homepageBanners.duplicatePromotionError"))
      }

      const res = await fetch(
        editingId
          ? `/admin/homepage-banners/${editingId}`
          : "/admin/homepage-banners",
        {
          method: editingId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(formToPayload(form)),
        }
      )
      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.message || t("homepageBanners.saveFailed"))
      }

      setMessage({
        type: "success",
        text: editingId
          ? t("homepageBanners.updated")
          : t("homepageBanners.created"),
      })
      setForm(emptyForm)
      setEditingId(null)
      setPromotionSearch("")
      await fetchData()
    } catch (error: any) {
      setMessage({
        type: "error",
        text: error.message || t("homepageBanners.saveFailed"),
      })
    } finally {
      setSaving(false)
    }
  }

  const editBanner = (banner: HomepageBanner) => {
    setEditingId(banner.id)
    setForm(toFormState(banner))
    setPromotionSearch("")
    setMessage(null)
  }

  const deleteBanner = async (banner: HomepageBanner) => {
    const title = banner.promotion?.title ?? banner.promotion_id
    if (!window.confirm(t("homepageBanners.deleteConfirm", { title }))) {
      return
    }

    try {
      const res = await fetch(`/admin/homepage-banners/${banner.id}`, {
        method: "DELETE",
        credentials: "include",
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.message || t("homepageBanners.deleteFailed"))
      }

      setMessage({ type: "success", text: t("homepageBanners.deleted") })
      if (editingId === banner.id) {
        resetForm()
      }
      await fetchData()
    } catch (error: any) {
      setMessage({
        type: "error",
        text: error.message || t("homepageBanners.deleteFailed"),
      })
    }
  }

  return (
    <Container style={{ padding: "24px", display: "grid", gap: "24px" }}>
      <div>
        <Heading level="h1">{t("homepageBanners.title")}</Heading>
        <Text className="text-ui-fg-muted">
          {t("homepageBanners.subtitle")}
        </Text>
      </div>

      {message && (
        <Text
          size="small"
          style={{ color: message.type === "success" ? "#10b981" : "#ef4444" }}
        >
          {message.text}
        </Text>
      )}

      <form onSubmit={saveBanner} style={{ display: "grid", gap: "16px" }}>
        <Heading level="h2">
          {editingId
            ? t("homepageBanners.editTitle")
            : t("homepageBanners.createTitle")}
        </Heading>

        <label style={fieldStyle}>
          <Text size="small" weight="plus">
            {t("homepageBanners.findPromotion")}
          </Text>
          <input
            placeholder={t("homepageBanners.findPromotionPlaceholder")}
            value={promotionSearch}
            onChange={(event) => setPromotionSearch(event.target.value)}
            style={inputStyle}
          />
        </label>

        <label style={fieldStyle}>
          <Text size="small" weight="plus">
            {t("homepageBanners.promotion")}
          </Text>
          <select
            required
            value={form.promotion_id}
            onChange={(event) => updateForm("promotion_id", event.target.value)}
            style={inputStyle}
          >
            <option value="">{t("homepageBanners.selectPromotion")}</option>
            {filteredPromotions.map((promotion) => {
              const unavailable =
                Boolean(promotion.has_banner) &&
                promotion.banner_id !== editingId

              return (
                <option
                  key={promotion.id}
                  value={promotion.id}
                  disabled={unavailable}
                >
                  {promotionLabel(promotion)}
                  {unavailable
                    ? ` - ${t("homepageBanners.alreadyHasBanner")}`
                    : ""}
                </option>
              )
            })}
          </select>
        </label>

        {selectedPromotion && (
          <div
            style={{
              border: "1px solid var(--border-base, #e5e7eb)",
              borderRadius: "8px",
              padding: "16px",
              display: "grid",
              gap: "8px",
            }}
          >
            <Text weight="plus">{selectedPromotion.title}</Text>
            <Text size="small" className="text-ui-fg-muted">
              {t("homepageBanners.code")}:{" "}
              {selectedPromotion.code ?? t("homepageBanners.noCode")} |{" "}
              {t("homepageBanners.status")}:{" "}
              {selectedPromotion.status ?? t("homepageBanners.unknownStatus")} |{" "}
              {t("homepageBanners.discount")}:{" "}
              {selectedPromotion.badge_label ??
                t("homepageBanners.notConfigured")}
            </Text>
            <Text size="small" className="text-ui-fg-muted">
              {selectedPromotion.description ?? t("homepageBanners.noDescription")}
            </Text>
            <Text size="small" className="text-ui-fg-muted">
              {t("homepageBanners.activeWindow")}:{" "}
              {formatDate(
                selectedPromotion.campaign?.starts_at,
                t("homepageBanners.noDate"),
                t("homepageBanners.invalidDate")
              )}{" "}
              {t("homepageBanners.to")}{" "}
              {formatDate(
                selectedPromotion.campaign?.ends_at,
                t("homepageBanners.noDate"),
                t("homepageBanners.invalidDate")
              )}
            </Text>
            <Text size="small" className="text-ui-fg-muted">
              {t("homepageBanners.usage")}: {selectedPromotion.used ?? 0}
              {selectedPromotion.limit != null
                ? ` / ${selectedPromotion.limit}`
                : ` / ${t("homepageBanners.unlimited")}`}
            </Text>
          </div>
        )}

        <div style={gridStyle}>
          <label style={fieldStyle}>
            <Text size="small" weight="plus">
              {t("homepageBanners.desktopImageUrl")}
            </Text>
            <input
              required
              value={form.image_url}
              onChange={(event) => updateForm("image_url", event.target.value)}
              style={inputStyle}
            />
            <input
              type="file"
              accept="image/*"
              onChange={(event) =>
                uploadFile(event.target.files?.[0], "image_url")
              }
            />
          </label>

          <label style={fieldStyle}>
            <Text size="small" weight="plus">
              {t("homepageBanners.mobileImageUrl")}
            </Text>
            <input
              value={form.mobile_image_url}
              onChange={(event) =>
                updateForm("mobile_image_url", event.target.value)
              }
              style={inputStyle}
            />
            <input
              type="file"
              accept="image/*"
              onChange={(event) =>
                uploadFile(event.target.files?.[0], "mobile_image_url")
              }
            />
          </label>
        </div>

        {uploadingField && (
          <Text size="small" className="text-ui-fg-muted">
            {t("homepageBanners.uploading", {
              type:
                uploadingField === "image_url"
                  ? t("homepageBanners.desktop")
                  : t("homepageBanners.mobile"),
            })}
          </Text>
        )}

        <div style={gridStyle}>
          <label style={fieldStyle}>
            <Text size="small" weight="plus">
              {t("homepageBanners.ctaUrlOverride")}
            </Text>
            <input
              placeholder={t("homepageBanners.ctaPlaceholder")}
              value={form.href}
              onChange={(event) => updateForm("href", event.target.value)}
              style={inputStyle}
            />
          </label>

          <label style={fieldStyle}>
            <Text size="small" weight="plus">
              {t("homepageBanners.altTextOverride")}
            </Text>
            <input
              placeholder={
                selectedPromotion?.title ??
                t("homepageBanners.promotionTitlePlaceholder")
              }
              value={form.alt}
              onChange={(event) => updateForm("alt", event.target.value)}
              style={inputStyle}
            />
          </label>
        </div>

        <div style={gridStyle}>
          <label style={fieldStyle}>
            <Text size="small" weight="plus">
              {t("homepageBanners.position")}
            </Text>
            <input
              type="number"
              value={form.position}
              onChange={(event) => updateForm("position", event.target.value)}
              style={inputStyle}
            />
          </label>

          <label style={{ display: "flex", gap: "8px", alignItems: "end" }}>
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(event) => updateForm("enabled", event.target.checked)}
            />
            <Text size="small" weight="plus">
              {t("homepageBanners.enabled")}
            </Text>
          </label>
        </div>

        {form.image_url && (
          <img
            src={form.image_url}
            alt={
              form.alt ||
              selectedPromotion?.title ||
              t("homepageBanners.bannerPreviewAlt")
            }
            style={{
              width: "100%",
              maxHeight: "220px",
              objectFit: "cover",
              borderRadius: "8px",
              backgroundColor: "#f3f4f6",
            }}
          />
        )}

        <div style={{ display: "flex", gap: "8px" }}>
          <Button type="submit" disabled={saving || Boolean(uploadingField)}>
            {saving
              ? t("homepageBanners.saving")
              : editingId
                ? t("homepageBanners.updateButton")
                : t("homepageBanners.createButton")}
          </Button>
          {editingId && (
            <Button type="button" variant="secondary" onClick={resetForm}>
              {t("homepageBanners.cancel")}
            </Button>
          )}
        </div>
      </form>

      <div style={{ display: "grid", gap: "12px" }}>
        <Heading level="h2">{t("homepageBanners.existingTitle")}</Heading>
        {loading ? (
          <Text className="text-ui-fg-muted">
            {t("homepageBanners.loading")}
          </Text>
        ) : sortedBanners.length === 0 ? (
          <Text className="text-ui-fg-muted">{t("homepageBanners.empty")}</Text>
        ) : (
          sortedBanners.map((banner) => (
            <div
              key={banner.id}
              style={{
                display: "grid",
                gridTemplateColumns: "96px 1fr auto",
                gap: "16px",
                alignItems: "center",
                border: "1px solid var(--border-base, #e5e7eb)",
                borderRadius: "8px",
                padding: "12px",
              }}
            >
              <img
                src={banner.image_url}
                alt={
                  banner.alt ??
                  banner.promotion?.title ??
                  t("homepageBanners.promotionBannerAlt")
                }
                style={{
                  width: "96px",
                  height: "54px",
                  objectFit: "cover",
                  borderRadius: "6px",
                  backgroundColor: "#f3f4f6",
                }}
              />
              <div>
                <Text weight="plus">
                  {banner.promotion?.title ?? banner.promotion_id}
                </Text>
                <Text size="small" className="text-ui-fg-muted">
                  {banner.promotion?.code ?? t("homepageBanners.noCode")} |{" "}
                  {t("homepageBanners.position")} {banner.position ?? 0} |{" "}
                  {banner.enabled === false
                    ? t("homepageBanners.disabledStatus")
                    : t("homepageBanners.enabledStatus")}
                </Text>
                <Text size="small" className="text-ui-fg-muted">
                  {banner.promotion?.badge_label ??
                    t("homepageBanners.noDiscountLabel")}{" "}
                  | {banner.href || t("homepageBanners.defaultCta")}
                </Text>
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => editBanner(banner)}
                >
                  {t("homepageBanners.edit")}
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  onClick={() => deleteBanner(banner)}
                >
                  {t("homepageBanners.delete")}
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "homepageBanners.sidebar",
  translationNs: "translation",
})

export default HomepageBannersPage
