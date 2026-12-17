FROM node:24-alpine AS build
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY client ./client
COPY shared ./shared
COPY scripts ./scripts
RUN npm run build

FROM node:24-alpine
WORKDIR /srv/app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4310 DATA_DIR=/var/lib/rms
RUN mkdir -p /var/lib/rms && chown node:node /var/lib/rms
COPY --from=build /build/client/index.html /build/client/app.js /build/client/app.css /build/client/mark.svg ./client/
COPY shared/domain.mjs shared/attributes.mjs shared/projects.mjs shared/reports.mjs ./shared/
COPY server ./server
COPY THIRD-PARTY.md ./
USER node
EXPOSE 4310
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4310/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
ENTRYPOINT ["node","server/cli.mjs"]
CMD ["serve"]
