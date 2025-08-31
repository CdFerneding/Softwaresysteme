# ---------- Stage 1: build frontend (TS + assets) ----------
FROM node:20-alpine AS web
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig*.json ./
COPY src ./src
RUN npm run build:client
RUN npm run build:assets

# ---------- Stage 2: build Rust backend (real build, no dummy) ----------
FROM rust:1.80-alpine AS backend
WORKDIR /build
ENV CARGO_TARGET_DIR=/build/target
RUN apk add --no-cache musl-dev build-base pkgconfig

# If you keep edition = "2024" in server/Cargo.toml, you MUST use nightly:
RUN rustup toolchain install nightly && rustup default nightly

# Copy the entire server crate and build it (no dummy, no fetch)
COPY server/ ./server/
RUN cargo build --release --manifest-path ./server/Cargo.toml \
 && ls -l /build/target/release  # sanity: show the real binary

# ---------- Stage 3: ultra-minimal runtime ----------
FROM gcr.io/distroless/cc-debian12:nonroot
WORKDIR /app
# Your crate name is "canvas-server" -> binary path below:
COPY --from=backend /build/target/release/canvas-server /usr/local/bin/server
COPY --from=web /app/dest/static ./dest/static
ENV STATIC_DIR=/app/dest/static
ENV RUST_LOG=info
EXPOSE 4200
USER nonroot
ENTRYPOINT ["/usr/local/bin/server"]
