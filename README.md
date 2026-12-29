# NUMN ecosystem: wallet and payment code

The part of [numn.digitalbloomco.us](https://numn.digitalbloomco.us/ecosystem/) that touches your wallet, published so you can check it before you connect.

This is an independent community project by Khalid ([@khalidxpert](https://github.com/khalidxpert)). It is not an official Numen Network project.

## What the site can and cannot do

- **Signing in** asks for one message signature. The message names the site and works once. It moves no coins and gives no spending permission.
- **Tips, chat transfers and payments** are plain native NUMN transfers. Your wallet shows the receiver and amount, and nothing leaves until you approve.
- Tips and chat transfers go **straight from your wallet to the other person**. They never pass through us.
- The payment code never asks for a token approval, and there is no key on the server that can move coins.
- Blue ticks, post boosts, paid cards and paid shop plans are payments to the project's own wallet.
- We never ask for your seed phrase or private key.

## How a tip works

1. The page checks that your wallet is on Numen (chain 32026) and open on the account you signed in with. If not, it stops before anything is sent.
2. Your wallet asks you to approve a normal transfer to the author's address.
3. The page gives the server the transaction hash.
4. The server reads the transaction from `https://rpc.numen-network.org` and checks that it succeeded, went to the author, came from your signed-in wallet and has 6 confirmations.
5. The hash is stored under a unique key, so one transaction can count only once.

## Escrow for freelance orders

Status: written and tested, not yet audited. Whether it is open, and at which address, is shown on [the escrow page](https://numn.digitalbloomco.us/escrow/).

- The buyer's coins are held by `contracts/NumnEscrow.sol`, not by us. The server only reads the chain.
- The buyer accepts: the freelancer gets 90% and the 10% fee goes to the project. The fee can't be changed.
- No answer for 7 days after a delivery: the freelancer can collect.
- Nothing delivered until 2 days after the due date: the buyer can take everything back.
- In a dispute, the arbiter (the project's admin wallet) can only divide the coins between that buyer and that freelancer. If there is no decision for 60 days, either side can split them in half.

Run the contract tests (Node.js):

```
cd contracts && npm install && npm test
```

## Where to look

| Question | File |
| --- | --- |
| What am I asked to sign? | `server/excerpts/signin.py`, and `signIn` in `web/games/sg-core.js` |
| What does the Tip button send? | `$("tGo").onclick` in `web/feed/index.html` |
| How is the network checked? | `toBase` and `toChain` in `web/games/sg-core.js` |
| How is a payment checked? | `server/chain.py` |
| How is a tip or chat transfer recorded? | `server/excerpts/tip.py`, `server/excerpts/chat_transfer.py` |
| How do freelance orders follow the contract? | `server/esc.py`, `server/excerpts/freelance_order.py` |
| How are prices quoted? | `server/btnpay.py`, `server/btnq.py` |

## Check it yourself

Compare the browser code here with what the site serves right now:

```
sh verify_live.sh
```

Run the payment checks (Python 3, nothing to install):

```
python3 -m unittest discover tests
```

`verify_live.sh` covers only the browser files listed in it. You can't confirm from outside which code a server runs, so for payments trust what your wallet shows you: the receiver, the amount and the network.

## What is not here

The rest of the site: chat, marketplace, academy and most of the server code. Server settings and member data are never published.

## Known limits

- New code, not audited. Please start with a very small amount.
- The sign-in token is kept in the browser's local storage for up to 30 days. Disconnect ends it on the server.
- Paying for shop orders in NUMN is not open.
- Phone wallets through WalletConnect have had less testing than MetaMask on a computer.

## Found a problem?

For a normal bug, open an issue. For something that could put coins or accounts at risk, please follow [SECURITY.md](SECURITY.md).

## License

AGPL-3.0. See [LICENSE](LICENSE).
