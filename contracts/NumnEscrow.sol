// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.24;

/// @title Escrow for freelance and shop orders, paid in native NUMN on Numen.
/// @notice The contract holds the buyer's coins. The site's server holds no key and can move nothing.
///         The arbiter can decide only an order that a buyer or seller has put in dispute, and can send
///         the coins only to that buyer and that seller (minus the fee). Nobody can withdraw anything else.
contract NumnEscrow {
    enum State { None, Active, Delivered, Disputed, Closed }

    struct Order {
        address buyer;
        address seller;
        uint128 amount;
        uint64 due;          // the seller should deliver before this
        uint64 since;        // time of the delivery or of the dispute
        State state;
        uint8 revisions;     // how many more times the buyer may send the work back
        uint16 workDays;
    }

    uint256 public constant FEE_BPS = 1000;               // 10%, taken only from what the seller receives. It can't be changed.
    uint256 public constant REVIEW_TIME = 7 days;         // no answer from the buyer for this long: the seller may collect
    uint256 public constant LATE_TIME = 2 days;           // this long after the due date the buyer may take the coins back
    uint256 public constant DISPUTE_TIME = 60 days;       // an undecided dispute is split in half after this long

    address public arbiter;
    address public nextArbiter;
    address public feeReceiver;
    uint256 public count;
    uint256 public held;                                  // coins that belong to open orders and unpaid balances
    mapping(uint256 => Order) public orders;
    mapping(address => uint256) public balances;          // coins that could not be delivered to a wallet: collect with withdraw()

    event Opened(uint256 indexed id, bytes32 indexed ref, address indexed buyer, address seller, uint256 amount, uint256 due);
    event Delivered(uint256 indexed id);
    event SentBack(uint256 indexed id, uint256 due);
    event DisputeOpened(uint256 indexed id, address by);
    event Closed(uint256 indexed id, uint256 toSeller, uint256 toBuyer, uint256 fee);
    event ArbiterChanged(address arbiter);
    event FeeReceiverChanged(address feeReceiver);

    error NotAllowed();
    error WrongState();
    error TooEarly();
    error BadInput();

    constructor(address arbiter_, address feeReceiver_) {
        if (arbiter_ == address(0) || feeReceiver_ == address(0)) revert BadInput();
        arbiter = arbiter_;
        feeReceiver = feeReceiver_;
    }

    /// @notice The buyer pays for an order. `ref` is the order code on the site.
    function open(bytes32 ref, address seller, uint16 workDays, uint8 revisions) external payable returns (uint256 id) {
        if (msg.value < 10_000 || msg.value > type(uint128).max || seller == address(0) || seller == msg.sender || seller == address(this)
            || workDays == 0 || workDays > 365) revert BadInput();
        id = ++count;
        uint64 due = uint64(block.timestamp + uint256(workDays) * 1 days);
        orders[id] = Order(msg.sender, seller, uint128(msg.value), due, 0, State.Active, revisions, workDays);
        held += msg.value;
        emit Opened(id, ref, msg.sender, seller, msg.value, due);
    }

    /// @notice The seller says the work is delivered. The buyer now has 7 days to answer.
    function deliver(uint256 id) external {
        Order storage o = orders[id];
        if (msg.sender != o.seller) revert NotAllowed();
        if (o.state != State.Active) revert WrongState();
        o.state = State.Delivered;
        o.since = uint64(block.timestamp);
        emit Delivered(id);
    }

    /// @notice The buyer asks for a change after a delivery. The seller gets half of the original time, at least one day.
    function sendBack(uint256 id) external {
        Order storage o = orders[id];
        if (msg.sender != o.buyer) revert NotAllowed();
        if (o.state != State.Delivered || o.revisions == 0) revert WrongState();
        o.revisions--;
        o.state = State.Active;
        uint256 extra = o.workDays / 2;
        o.due = uint64(block.timestamp + (extra == 0 ? 1 : extra) * 1 days);
        emit SentBack(id, o.due);
    }

    /// @notice The buyer is happy: the seller is paid now.
    function accept(uint256 id) external {
        Order storage o = orders[id];
        if (msg.sender != o.buyer) revert NotAllowed();
        if (o.state != State.Active && o.state != State.Delivered && o.state != State.Disputed) revert WrongState();
        _close(id, o.amount);
    }

    /// @notice The seller gives everything back to the buyer.
    function refund(uint256 id) external {
        Order storage o = orders[id];
        if (msg.sender != o.seller) revert NotAllowed();
        if (o.state != State.Active && o.state != State.Delivered && o.state != State.Disputed) revert WrongState();
        _close(id, 0);
    }

    /// @notice Seller: the buyer gave no answer for 7 days after the delivery.
    function claim(uint256 id) external {
        Order storage o = orders[id];
        if (msg.sender != o.seller) revert NotAllowed();
        if (o.state != State.Delivered) revert WrongState();
        if (block.timestamp < o.since + REVIEW_TIME) revert TooEarly();
        _close(id, o.amount);
    }

    /// @notice Buyer: nothing was delivered until 2 days after the due date.
    function cancelLate(uint256 id) external {
        Order storage o = orders[id];
        if (msg.sender != o.buyer) revert NotAllowed();
        if (o.state != State.Active) revert WrongState();
        if (block.timestamp < o.due + LATE_TIME) revert TooEarly();
        _close(id, 0);
    }

    function dispute(uint256 id) external {
        Order storage o = orders[id];
        if (msg.sender != o.buyer && msg.sender != o.seller) revert NotAllowed();
        if (o.state != State.Active && o.state != State.Delivered) revert WrongState();
        o.state = State.Disputed;
        o.since = uint64(block.timestamp);
        emit DisputeOpened(id, msg.sender);
    }

    /// @notice Arbiter: `sellerShare` of 10000 goes to the seller (minus the fee), the rest to the buyer. Only for a disputed order.
    function resolve(uint256 id, uint256 sellerShare) external {
        Order storage o = orders[id];
        if (msg.sender != arbiter) revert NotAllowed();
        if (o.state != State.Disputed) revert WrongState();
        if (sellerShare > 10_000) revert BadInput();
        _close(id, uint256(o.amount) * sellerShare / 10_000);
    }

    /// @notice Buyer or seller: the arbiter did not decide for 60 days, so each side gets half.
    function splitStale(uint256 id) external {
        Order storage o = orders[id];
        if (msg.sender != o.buyer && msg.sender != o.seller) revert NotAllowed();
        if (o.state != State.Disputed) revert WrongState();
        if (block.timestamp < o.since + DISPUTE_TIME) revert TooEarly();
        _close(id, uint256(o.amount) / 2);
    }

    /// @notice Collect coins that could not be sent to you automatically.
    function withdraw() external {
        uint256 v = balances[msg.sender];
        if (v == 0) revert WrongState();
        balances[msg.sender] = 0;
        held -= v;
        (bool ok, ) = msg.sender.call{value: v}("");
        if (!ok) revert NotAllowed();
    }

    function setFeeReceiver(address a) external {
        if (msg.sender != arbiter) revert NotAllowed();
        if (a == address(0)) revert BadInput();
        feeReceiver = a;
        emit FeeReceiverChanged(a);
    }

    /// @notice Two steps, so that a typing mistake can't lose the role.
    function offerArbiter(address a) external {
        if (msg.sender != arbiter) revert NotAllowed();
        nextArbiter = a;
    }

    function takeArbiter() external {
        if (msg.sender != nextArbiter) revert NotAllowed();
        arbiter = msg.sender;
        nextArbiter = address(0);
        emit ArbiterChanged(msg.sender);
    }

    function _close(uint256 id, uint256 sellerPart) private {
        Order storage o = orders[id];
        uint256 amount = o.amount;
        uint256 fee = sellerPart * FEE_BPS / 10_000;
        o.state = State.Closed;                            // closed before any coin leaves: a second call finds nothing to pay
        held -= amount;
        emit Closed(id, sellerPart - fee, amount - sellerPart, fee);
        _send(o.seller, sellerPart - fee);
        _send(o.buyer, amount - sellerPart);
        _send(feeReceiver, fee);
    }

    function _send(address to, uint256 v) private {
        if (v == 0) return;
        (bool ok, ) = to.call{value: v, gas: 50_000}("");   // limited gas: a hostile wallet can't block the other side
        if (!ok) {
            balances[to] += v;
            held += v;
        }
    }
}
