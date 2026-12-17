#!/usr/bin/env bash
# Swap de 2 GB aplicado en el VPS el 2026-12-17 (con confirmación del propietario).
set -euo pipefail
cp -a /etc/fstab "/etc/fstab.bak-$(date +%Y%m%d)"
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo "/swapfile none swap sw 0 0" >> /etc/fstab
echo "vm.swappiness=10" > /etc/sysctl.d/99-rosapastell-swap.conf && sysctl -p /etc/sysctl.d/99-rosapastell-swap.conf
