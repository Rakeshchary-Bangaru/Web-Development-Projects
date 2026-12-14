
import { useCallback, useEffect, useState } from "react";

import {
  getMyOrders,
  cancelMyOrder,
} from "../../services/orderApi";

import { useCart } from "../../context/CartContext";
import { useAuth } from "../../context/AuthContext";

const PENDING_ORDER_KEY = "ecommercePendingPaymentOrder";

function readPendingPayment() {
  try {
    const raw = sessionStorage.getItem(PENDING_ORDER_KEY);

    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function MyOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [cancellingOrderId, setCancellingOrderId] = useState(null);

  const { currentUser } = useAuth();

const {
  loading: cartLoading,
  reconcilePaidOrder,
} = useCart();

  const loadOrders = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) {
        setLoading(true);
      }

      setError("");

      const customerOrders = await getMyOrders();

      const sortedOrders = [...customerOrders].sort(
        (a, b) =>
          new Date(b.createdAt) - new Date(a.createdAt)
      );

      setOrders(sortedOrders);
    } catch (err) {
      setError(
        err.message || "Failed to load your orders"
      );
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
  if (loading || cartLoading || !currentUser?.userId) {
    return;
  }

  const pending = readPendingPayment();

  if (
    !pending ||
    String(pending.userId) !== String(currentUser.userId) ||
    !Array.isArray(pending.purchasedItems) ||
    pending.purchasedItems.length === 0
  ) {
    return;
  }

  const order = orders.find(
    (item) => String(item.id) === String(pending.id)
  );

  if (!order) {
    return;
  }

  if (order.status === "CANCELLED") {
    sessionStorage.removeItem(PENDING_ORDER_KEY);
    return;
  }

  // Never remove cart items for unverified payments.
  if (order.status !== "PAID") {
    return;
  }

  // Ensure the saved purchase snapshot agrees with
  // the actual authenticated backend order.
  const normalized = (items) => {
    const quantities = new Map();

    for (const item of items) {
      const productId = item.productId;
      const quantity = Number(item.quantity);

      if (
        productId == null ||
        !Number.isSafeInteger(quantity) ||
        quantity <= 0
      ) {
        return null;
      }

      const key = String(productId);

      quantities.set(
        key,
        (quantities.get(key) || 0) + quantity
      );
    }

    return quantities;
  };

  const savedItems = normalized(pending.purchasedItems);
  const actualItems = normalized(order.items || []);

  if (!savedItems || !actualItems ||
      savedItems.size !== actualItems.size) {
    setError("Purchased items could not be verified.");
    return;
  }

  for (const [id, quantity] of savedItems) {
    if (actualItems.get(id) !== quantity) {
      setError("Purchased items do not match the paid order.");
      return;
    }
  }

  const reconciled = reconcilePaidOrder(
    order.id,
    pending.purchasedItems
  );

  if (reconciled) {
    sessionStorage.removeItem(PENDING_ORDER_KEY);

    setSuccess(
      `Payment confirmed for order #${order.id}. ` +
      "Purchased items were removed from your cart."
    );
  }
}, [
  orders,
  loading,
  cartLoading,
  currentUser?.userId,
  reconcilePaidOrder,
]);

useEffect(() => {
  if (loading || !currentUser?.userId) {
    return;
  }

  const pending = readPendingPayment();

  if (
    !pending ||
    pending.provider !== "STRIPE" ||
    String(pending.userId) !== String(currentUser.userId)
  ) {
    return;
  }

  let checks = 0;

  const interval = window.setInterval(() => {
    const current = readPendingPayment();

    if (!current || checks >= 24) {
      window.clearInterval(interval);
      return;
    }

    checks += 1;
    loadOrders(false);
  }, 2500);

  return () => window.clearInterval(interval);
}, [loading, currentUser?.userId, loadOrders]);

  function formatDate(date) {
    if (!date) {
      return "";
    }

    return new Date(date).toLocaleString();
  }

  async function handleCancelOrder(orderId) {
    if (cancellingOrderId !== null) {
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to cancel order #${orderId}?`
    );

    if (!confirmed) {
      return;
    }

    setError("");
    setSuccess("");
    setCancellingOrderId(orderId);

    try {
      const response = await cancelMyOrder(orderId);

      if (
        response.status !== "CANCELLED" &&
        response.status !== "ALREADY_CANCELLED"
      ) {
        throw new Error(
          "Unexpected cancellation response"
        );
      }

      setSuccess(
        response.status === "ALREADY_CANCELLED"
          ? `Order #${orderId} was already cancelled.`
          : `Order #${orderId} cancelled successfully.`
      );

      // Refresh the latest order status from the backend.
      await loadOrders(false);
    } catch (err) {
      setError(
        err.message ||
          "Unable to cancel this order. Please try again."
      );

      // The server may have changed the order status.
      // Refresh the list even after a rejected request.
      await loadOrders(false);
    } finally {
      setCancellingOrderId(null);
    }
  }

  if (loading) {
    return (
      <div>
        <div className="orders-header">
          <h1>My Orders</h1>
          <p>Loading your orders...</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="orders-header">
        <h1>My Orders</h1>

        <p>
          View your previous purchases, payment details
          and order status.
        </p>
      </div>

      {error && (
        <div className="error-message" role="alert">
          {error}
        </div>
      )}

      {success && (
        <div
          className="success-message"
          role="status"
        >
          {success}
        </div>
      )}

      {orders.length === 0 && !error && (
        <div className="no-orders">
          <div className="no-orders-icon">
            📦
          </div>

          <h2>No Orders Found</h2>

          <p>
            You have not placed any orders yet.
          </p>
        </div>
      )}

      {orders.length > 0 && (
        <div className="orders-list">
          {orders.map((order) => {
            const canCancel =
              order.status === "CREATED";

            const isCancelling =
              cancellingOrderId === order.id;

            return (
              <div
                className="order-card"
                key={order.id}
              >
                <div className="order-card-header">
                  <div>
                    <p className="order-label">
                      ORDER
                    </p>

                    <h2>#{order.id}</h2>
                  </div>

                  <span
                    className={
                      order.status === "PAID"
                        ? "order-status paid-order-status"
                        : "order-status"
                    }
                  >
                    <span className="status-dot" />
                    {order.status}
                  </span>
                </div>

                <div className="order-details-grid">
                  <div>
                    <span>Customer</span>
                    <strong>{order.customerName}</strong>
                  </div>

                  <div>
                    <span>Payment</span>
                    <strong>{order.paymentType}</strong>
                  </div>

                  <div>
                    <span>Date</span>
                    <strong>
                      {formatDate(order.createdAt)}
                    </strong>
                  </div>

                  <div>
                    <span>Total</span>
                    <strong className="order-total">
                      ₹{order.total}
                    </strong>
                  </div>
                </div>

                <div className="order-items-section">
                  <h3>Order Items</h3>

                  <table>
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Quantity</th>
                        <th>Subtotal</th>
                      </tr>
                    </thead>

                    <tbody>
                      {order.items.map((item) => (
                        <tr key={item.productId}>
                          <td>{item.productName}</td>
                          <td>{item.quantity}</td>
                          <td>₹{item.subtotal}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {canCancel && (
                  <div className="order-actions">
                    <button
                      type="button"
                      className="cancel-order-button"
                      disabled={
                        cancellingOrderId !== null
                      }
                      onClick={() =>
                        handleCancelOrder(order.id)
                      }
                    >
                      {isCancelling
                        ? "Cancelling..."
                        : "Cancel Order"}
                    </button>
                  </div>
                )}

                {order.status === "CANCELLED" && (
                  <p className="order-cancelled-message">
                    This order has been cancelled.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default MyOrders;
