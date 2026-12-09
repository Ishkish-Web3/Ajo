// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {MockNaira} from "../src/MockNaira.sol";
import {AjoFactory} from "../src/AjoFactory.sol";
import {IERC20} from "../src/IERC20.sol";

/// Deploys the demo token and the factory to a testnet (for example Base Sepolia).
///
///   forge script script/Deploy.s.sol --rpc-url $BASE_SEPOLIA_RPC --broadcast --private-key $DEPLOYER_KEY
///
/// Then copy the printed addresses into js/config.js once a chain adapter exists.
contract Deploy is Script {
    function run() external {
        vm.startBroadcast();
        MockNaira token = new MockNaira();
        AjoFactory factory = new AjoFactory(IERC20(address(token)), 10_000);
        vm.stopBroadcast();

        console.log("MockNaira:", address(token));
        console.log("AjoFactory:", address(factory));
    }
}
