# Build stage — install only production dependencies
FROM node:24-slim AS deps
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev

# Runtime stage — minimal image, non-root user
FROM node:24-slim AS runtime
WORKDIR /app

# Create a non-root user for security
RUN useradd -m -u 1001 appuser

# Copy deps and source
COPY --from=deps /app/node_modules ./node_modules
COPY src/ ./src/
COPY public/ ./public/
COPY package.json ./

# Data directory owned by appuser (SQLite database lives here)
RUN mkdir -p /app/data && chown -R appuser:appuser /app

USER appuser

EXPOSE 11470

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:${PORT:-11470}/health').then(r => r.ok ? process.exit(0) : process.exit(1)).catch(() => process.exit(1))"

CMD ["node", "--disable-warning=ExperimentalWarning", "src/index.js"]
