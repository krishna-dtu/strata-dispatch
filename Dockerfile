FROM node:24-bookworm-slim AS frontend
WORKDIR /app
COPY frontend/package*.json frontend/
RUN npm --prefix frontend ci
COPY frontend/ frontend/
COPY web/ web/
RUN npm --prefix frontend run build

FROM debian:bookworm-slim AS native
RUN apt-get update && apt-get install -y --no-install-recommends cmake g++ make \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY CMakeLists.txt ./
COPY third_party/sources.tar.gz third_party/
COPY src/ src/
RUN cmake -S . -B build -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=OFF \
    && cmake --build build --parallel 2

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir /data && chown 10001:10001 /data
WORKDIR /app
COPY --from=native /app/build/strata ./
COPY --from=frontend /app/web ./web
COPY third_party/licenses ./third_party/licenses
ENV PORT=8080 STRATA_BIND=0.0.0.0 STRATA_DB_PATH=/data/strata.db
USER 10001:10001
EXPOSE 8080
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
    CMD curl --fail --silent --max-time 4 "http://127.0.0.1:${PORT}/health" || exit 1
ENTRYPOINT ["/app/strata"]
