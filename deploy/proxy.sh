#!/bin/sh
# Starts nginx. Behind another proxy every visitor would come from that proxy's address and share one limit, so
# EDGE_ADDRESS (addresses or ranges, separated by spaces) and EDGE_HEADER say whom to ask for the real one.
# https://nginx.org/en/docs/http/ngx_http_realip_module.html
set -eu
{
  for address in ${EDGE_ADDRESS:-}; do echo "set_real_ip_from $address;"; done
  echo "real_ip_header ${EDGE_HEADER:-X-Forwarded-For};"
  echo 'real_ip_recursive on;'
} > /tmp/edge.conf
exec nginx -e stderr -c /opt/s2mv/nginx.conf -g 'daemon off;'
