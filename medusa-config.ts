import { loadEnv, defineConfig } from '@medusajs/framework/utils'

loadEnv(process.env.NODE_ENV || 'development', process.cwd())

const isProduction = process.env.NODE_ENV === 'production'
const adminPort = Number(process.env.MEDUSA_ADMIN_PORT || 5173)
const databaseUrl = process.env.DATABASE_URL
const databaseSslMode = databaseUrl
  ? new URL(databaseUrl).searchParams.get("sslmode")
  : undefined
const enableDatabaseSSL =
  process.env.DATABASE_SSL === "true" ||
  databaseSslMode === "require" ||
  (isProduction && process.env.DATABASE_SSL !== "false")
const enableRedis = process.env.ENABLE_REDIS === "true" && !!process.env.REDIS_URL

/** File uploads — local provider stores files on disk and serves them at /static. */
const backendUrl = process.env.MEDUSA_BACKEND_URL || "http://localhost:9000"
const localUploadDir = process.env.FILE_UPLOAD_DIR || "static"
const enableS3FileStorage =
  process.env.FILE_STORAGE_PROVIDER === "s3" &&
  !!process.env.S3_FILE_URL &&
  !!process.env.S3_BUCKET &&
  !!process.env.S3_REGION

const fileProviders = enableS3FileStorage
  ? [
      {
        resolve: "@medusajs/medusa/file-s3",
        id: "s3",
        options: {
          file_url: process.env.S3_FILE_URL,
          access_key_id: process.env.S3_ACCESS_KEY_ID,
          secret_access_key: process.env.S3_SECRET_ACCESS_KEY,
          region: process.env.S3_REGION,
          bucket: process.env.S3_BUCKET,
          endpoint: process.env.S3_ENDPOINT,
          prefix: process.env.S3_PREFIX || "uploads/",
        },
      },
    ]
  : [
      {
        resolve: "@medusajs/medusa/file-local",
        id: "local",
        options: {
          upload_dir: localUploadDir,
          backend_url: `${backendUrl}/static`,
        },
      },
    ]

/** Stripe card payments — only register when a secret key is set (template stays runnable without Stripe). */
const stripeApiKey = process.env.STRIPE_API_KEY
const paymentModules = stripeApiKey
  ? [
      {
        resolve: "@medusajs/medusa/payment",
        options: {
          providers: [
            {
              resolve: "@medusajs/medusa/payment-stripe",
              id: "stripe",
              options: {
                apiKey: stripeApiKey,
                webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
              },
            },
          ],
        },
      },
    ]
  : []

const enableEcont =
  process.env.ENABLE_ECONT === "true" &&
  !!process.env.ECONT_USERNAME &&
  !!process.env.ECONT_PASSWORD
const enableSpeedy =
  process.env.ENABLE_SPEEDY === "true" &&
  !!process.env.SPEEDY_USERNAME &&
  !!process.env.SPEEDY_PASSWORD

const courierFulfillmentProviders = [
  {
    resolve: "@medusajs/medusa/fulfillment-manual",
    id: "manual",
  },
  ...(enableEcont
    ? [
        {
          resolve: "./src/modules/fulfillment-econt",
          id: "econt",
          options: {
            enabled: true,
            username: process.env.ECONT_USERNAME,
            password: process.env.ECONT_PASSWORD,
            api_url: process.env.ECONT_API_URL,
            demo: process.env.ECONT_DEMO !== "false",
          },
        },
      ]
    : []),
  ...(enableSpeedy
    ? [
        {
          resolve: "./src/modules/fulfillment-speedy",
          id: "speedy",
          options: {
            enabled: true,
            username: process.env.SPEEDY_USERNAME,
            password: process.env.SPEEDY_PASSWORD,
            api_url: process.env.SPEEDY_API_URL,
            demo: process.env.SPEEDY_DEMO !== "false",
          },
        },
      ]
    : []),
]

const fulfillmentModules =
  enableEcont || enableSpeedy
    ? [
        {
          resolve: "@medusajs/medusa/fulfillment",
          options: {
            providers: courierFulfillmentProviders,
          },
        },
      ]
    : []

module.exports = defineConfig({
  projectConfig: {
    databaseUrl,
    ...(enableRedis ? { redisUrl: process.env.REDIS_URL } : {}),
    // Neon requires SSL. DATABASE_SSL=true or sslmode=require enables SSL driver options.
    databaseDriverOptions: enableDatabaseSSL
      ? { connection: { ssl: { rejectUnauthorized: false } } }
      : { ssl: false },
    // Worker mode: "shared" for dev, "server" or "worker" in production
    workerMode: process.env.MEDUSA_WORKER_MODE as "shared" | "worker" | "server" || "shared",
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET || "supersecret",
      cookieSecret: process.env.COOKIE_SECRET || "supersecret",
      jwtExpiresIn: process.env.JWT_EXPIRES_IN || "1d",
    },
  },
  admin: {
    // Disable admin in worker instances to save resources
    disable: process.env.DISABLE_MEDUSA_ADMIN === "true",
    // Backend URL for the admin dashboard to send API requests to
    backendUrl: process.env.MEDUSA_BACKEND_URL,
    // Storefront URL used for shareable links (e.g. payment links)
    storefrontUrl: process.env.MEDUSA_STOREFRONT_URL,
    vite: () => ({
      server: {
        host: "0.0.0.0",
        allowedHosts: true,
        ...(!isProduction && {
          hmr: {
            port: 5173,
            clientPort: adminPort,
          },
        }),
      },
    }),
  },
  modules: [
    {
      resolve: "@medusajs/medusa/file",
      options: {
        providers: fileProviders,
      },
    },
    ...fulfillmentModules,
    ...paymentModules,
    // Redis-backed modules are opt-in. Keep disabled on low-cost Railway unless ENABLE_REDIS=true.
    ...(enableRedis
      ? [
          {
            resolve: "@medusajs/medusa/cache-redis",
            options: { redisUrl: process.env.REDIS_URL },
          },
          {
            resolve: "@medusajs/medusa/event-bus-redis",
            options: { redisUrl: process.env.REDIS_URL },
          },
          {
            resolve: "@medusajs/medusa/workflow-engine-redis",
            options: {
              redis: { url: process.env.REDIS_URL },
            },
          },
        ]
      : []),
    // Meilisearch — fast product search and faceted filtering
    ...(process.env.MEILISEARCH_HOST
      ? [
          {
            resolve: "./src/modules/meilisearch",
            options: {
              host: process.env.MEILISEARCH_HOST,
              apiKey: process.env.MEILISEARCH_API_KEY,
              publicHost: process.env.MEILISEARCH_PUBLIC_HOST || process.env.MEILISEARCH_HOST,
              productIndexName: process.env.MEILISEARCH_PRODUCT_INDEX_NAME || "products",
            },
          },
        ]
      : []),
    // Wishlist — customer favorites stored in the DB
    {
      resolve: "./src/modules/wishlist",
    },
    // Homepage banners — merchandising content for storefront hero/promo slots
    {
      resolve: "./src/modules/homepage-banner",
    },
    {
      resolve: "@medusajs/medusa/notification",
      options: {
        providers: [
          // Default local provider — logs to admin dashboard feed
          {
            resolve: "@medusajs/medusa/notification-local",
            id: "local",
            options: {
              name: "Local Notification Provider",
              channels: ["feed"],
            },
          },
          // Resend email provider — sends actual emails when RESEND_API_KEY is set
          ...(process.env.RESEND_API_KEY
            ? [
                {
                  resolve: "./src/modules/notification-resend",
                  id: "resend",
                  options: {
                    channels: ["email"],
                    api_key: process.env.RESEND_API_KEY,
                    from: process.env.RESEND_FROM || "onboarding@resend.dev",
                  },
                },
              ]
            : []),
        ],
      },
    },
  ],
})
