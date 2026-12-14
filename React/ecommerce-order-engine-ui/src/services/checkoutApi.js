
import { authenticatedFetch } from "./apiClient";

const CHECKOUT_BASE_URL = "/api/checkout";
const PAYMENT_BASE_URL = "/api/payments";

/*
 * =========================================================
 * CREATE ECOMMERCE ORDER
 * =========================================================
 *
 * POST /api/checkout
 *
 * Customer identity is derived from the JWT.
 * Do not send customerId from React.
 */
export async function checkout(checkoutRequest) {
  const response = await authenticatedFetch(
    CHECKOUT_BASE_URL,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(checkoutRequest),
    }
  );

  if (!response.ok) {
    const message = await response.text();

    throw new Error(
      message || "Unable to create order"
    );
  }

  return response.json();
}

/*
 * =========================================================
 * INITIATE PAYMENT
 * =========================================================
 *
 * POST /api/payments/orders/{orderId}/checkout
 *
 * The backend:
 * - Validates the customer's JWT
 * - Verifies order ownership
 * - Calculates the trusted payment amount
 * - Creates a Stripe or Razorpay checkout session
 */
export async function initiatePayment(
  orderId,
  provider
) {
  if (
    !Number.isSafeInteger(Number(orderId)) ||
    Number(orderId) <= 0
  ) {
    throw new Error("Invalid order ID");
  }

  if (!["STRIPE", "RAZORPAY"].includes(provider)) {
    throw new Error("Unsupported payment provider");
  }

  const response = await authenticatedFetch(
    `${PAYMENT_BASE_URL}/orders/${orderId}/checkout`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        provider,
      }),
    }
  );

  if (!response.ok) {
    const message = await response.text();

    throw new Error(
      message || "Payment initiation failed"
    );
  }

  return response.json();
}
