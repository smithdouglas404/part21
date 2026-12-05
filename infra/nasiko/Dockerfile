# Nasiko server (open-source control plane) built for Railway.
#
# Nasiko publishes no server image, and its own server/Dockerfile uses BuildKit
# cache mounts that Railway's builder rejects. This file builds the same
# binary from a pinned upstream commit without cache mounts.
# Upstream: https://github.com/Nasiko-Labs/nasiko (Apache-2.0)
ARG NASIKO_REF=983e2188a75e8e6e20d113b4e02f06aba8421801

FROM debian:trixie-slim AS source
ARG NASIKO_REF
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN git init /src && cd /src \
    && git remote add origin https://github.com/Nasiko-Labs/nasiko \
    && git fetch --depth 1 origin "$NASIKO_REF" \
    && git checkout FETCH_HEAD

# Web UI bundle, embedded into the server binary at compile time.
FROM node:24-slim AS ui
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /ui
COPY --from=source /src/ui/ ./
RUN pnpm install --frozen-lockfile && node scripts/app.ts build oss

FROM rust:latest AS builder
RUN apt-get update && apt-get install -y --no-install-recommends protobuf-compiler libprotobuf-dev \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY --from=source /src/ ./
COPY --from=ui /ui/oss/app/dist ./ui/oss/app/dist
# Limit parallel jobs to keep peak build memory within the builder's limits.
ENV CARGO_BUILD_JOBS=4
RUN cargo build --release -p nasiko-server && cp target/release/nasiko-server /nasiko-server

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=builder /nasiko-server /usr/local/bin/nasiko-server
EXPOSE 8080
ENTRYPOINT ["nasiko-server"]
