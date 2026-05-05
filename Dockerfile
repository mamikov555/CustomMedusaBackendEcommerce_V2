FROM node:20-alpine AS builder

WORKDIR /app

RUN apk add --no-cache python3 make g++ libc6-compat

COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn ./.yarn
COPY . .

RUN corepack enable && yarn install --immutable
RUN yarn build

FROM node:20-alpine AS runner

WORKDIR /app

RUN apk add --no-cache postgresql-client

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=9000

COPY --from=builder /app/node_modules /app/node_modules
COPY --from=builder /app/.medusa/server /app/.medusa/server
COPY railway-entrypoint.sh /usr/local/bin/railway-entrypoint.sh

RUN chmod +x /usr/local/bin/railway-entrypoint.sh

WORKDIR /app/.medusa/server

EXPOSE 9000

ENTRYPOINT ["railway-entrypoint.sh"]
CMD ["npx", "medusa", "start"]
