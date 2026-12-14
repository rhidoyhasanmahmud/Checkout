export PATH := $(CURDIR)/node_modules/.bin:$(PATH)
.PHONY: relay-test install zk-build contracts web-assets test benchmark benchmark-paired deploy-all update-envs slither aderyn

install:
	git submodule update --init --depth 1
	npm ci --ignore-scripts
	npm ci --prefix frontend --legacy-peer-deps --ignore-scripts
	python3 script/dependencies.py

zk-build:
	bash zk/build.sh

contracts:
	forge build

web-assets: contracts
	node script/frontend-assets.mjs

test: web-assets
	forge test
	cd email_recovery && forge test
	node --test test/protocol.test.mjs
	python3 -m unittest discover -s evaluation
	node evaluation/performance/local.mjs
	cd frontend && node_modules/.bin/tsc --noEmit

relay-test: web-assets
	npm --prefix frontend run build
	node evaluation/security/relay.mjs

benchmark: contracts
	node evaluation/performance/local.mjs --benchmark
	python3 evaluation/analyze.py performance evaluation/private/local.json
	python3 evaluation/report.py --anvil evaluation/private/local.json

benchmark-paired: contracts
	node evaluation/performance/local.mjs --paired
	python3 evaluation/report.py --paired evaluation/private/paired.json

deploy-all: web-assets
	@test -n "$(ACCOUNT)" || { echo "Set ACCOUNT to a local Foundry test keystore name"; exit 1; }
	sha256sum -c zk/build/SHA256SUMS
	forge script script/DeployAll.s.sol:DeployAll --rpc-url "$$ARBITRUM_SEPOLIA_RPC_URL" --account "$(ACCOUNT)" --broadcast

update-envs:
	bash script/update-envs.sh

slither:
	slither . --config-file ./slither.config.json
	cd email_recovery && slither . --config-file ./slither.config.json

aderyn:
	aderyn .
	cd email_recovery && aderyn .
