# Ajo

A savings-circle (ajo/esusu) app for Nigerians: save with people you trust and get paid on your turn.
This build is a **demo on test funds**. It never asks for real money or bank details.

```
ajo-app/
  index.html            the app (no build step)
  css/ js/ assets/      screens, styling, demo engine, icons
  sw.js manifest...     installable, works offline once loaded
  tests/                engine tests (Node)
  contracts/            Solidity: MockNaira, AjoCircle, AjoFactory + Foundry tests
  scripts/              build-preview.py (single-file build)
  docs/                 PRODUCT.md (design decisions, roadmap, risks)
```

## Run it

Open `index.html` in a browser, or serve the folder:

```
python3 -m http.server 8080      # then visit http://localhost:8080
```

Sign-in is simulated: any Nigerian mobile number, and any 6-digit code (or tap "Fill 123456").
Everything is saved in your browser's local storage.

## Try a full savings round in two minutes

1. Open **Wallet** and tap **Add demo funds**.
2. Open **Home**, tap **Start a circle**, and choose **Quick demo** (a round every 2 minutes).
3. On the circle screen tap **Demo: a friend joins** until the seats fill. The payout order is drawn.
4. Tap **Contribute**, then open the demo tools (the green "Demo mode" banner) and choose **Friends contribute now**.
5. The round settles, the pot is paid, and if it is your turn you get the payout screen.
6. Use **Skip to the next round** to see what happens when someone does not pay: their deposit covers it,
   and a second miss marks them as defaulted.

The pre-filled sample circles (Family Ajo, Weekend Flex, Rent Helper, ...) let you explore without setting anything up.
Try the invite code `DEMO2026` on the Circles tab to join a circle that is still filling.

## The rules (same in the demo engine and the contract)

- `N` members each pay a fixed amount every round. One member takes the whole pot each round.
- The payout order is drawn at random when the last seat fills, and cannot change after.
- Every member locks a **security deposit** (one contribution) on joining.
- A missed payment is covered from the deposit. When the deposit cannot cover a round the member is
  **defaulted** and loses their payout turn.
- When the last round settles, remaining deposits are returned.
- A member's **trust score** starts at 60, rises with on-time contributions and falls with late or missed ones.

## Tests

```
node --test tests/engine.test.js          # 18 tests of the engine rules
```

Contracts (needs Foundry, https://book.getfoundry.sh):

```
cd contracts
forge install foundry-rs/forge-std --no-commit
forge test -vv
```

> **The contracts have not been compiled or run yet.** They were written alongside the engine to
> mirror its rules and the Foundry tests are written to check the same behaviour, but no Solidity
> compiler was available where this was built. Run `forge test` first and fix anything it finds.
> They have not been audited and must not hold real money.

## Deploy to a testnet

```
forge script script/Deploy.s.sol --rpc-url $BASE_SEPOLIA_RPC --broadcast --private-key $DEPLOYER_KEY
```

Prints the `MockNaira` and `AjoFactory` addresses. The web app does not talk to the chain yet: it
runs on the in-browser engine through the adapter in `js/chain.js`, which lists exactly which contract
call replaces each engine method.

## Going from demo to real

Config, not rewrites: change `js/config.js` (network, token, rate) and implement the chain adapter.

1. Write the EVM adapter against `js/chain.js` (viem or ethers). Method map is in the file header.
2. Use a smart-wallet provider (Privy, Web3Auth, ZeroDev) with a paymaster so people sign in with a phone
   number and never hold gas tokens or see a seed phrase.
3. Run a keeper (a small script on a schedule) that calls `settle()` when a round ends.
4. Replace the block-hash shuffle in `AjoCircle._start` with Chainlink VRF.
5. Swap `MockNaira` for a real stablecoin and set `ngnPerUnit` to the live rate.
6. Get an independent audit. Get legal advice on CBN and SEC rules before handling real money.
