# Multi-stage build: compile the React UI, then run the backend that serves it.
# Note: the backend launches k6 as a child process, so the k6 binary must be
# available in the runtime image (see the commented install step below).

FROM node:22-alpine AS frontend-build
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    UI_API_PORT=4000
WORKDIR /app

# Optional: install k6 in the image if the runner needs it inside the container.
# RUN apk add --no-cache k6

COPY package*.json ./
RUN npm ci --omit=dev

COPY backend/ ./backend/
COPY load-testing/ ./load-testing/
COPY --from=frontend-build /app/frontend/dist ./frontend/dist

RUN addgroup -S app && adduser -S app -G app \
    && mkdir -p /app/load-testing/reports /app/load-testing/data \
    && chown -R app:app /app/load-testing/reports /app/load-testing/data
USER app

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://localhost:${UI_API_PORT}/api/does-not-exist >/dev/null 2>&1 || exit 1

CMD ["node", "backend/index.js"]
