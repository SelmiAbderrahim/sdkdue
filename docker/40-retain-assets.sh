#!/bin/sh
set -eu
# Content hashes make copies immutable. The named volume survives image swaps,
# including rollback; never remove assets that an open tab may still request.
mkdir -p /var/cache/sdkdue/assets
cp -n /usr/share/nginx/html/assets/* /var/cache/sdkdue/assets/
