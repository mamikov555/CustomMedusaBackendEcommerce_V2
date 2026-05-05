import { medusaIntegrationTestRunner } from "@medusajs/test-utils"

jest.setTimeout(60 * 1000)

medusaIntegrationTestRunner({
  inApp: true,
  env: {},
  testSuite: ({ api }) => {
    describe("Custom Store routes", () => {
      it("returns an empty suggestions response for short queries", async () => {
        const response = await api.get("/store/search/suggestions?q=a")

        expect(response.status).toEqual(200)
        expect(response.data).toMatchObject({
          query: "a",
          products: [],
          categories: [],
          collections: [],
          source: "empty",
        })
      })

      it("returns active promotions in a storefront-safe shape", async () => {
        const response = await api.get("/store/promotions/active")

        expect(response.status).toEqual(200)
        expect(response.data).toHaveProperty("promotions")
        expect(response.data).toHaveProperty("count")
        expect(response.data).toHaveProperty("limit")
        expect(response.data).toHaveProperty("offset")
        expect(Array.isArray(response.data.promotions)).toBe(true)
      })

      it("returns stable delivery office helper response", async () => {
        const response = await api.get("/store/delivery/offices?provider=econt")

        expect(response.status).toEqual(200)
        expect(response.data).toMatchObject({
          provider: "econt",
          offices: [],
        })
        expect(typeof response.data.available).toBe("boolean")
      })

      it("validates delivery quote provider", async () => {
        await expect(api.post("/store/delivery/quote", {})).rejects.toMatchObject({
          response: {
            status: 400,
          },
        })
      })

      it("returns empty prices for empty batch pricing input", async () => {
        const response = await api.post("/store/products/prices", { ids: [] })

        expect(response.status).toEqual(200)
        expect(response.data).toEqual({ prices: {} })
      })

      it("requires order email for tracking lookup", async () => {
        await expect(
          api.get("/store/orders/order_123/tracking")
        ).rejects.toMatchObject({
          response: {
            status: 401,
          },
        })
      })
    })
  },
})

