
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { useCart } from "../../context/CartContext";

import { useAuth } from "../../context/AuthContext";

import DemoPaymentNotice from "../../components/DemoPaymentNotice";

import {
  checkout,
  initiatePayment,
} from "../../services/checkoutApi";

import {
  authenticatedFetch,
} from "../../services/apiClient";

import {
  openRazorpayCheckout,
} from "../../services/razorpayCheckout";

const PENDING_ORDER_KEY = "ecommercePendingPaymentOrder";

function formatMoney(value) {
  return Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function loadPendingOrder() {
  try {
    const value = sessionStorage.getItem(PENDING_ORDER_KEY);

    if (!value) {
      return null;
    }

    const order = JSON.parse(value);

    if (
      !Number.isSafeInteger(Number(order.id)) ||
      Number(order.id) <= 0
    ) {
      return null;
    }

    return order;
  } catch {
    return null;
  }
}

function Checkout() {
 const {
  cartItems,
  clearCart,
  loading: cartLoading,
} = useCart();

const { currentUser } = useAuth();

  const [paymentType, setPaymentType] = useState("CARD");

  // Razorpay Test Mode is configured locally.
  // Stripe can be selected once its credentials are ready.
  const [paymentProvider, setPaymentProvider] =
    useState("RAZORPAY");

  const [loading, setLoading] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [pendingOrder, setPendingOrder] =
    useState(loadPendingOrder);

  const [completedOrder, setCompletedOrder] = useState(null);

  const submittingRef = useRef(false);

  /*
   * =========================================================
   * CART TOTAL
   * =========================================================
   *
   * Display-only amount.
   *
   * The backend calculates the trusted payment amount
   * using stored product/order prices.
   */
  const total = cartItems.reduce(
    (sum, item) =>
      sum +
      Number(item.price) *
        Number(item.cartQuantity),
    0
  );

  /*
   * =========================================================
   * PENDING ORDER STORAGE
   * =========================================================
   *
   * Store an existing unpaid order so a refresh does not
   * automatically create another order.
   */
 function savePendingOrder(order, provider) {
  const pending = {
    ...order,
    provider,
    userId: currentUser?.userId,
    purchasedItems: cartItems.map((item) => ({
      productId: item.id,
      quantity: item.cartQuantity,
    })),
  };

  sessionStorage.setItem(
    PENDING_ORDER_KEY,
    JSON.stringify(pending)
  );

  setPendingOrder(pending);

  return pending;
}

  function clearPendingOrder() {
    sessionStorage.removeItem(PENDING_ORDER_KEY);
    setPendingOrder(null);
  }

  /*
   * =========================================================
   * FETCH AUTHENTICATED CUSTOMER ORDER
   * =========================================================
   *
   * Backend resolves ownership from the JWT.
   */
  async function fetchOrderStatus(orderId) {
    const response = await authenticatedFetch(
      "/api/customer/orders",
      {
        method: "GET",
      }
    );

    if (!response.ok) {
      throw new Error(
        "Unable to retrieve order status"
      );
    }

    const orders = await response.json();

    if (!Array.isArray(orders)) {
      throw new Error(
        "Invalid order status response"
      );
    }

    const order = orders.find(
      (item) =>
        Number(item.id) === Number(orderId)
    );

    if (!order) {
      throw new Error(
        "Order not found in your account"
      );
    }

    return order;
  }

  /*
   * =========================================================
   * CONFIRM PAYMENT
   * =========================================================
   *
   * Only the backend's PAID status proves success.
   */
  function confirmPayment(order) {
    clearPendingOrder();

    setCompletedOrder(order);
    setError("");
    setMessage("");

   
  }

  /*
 * Clear the cart only after:
 * 1. The backend has confirmed the payment.
 * 2. The correct user's cart has finished loading.
 */
const cartClearedForOrderRef = useRef(null);

useEffect(() => {
  if (!completedOrder) {
    return;
  }

  if (cartLoading) {
    return;
  }

  if (completedOrder.status !== "PAID") {
    return;
  }

  if (
    cartClearedForOrderRef.current === completedOrder.id
  ) {
    return;
  }

  cartClearedForOrderRef.current = completedOrder.id;

  clearCart();
}, [completedOrder, cartLoading, clearCart]);

  /*
   * =========================================================
   * CHECK PAYMENT STATUS
   * =========================================================
   *
   * Browser callbacks are not proof of payment.
   */
  async function checkPaymentStatus(orderId) {
    setCheckingStatus(true);
    setError("");

    try {
      const order = await fetchOrderStatus(orderId);

      if (order.status === "PAID") {
        confirmPayment(order);
        return true;
      }

      if (order.status === "CANCELLED") {
        clearPendingOrder();

        setMessage(
          `Order #${orderId} has been cancelled.`
        );

        return false;
      }

      setPendingOrder((current) => {
        if (!current) {
          return current;
        }

        const updated = {
          ...current,
          status: order.status,
        };

        sessionStorage.setItem(
          PENDING_ORDER_KEY,
          JSON.stringify(updated)
        );

        return updated;
      });

      if (order.status === "CREATED") {
        setMessage(
          `Order #${orderId} is CREATED. ` +
          "Payment has not been initiated."
        );
      } else {
        setMessage(
          `Order #${orderId} is currently ${order.status}. ` +
          "Payment has not yet been confirmed."
        );
      }

      return false;

    } catch (err) {
      setError(
        err.message ||
          "Unable to check payment status"
      );

      return false;

    } finally {
      setCheckingStatus(false);
    }
  }

  /*
   * =========================================================
   * RESTORE CHECKOUT STATE
   * =========================================================
   *
   * Handles:
   * - Browser refresh
   * - Stripe return
   * - Navigation back to checkout
   * - Orders cancelled from My Orders
   *
   * Never automatically initiates another payment.
   */
  useEffect(() => {
    const stored = loadPendingOrder();

    if (!stored) {
      return;
    }

    let cancelled = false;

    async function restorePayment() {
      setCheckingStatus(true);

      try {
        const order = await fetchOrderStatus(stored.id);

        if (cancelled) {
          return;
        }

        if (order.status === "PAID") {
          confirmPayment(order);

        } else if (order.status === "CANCELLED") {
          clearPendingOrder();

          setMessage(
            `Order #${stored.id} was cancelled.`
          );

        } else {
          const updated = {
            ...stored,
            status: order.status,
          };

          sessionStorage.setItem(
            PENDING_ORDER_KEY,
            JSON.stringify(updated)
          );

          setPendingOrder(updated);

          if (order.status === "CREATED") {
            setMessage(
              `Order #${stored.id} is ready for payment.`
            );
          } else {
            setMessage(
              `Order #${stored.id} is ${order.status}. ` +
              "Check again when payment processing completes."
            );
          }
        }

      } catch (err) {
        if (!cancelled) {
          setError(
            err.message ||
              "Unable to restore payment status"
          );
        }

      } finally {
        if (!cancelled) {
          setCheckingStatus(false);
        }
      }
    }

    restorePayment();

    return () => {
      cancelled = true;
    };

    // Restore only on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*
   * =========================================================
   * STEP 1 — CREATE ORDER
   * =========================================================
   *
   * Reserve inventory and create an unpaid order.
   *
   * Does NOT initiate Stripe or Razorpay.
   */
  async function handleCheckout(event) {
    event.preventDefault();

    if (submittingRef.current || checkingStatus) {
      return;
    }

    setError("");
    setMessage("");

    if (pendingOrder) {
      setError(
        "An order already exists. Please resolve it " +
        "before creating another."
      );
      return;
    }

    if (cartItems.length === 0) {
      setError("Your cart is empty");
      return;
    }

    if (
      paymentProvider === "STRIPE" &&
      paymentType !== "CARD"
    ) {
      setError(
        "Stripe is available for card checkout only."
      );
      return;
    }

    submittingRef.current = true;
    setLoading(true);

    try {
      const checkoutRequest = {
        // Existing backend contract uses caller-supplied IDs.
        // Backend-generated IDs should replace this later.
        orderId: Date.now(),

        paymentType,

        items: cartItems.map((item) => ({
          productId: item.id,
          quantity: item.cartQuantity,
        })),
      };

      const createdOrder = await checkout(
        checkoutRequest
      );

      if (
        !Number.isSafeInteger(Number(createdOrder.id)) ||
        Number(createdOrder.id) <= 0
      ) {
        throw new Error(
          "Backend returned an invalid order ID"
        );
      }

      const saved = savePendingOrder(
        createdOrder,
        paymentProvider
      );

      setMessage(
        `Order #${saved.id} created successfully. ` +
        "You can now pay or cancel it from My Orders."
      );

    } catch (err) {
      setError(
        err.message ||
          "Unable to create your order"
      );

    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  }

  /*
   * =========================================================
   * STEP 2 — PAY NOW
   * =========================================================
   *
   * Initiate payment only after the order exists.
   *
   * PaymentAttemptService performs order locking,
   * ownership validation and attempt coordination.
   */
  async function handlePayNow() {
    if (
      submittingRef.current ||
      checkingStatus ||
      !pendingOrder
    ) {
      return;
    }

    submittingRef.current = true;
    setLoading(true);
    setError("");
    setMessage("");

    const orderId = pendingOrder.id;

    try {
      const order = await fetchOrderStatus(orderId);

      if (order.status === "PAID") {
        confirmPayment(order);
        return;
      }

      if (order.status === "CANCELLED") {
        clearPendingOrder();

        setMessage(
          "This order has been cancelled and cannot be paid."
        );

        return;
      }

      if (order.status !== "CREATED") {
        throw new Error(
          `Order is ${order.status}. ` +
          "Use Check Payment Status instead."
        );
      }

      const provider = pendingOrder.provider;

      if (!["STRIPE", "RAZORPAY"].includes(provider)) {
        throw new Error(
          "Invalid payment gateway"
        );
      }

      /*
       * Creates an attempt and transitions the order
       * to PAYMENT_PENDING.
       *
       * The backend's transaction handles cancellation
       * versus payment-initiation races.
       */
      const session = await initiatePayment(
        orderId,
        provider
      );

      const updated = {
        ...pendingOrder,
        status: "PAYMENT_PENDING",
      };

      sessionStorage.setItem(
        PENDING_ORDER_KEY,
        JSON.stringify(updated)
      );

      setPendingOrder(updated);

      /*
       * STRIPE HOSTED CHECKOUT
       */
      if (provider === "STRIPE") {
        if (!session.checkoutUrl) {
          throw new Error(
            "Stripe checkout URL was not returned"
          );
        }

        const checkoutUrl = new URL(
          session.checkoutUrl,
          window.location.origin
        );

        if (checkoutUrl.protocol !== "https:") {
          throw new Error(
            "Stripe checkout requires HTTPS"
          );
        }

        window.location.assign(
          checkoutUrl.href
        );

        return;
      }

      /*
       * RAZORPAY CHECKOUT
       */
      if (provider === "RAZORPAY") {
        await openRazorpayCheckout(session);

        setMessage(
          "Payment submitted. Checking confirmation..."
        );

        await checkPaymentStatus(orderId);

        return;
      }

    } catch (err) {
      setError(
        err.message ||
          "Unable to initiate payment"
      );

      // A gateway failure does not guarantee that
      // the payment attempt was safely rolled back.
      setMessage(
        "Check the latest order status before trying again."
      );

    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  }

  /*
   * =========================================================
   * CONFIRMED PAYMENT VIEW
   * =========================================================
   */
  if (completedOrder) {
    return (
      <div className="checkout-success">

        <div className="success-icon">
          ✓
        </div>

        <h1>Payment Successful</h1>

        <p>
          Your payment has been confirmed
          by our server.
        </p>

        <div className="success-order-card">

          <div>
            <span>Order ID</span>
            <strong>{completedOrder.id}</strong>
          </div>

          <div>
            <span>Customer</span>
            <strong>{completedOrder.customerName}</strong>
          </div>

          <div>
            <span>Payment Method</span>
            <strong>{completedOrder.paymentType}</strong>
          </div>

          <div>
            <span>Status</span>
            <strong className="paid-status">
              {completedOrder.status}
            </strong>
          </div>

          <div>
            <span>Total</span>
            <strong>
              ₹{formatMoney(completedOrder.total)}
            </strong>
          </div>

        </div>

        <div className="success-actions">
          <Link
            to="/shop/orders"
            className="primary-button"
          >
            View My Orders
          </Link>

          <Link
            to="/shop/products"
            className="secondary-button"
          >
            Continue Shopping
          </Link>
        </div>

      </div>
    );
  }

  /*
   * =========================================================
   * EXISTING ORDER VIEW
   * =========================================================
   *
   * CREATED:
   * - Pay Now
   * - Check Status
   * - View My Orders (to cancel)
   *
   * PAYMENT_PENDING:
   * - Check Status
   * - View My Orders
   *
   * No duplicate order creation.
   */
  if (pendingOrder) {
    const isCreated = pendingOrder.status === "CREATED";

    return (
      <div className="checkout-success">

        <div className="success-icon">
          {isCreated ? "📦" : "⏳"}
        </div>

        <h1>
          {isCreated
            ? "Order Created"
            : "Payment Confirmation Pending"}
        </h1>

        <p>
          {isCreated
            ? (
              "Your order has been created and " +
              "inventory reserved. You can pay now " +
              "or cancel it from My Orders."
            )
            : (
              "Your order was created, but payment " +
              "has not yet been confirmed."
            )}
        </p>

        <div className="success-order-card">

          <div>
            <span>Order ID</span>
            <strong>{pendingOrder.id}</strong>
          </div>

          <div>
            <span>Payment Gateway</span>
            <strong>{pendingOrder.provider}</strong>
          </div>

          <div>
            <span>Status</span>
            <strong>{pendingOrder.status}</strong>
          </div>

          <div>
            <span>Total</span>
            <strong>
              ₹{formatMoney(pendingOrder.total)}
            </strong>
          </div>

        </div>

        {message && (
          <p role="status">
            {message}
          </p>
        )}

        {error && (
          <div
            className="error-message"
            role="alert"
          >
            {error}
          </div>
        )}

          <div className="success-actions order-payment-actions">
                {isCreated && (
                  <button
                    type="button"
                    className="order-action-btn order-action-primary"
                    disabled={loading || checkingStatus}
                    onClick={handlePayNow}
                  >
                    <span aria-hidden="true">💳</span>
                    {loading ? "Starting Payment..." : "Pay Now"}
                  </button>
                )}

                <button
                  type="button"
                  className="order-action-btn order-action-status"
                  disabled={loading || checkingStatus}
                  onClick={() => checkPaymentStatus(pendingOrder.id)}
                >
                  <span aria-hidden="true">↻</span>
                  {checkingStatus ? "Checking..." : "Check Payment Status"}
                </button>

                <Link
                  to="/shop/orders"
                  className="order-action-btn order-action-outline"
                >
                  <span aria-hidden="true">📦</span>
                  View My Orders
                </Link>
              </div>

        <p>
          {isCreated
            ? (
              "To cancel this unpaid order, open " +
              "My Orders and select Cancel Order."
            )
            : (
              "Please avoid creating another order " +
              "until this payment is resolved."
            )}
        </p>

      </div>
    );
  }

  /*
   * =========================================================
   * EMPTY CART
   * =========================================================
   */
  if (cartItems.length === 0) {
    return (
      <div className="empty-cart">

        <div className="empty-cart-icon">
          🛒
        </div>

        <h1>Your Cart is Empty</h1>

        <p>
          Add products before proceeding
          to checkout.
        </p>

        <Link
          to="/shop/products"
          className="primary-button"
        >
          Browse Products
        </Link>

      </div>
    );
  }

  /*
   * =========================================================
   * CHECKOUT PAGE
   * =========================================================
   */
  return (
    <div>
         <DemoPaymentNotice />
      <div className="checkout-header">
        <h1>Checkout</h1>

        <p>
          Review your order and complete
          your purchase.
        </p>
      </div>

      <div className="checkout-layout">

        {/* CHECKOUT FORM */}
        <div className="checkout-form-section">

          <h2>Payment Details</h2>

          <form
            className="checkout-form"
            onSubmit={handleCheckout}
          >

            <div>
              <label htmlFor="paymentType">
                Payment Method
              </label>

              <select
                id="paymentType"
                value={paymentType}
                disabled={loading}
                onChange={(event) => {
                  const selected = event.target.value;

                  setPaymentType(selected);

                  if (selected !== "CARD") {
                    setPaymentProvider("RAZORPAY");
                  }
                }}
              >
                <option value="CARD">Card</option>
                <option value="UPI">UPI</option>
                <option value="WALLET">Wallet</option>
              </select>
            </div>

            {/* PAYMENT GATEWAY SELECTION */}
          <div className="payment-provider-section">
              <h3>Choose Payment Gateway</h3>

              <div className="payment-gateway-options">

                <label
                  className={`payment-gateway-card ${
                    paymentProvider === "RAZORPAY" ? "selected" : ""
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentProvider"
                    value="RAZORPAY"
                    checked={paymentProvider === "RAZORPAY"}
                    disabled={loading}
                    onChange={() => setPaymentProvider("RAZORPAY")}
                  />

                  <span className="gateway-icon razorpay-icon">₹</span>

                  <span className="gateway-info">
                    <strong>Razorpay</strong>
                    <small>Cards, UPI &amp; Netbanking</small>
                  </span>

                  <span className="gateway-test-badge">Test Mode</span>
                </label>

                <div className="payment-gateway-card unavailable">
                  <span className="gateway-icon stripe-icon">S</span>

                  <span className="gateway-info">
                    <strong>Stripe</strong>
                    <small>Currently unavailable for this demo</small>
                  </span>

                  <span className="gateway-unavailable-badge">
                    Unavailable
                  </span>
                </div>

              </div>

  <p className="gateway-disclaimer">
    This is a demonstration website. Use test payment
    credentials only. No real transactions are processed.
  </p>
</div>

            {error && (
              <div
                className="error-message"
                role="alert"
              >
                {error}
              </div>
            )}

            {message && (
              <p role="status">
                {message}
              </p>
            )}

            <button
              type="submit"
              className="primary-button place-order-button"
              disabled={loading || checkingStatus}
            >
              {loading
                ? "Creating Order..."
                : "Create Order"}
            </button>

          </form>

        </div>

        {/* ORDER SUMMARY */}
        <aside className="checkout-summary">

          <h2>Order Summary</h2>

          <div className="checkout-items">
            {cartItems.map((item) => (
              <div
                className="checkout-item"
                key={item.id}
              >

                <div>
                  <strong>{item.name}</strong>

                  <p>
                    Qty: {item.cartQuantity}
                  </p>
                </div>

                <strong>
                  ₹{formatMoney(
                    Number(item.price) *
                    Number(item.cartQuantity)
                  )}
                </strong>

              </div>
            ))}
          </div>

          <hr />

          <div className="summary-row">
            <span>Subtotal</span>
            <span>
              ₹{formatMoney(total)}
            </span>
          </div>

          <div className="summary-row">
            <span>Delivery</span>
            <span className="free-delivery">
              Free
            </span>
          </div>

          <div className="summary-total">
            <span>Total</span>
            <span>
              ₹{formatMoney(total)}
            </span>
          </div>

          <Link
            to="/shop/cart"
            className="edit-cart-link"
          >
            ← Edit Cart
          </Link>

        </aside>

      </div>
    </div>
  );
}

export default Checkout;
