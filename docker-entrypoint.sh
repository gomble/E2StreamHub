#!/bin/sh
# Starts the app as the unprivileged "node" user.
#
# The container starts as root for one reason: a data volume created by an
# earlier version of the image belongs to root, and the app must still be able
# to save its settings there. So ownership is fixed first, then root is dropped.
#
# When the container is started with an explicit user (docker run --user,
# "user:" in compose), there is nothing to drop and the volume must already be
# writable for that user.
set -e

if [ "$(id -u)" = "0" ]; then
  chown -R node:node /app/data /app/hls-sessions
  exec su-exec node "$@"
fi

exec "$@"
