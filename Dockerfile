# MITRA DRISHTI — Deep Learning Retinal Inference & Clinical Backend Service
# Containerized Deployment Blueprint for Render, Railway, AWS ECS, GCP Cloud Run, or Self-Hosted Docker

FROM python:3.11-slim

# Avoid prompts during apt installs
ENV DEBIAN_FRONTEND=noninteractive
ENV PYTHONUNBUFFERED=1
ENV TF_CPP_MIN_LOG_LEVEL=3
ENV TF_ENABLE_ONEDNN_OPTS=0
ENV KERAS_HOME=/app/.keras
ENV NODE_ENV=production
ENV PORT=3000

# Install Node.js 20 and system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    ca-certificates \
    gnupg \
    build-essential \
    libgl1 \
    libglib2.0-0 \
    && mkdir -p /etc/apt/keyrings \
    && curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg \
    && echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_20.x nodistro main" > /etc/apt/sources.list.d/nodesource.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends nodejs \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy dependency specifications first for Docker layer caching
COPY package.json package-lock.json ./
COPY requirements.txt ./

# Install Python ML dependencies
RUN pip install --no-cache-dir -r requirements.txt

# Install Node.js dependencies
RUN npm ci

# Copy project files and models
COPY . .

# Build Vite frontend bundle
RUN npm run build

# Ensure data directory exists and has correct permissions
RUN mkdir -p /app/data /app/.keras

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
  CMD curl -f http://localhost:${PORT}/api/health || exit 1

EXPOSE 3000

# Start production server and resident Python inference daemon
CMD ["npm", "start"]
