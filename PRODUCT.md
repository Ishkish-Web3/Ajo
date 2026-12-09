# Ajo: product notes

## Who it is for

Nigerians who already save in ajo/esusu circles through WhatsApp groups and a trusted organiser, and who
have lost money when that organiser disappeared or a member stopped paying.

## What is different

| Problem in a traditional ajo | What Ajo does |
| --- | --- |
| The organiser holds everyone's cash | Funds sit in a contract. Nobody can hold or redirect them. |
| A member stops paying after receiving the pot | Security deposit covers missed rounds. A second miss removes their turn. |
| Arguments over who goes first | Order is drawn at random when the circle fills and cannot change. |
| No record of who paid | Every contribution and payout is on a shared record. |
| Trust is personal | A trust score builds from on-time behaviour across circles. |

## Design decisions

- **Naira first.** Amounts are shown in naira everywhere. The demo token is shown 1:1.
- **No crypto vocabulary.** Words are "contribute", "payout", "circle". No wallets, gas or seed phrases in the UI.
- **Phone-number sign-in.** The expected production path is an embedded smart wallet created from a phone number.
- **Always honest about the demo.** A banner and wallet copy say test funds. Nothing asks for real money.
- **Mobile first, light on data.** One small JS/CSS bundle, no framework, installable, works offline.

## Screens

Splash, 3-slide onboarding, sign-up (phone or email), code verification, name, Home, Circles (active,
completed, join by code), Create a circle, Circle details (countdown, payout order, safety), Confirm
contribution, Payout received, Activity feed (filters), Wallet (demo funds), Profile (trust score, history),
settings (light, dark, system theme), demo tools.

## Roadmap

1. Compile and test the contracts, deploy to Base Sepolia, build the EVM adapter.
2. Keeper bot for `settle()`. Verifiable randomness for the draw.
3. Real sign-in (SMS OTP provider) and smart wallets with gas sponsorship.
4. Pilot with a few real circles on testnet, then a capped pilot with a stablecoin.
5. Naira on/off ramps through a licensed partner. Yield on idle pot funds.
6. Trust score on-chain so it follows the member between circles.

## Risks to plan for

- **Regulation.** Check CBN and SEC rules, and whether holding user funds needs a licence, before any real money.
- **Smart contract bugs.** Independent audit before mainnet, and a cap on circle size and pot value at launch.
- **Stablecoin to naira.** Users need a trusted way in and out of naira. This is the hardest product problem.
- **Randomness.** The draw in the first contract uses block data. Use Chainlink VRF for real money.
- **Keeper dependence.** If nobody calls `settle()`, rounds stall. Anyone can call it, and a bot should.
