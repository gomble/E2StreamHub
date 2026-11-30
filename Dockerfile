FROM node:24-alpine

# ffmpeg  — extracts and re-encodes the video streams
# su-exec — lets the entrypoint drop from root to the unprivileged "node" user
RUN apk add --no-cache ffmpeg su-exec

WORKDIR /app

# Install dependencies first (better layer caching). "npm ci" installs exactly
# what package-lock.json records, so two builds of the same commit are identical.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy source
COPY src/ ./src/

# Download client-side player libraries to serve locally
RUN wget -q --tries=3 --timeout=30 -O src/public/js/mpegts.js \
    https://cdn.jsdelivr.net/npm/mpegts.js@1.7.3/dist/mpegts.js && \
    echo "mpegts.js downloaded: $(wc -c < src/public/js/mpegts.js) bytes"
RUN wget -q --tries=3 --timeout=30 -O src/public/js/hls.min.js \
    https://cdn.jsdelivr.net/npm/hls.js@1.5.18/dist/hls.min.js && \
    echo "hls.min.js downloaded: $(wc -c < src/public/js/hls.min.js) bytes"
RUN wget -q --tries=3 --timeout=30 -O src/public/js/sortable.min.js \
    https://cdn.jsdelivr.net/npm/sortablejs@1.15.6/Sortable.min.js && \
    echo "sortable.min.js downloaded: $(wc -c < src/public/js/sortable.min.js) bytes"
RUN wget -q --tries=3 --timeout=30 -O src/public/js/xterm.js \
    https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/lib/xterm.js && \
    echo "xterm.js downloaded: $(wc -c < src/public/js/xterm.js) bytes"
RUN wget -q --tries=3 --timeout=30 -O src/public/css/xterm.css \
    https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/css/xterm.css && \
    echo "xterm.css downloaded: $(wc -c < src/public/css/xterm.css) bytes"
RUN wget -q --tries=3 --timeout=30 -O src/public/js/xterm-addon-fit.js \
    https://cdn.jsdelivr.net/npm/@xterm/addon-fit@0.10.0/lib/addon-fit.js && \
    echo "xterm-addon-fit.js downloaded: $(wc -c < src/public/js/xterm-addon-fit.js) bytes"

# The only two places the app writes to: saved settings and HLS segments.
RUN mkdir -p /app/data /app/hls-sessions && chown node:node /app/data /app/hls-sessions

COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod 755 /usr/local/bin/docker-entrypoint.sh

EXPOSE 2000

# Liveness only: answers as long as the server process handles requests,
# whether or not the receiver is reachable.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -q -O /dev/null "http://127.0.0.1:${PORT:-2000}/healthz" || exit 1

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "src/server.js"]
