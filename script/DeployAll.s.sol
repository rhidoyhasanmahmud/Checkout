// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {Registry} from "src/Registry.sol";
import {Groth16Verifier} from "src/verifier.sol";
import {EmailDomainVerifier} from "email_recovery/src/vlayer/EmailProofVerifier.sol";
import {EmailDomainProver} from "email_recovery/src/vlayer/EmailDomainProver.sol";
import {MockUSDC} from "test/mocks/MockUSDC.sol";

contract DeployAll is Script {
    function run() external {
        require(block.chainid == 421614, "research deployment requires Arbitrum Sepolia");
        vm.startBroadcast();
        EmailDomainProver prover = new EmailDomainProver();
        EmailDomainVerifier email = new EmailDomainVerifier(address(prover));
        require(address(email.verifier()).code.length != 0, "missing vlayer router");
        Groth16Verifier verifier = new Groth16Verifier();
        MockUSDC token = new MockUSDC();
        Registry registry = new Registry(address(verifier), address(email), address(token));
        vm.stopBroadcast();

        string memory path = string.concat(vm.projectRoot(), "/addresses.txt");
        vm.writeFile(path, "");
        vm.writeLine(path, string.concat("EMAIL_DOMAIN_PROVER=", vm.toString(address(prover))));
        vm.writeLine(path, string.concat("EMAIL_DOMAIN_VERIFIER=", vm.toString(address(email))));
        vm.writeLine(path, string.concat("GROTH16_VERIFIER=", vm.toString(address(verifier))));
        vm.writeLine(path, string.concat("MOCK_USDC=", vm.toString(address(token))));
        vm.writeLine(path, string.concat("REGISTRY=", vm.toString(address(registry))));
        vm.writeLine(path, string.concat("DELEGATION=", vm.toString(registry.delegation())));
    }
}
