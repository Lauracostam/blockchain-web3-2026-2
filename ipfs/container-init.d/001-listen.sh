#!/bin/sh
# O processo escuta em 0.0.0.0 dentro do container para o mapeamento de porta funcionar.
# No computador, o Compose publica 5001 e 8080 apenas em 127.0.0.1.
set -eu
ipfs config Addresses.API /ip4/0.0.0.0/tcp/5001
ipfs config Addresses.Gateway /ip4/0.0.0.0/tcp/8080
ipfs config --json Gateway.HTTPHeaders '{"Access-Control-Allow-Origin":["*"],"Access-Control-Allow-Methods":["GET","HEAD","OPTIONS"],"Access-Control-Allow-Headers":["*"]}'
