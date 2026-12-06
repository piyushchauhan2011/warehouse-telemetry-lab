FROM node:24-bookworm-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY vite.config.ts tsconfig.json index.html ./
COPY src/ ./src/
ARG VITE_RUSTRAK_DSN
ARG VITE_WMS_RELEASE=wms@local
ENV VITE_RUSTRAK_DSN=${VITE_RUSTRAK_DSN} \
    VITE_WMS_RELEASE=${VITE_WMS_RELEASE}
RUN npm run build && npm run maps:inject

FROM scratch AS artifacts
COPY --from=builder /app/dist/ /
