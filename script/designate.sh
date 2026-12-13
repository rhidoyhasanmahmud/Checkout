#!/usr/bin/env bash
# Use only a local encrypted Foundry test keystore. No wallet key is sent to Next.js.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PWD/node_modules/.bin:$PATH"
account=${1:?Specify a local test keystore name}
action=${2:?Specify enable or revoke}
rpc=${ARBITRUM_SEPOLIA_RPC_URL:?Set ARBITRUM_SEPOLIA_RPC_URL}
registry=${NEXT_PUBLIC_REGISTRY_ADDRESS:?Set NEXT_PUBLIC_REGISTRY_ADDRESS}
expected=${NEXT_PUBLIC_DELEGATION_ADDRESS:?Set NEXT_PUBLIC_DELEGATION_ADDRESS}
[[ "$(cast chain-id --rpc-url "$rpc")" = 421614 ]] || { echo "Wrong network"; exit 1; }
wallet=$(cast wallet address --account "$account")
delegate=$(cast call "$registry" 'delegation()(address)' --rpc-url "$rpc")
[[ "${delegate,,}" = "${expected,,}" && "$(cast code "$delegate" --rpc-url "$rpc")" != 0x ]] || exit 1
case "$action" in
  enable) target=$delegate; code="0xef0100${delegate:2}" ;;
  revoke)
    [[ "$(cast call "$registry" 'paused(address)(bool)' "$wallet" --rpc-url "$rpc")" = true ]] ||
      echo "Warning: pause to invalidate pending proofs before enabling again."
    target=0x0000000000000000000000000000000000000000; code=0x ;;
  *) echo "Choose enable or revoke"; exit 1 ;;
esac
echo "Arbitrum Sepolia test wallet $wallet, action $action, designation $target"
read -r -p "Type the test wallet address to submit this transaction: " confirmed
[[ "${confirmed,,}" = "${wallet,,}" ]] || exit 1
cast send "$wallet" --auth "$target" --account "$account" --rpc-url "$rpc" --gas-limit 150000
actual=$(cast code "$wallet" --rpc-url "$rpc")
[[ "${actual,,}" = "${code,,}" ]] || { echo "Designation did not match"; exit 1; }
