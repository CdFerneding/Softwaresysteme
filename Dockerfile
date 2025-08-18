# ---------- Stage 1: build frontend (TS + assets) ----------
FROM node:alpine AS web
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig*.json ./
COPY src ./src

# builds to dest/static/js (must produce app.js)
RUN npm run build:client
RUN npm run build:assets

# ---------- Stage 2: build Rust backend ----------
# backend stage (root layout)
FROM rust:alpine AS backend
WORKDIR /build
ENV CARGO_TARGET_DIR=/build/target

RUN apk add --no-cache musl-dev build-base pkgconfig

COPY server/Cargo.toml server/Cargo.lock ./server/

RUN mkdir -p server/src \
    && echo 'fn main(){println!("dummy");}' > server/src/main.rs \
    && cargo build --release --manifest-path server/Cargo.toml \
    && rm -rf server/src

COPY server/src ./server/src
RUN cargo build --release --manifest-path server/Cargo.toml

# ---------- Stage 3: ultra-minimal runtime ----------
FROM gcr.io/distroless/cc-debian12:nonroot
WORKDIR /app

COPY --from=backend /build/target/release/canvas-server /usr/local/bin/server
# static assets from web stage
COPY --from=web /app/dest/static ./dest/static

ENV STATIC_DIR=/app/dest/static
ENV RUST_LOG=info
EXPOSE 4200
USER nonroot

# Start the Rust server (distroless has no shell or node)
ENTRYPOINT ["/usr/local/bin/server"]
