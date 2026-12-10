FROM oven/bun:1.4.5 AS build
WORKDIR /app
COPY web/package.json web/bun.lock ./web/
RUN cd web && bun install --frozen-lockfile
COPY assets/openprism.png ./assets/
COPY web/ ./web/
RUN cd web && bun run build:database

FROM oven/bun:1.4.5-slim
WORKDIR /app/web
COPY --from=build /app/web/dist ./dist
COPY web/server ./server
COPY web/src/example.ts web/src/sample.ts ./src/
RUN mkdir /demo-data && chown bun:bun /demo-data
USER bun
ENV DEMO_HOST=0.0.0.0 DEMO_SQLITE_FILE=/demo-data/demo.sqlite
EXPOSE 8080
CMD ["bun", "server/index.ts"]
