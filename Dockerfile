# The online server together with the web client and the official website. Build from the project folder: docker build -t yek-arena .
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/engine/package.json packages/engine/
COPY packages/net/package.json packages/net/
COPY apps/client/package.json apps/client/
COPY apps/server/package.json apps/server/
COPY apps/lan-host/package.json apps/lan-host/
COPY apps/mobile/package.json apps/mobile/
COPY apps/desktop/package.json apps/desktop/
COPY apps/site/package.json apps/site/
COPY scripts/release/package.json scripts/release/
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY packages packages
COPY apps/client apps/client
COPY apps/server apps/server
COPY apps/site apps/site
COPY scripts/release scripts/release
COPY CHANGELOG.md README.md ./
# Optional build-time overrides for the website (apps/site/build.ts lets SITE_* environment values win over
# site.config.json): docker build --build-arg SITE_URL=https://example.com --build-arg SITE_REPOSITORY=owner/name .
# Declared here, just before the build, so changing them does not bust the npm ci cache above. An unset or
# empty argument is removed from the build environment below, so the defaults in site.config.json apply.
ARG SITE_URL=""
ARG SITE_REPOSITORY=""
RUN if [ -z "$SITE_URL" ]; then unset SITE_URL; fi \
 && if [ -z "$SITE_REPOSITORY" ]; then unset SITE_REPOSITORY; fi \
 && npm run build -w @yek/client && npm run build -w @yek/server && npm run build -w @yek/site

# The server is one bundled file, so the final image needs no node_modules.
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080 STATIC_DIR=/app/web SITE_DIR=/app/site PUBLIC_URL=
COPY --from=build /app/apps/server/dist/server.js server/dist/server.js
COPY --from=build /app/apps/server/migrations server/migrations
COPY --from=build /app/apps/client/dist web
COPY --from=build /app/apps/site/dist site
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=4s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server/dist/server.js"]
