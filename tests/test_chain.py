"""Payment checks against a pretend chain. Run from the repository root:  python3 -m unittest discover tests"""
import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "server"))
import chain

A, B, C = "0x" + "a" * 40, "0x" + "b" * 40, "0x" + "c" * 40
TX, NUMN = "0x" + "1" * 64, 10 ** 18


class Check(unittest.TestCase):
    def setUp(self):
        self.real = chain._rpc
        self.receipt = {"status": "0x1", "blockNumber": hex(100)}
        self.tx = {"from": A, "to": B, "value": hex(NUMN)}
        self.head = 105
        chain._rpc = lambda url, method, params: {"eth_getTransactionReceipt": self.receipt, "eth_getTransactionByHash": self.tx,
                                                  "eth_blockNumber": hex(self.head)}[method]

    def tearDown(self):
        chain._rpc = self.real

    def check(self, to=B, tx=TX):
        return chain.verify_transfer("test", tx, to, min_conf=6)

    def test_good_transfer(self):
        r = self.check()
        self.assertEqual((r["status"], r["from"], r["amount_raw"], r["confirmations"]), ("confirmed", A, NUMN, 6))

    def test_five_confirmations_is_not_enough(self):
        self.head = 104
        self.assertEqual(self.check()["status"], "pending")

    def test_wrong_receiver(self):
        self.assertEqual(self.check(to=C)["status"], "no_match")

    def test_failed_transaction(self):
        self.receipt["status"] = "0x0"
        self.assertEqual(self.check()["status"], "reverted")

    def test_zero_value_call(self):
        self.tx["value"] = "0x0"
        self.assertEqual(self.check()["status"], "no_match")

    def test_contract_creation(self):
        self.tx["to"] = None
        self.assertEqual(self.check()["status"], "no_match")

    def test_unknown_transaction(self):
        self.receipt = None
        self.assertEqual(self.check()["status"], "not_found")

    def test_bad_hash(self):
        for h in ("", "0x12", "0x" + "g" * 64, TX + "0"):
            self.assertEqual(self.check(tx=h)["status"], "bad_hash")


if __name__ == "__main__":
    unittest.main()
