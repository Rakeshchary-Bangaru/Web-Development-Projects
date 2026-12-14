
import { authenticatedFetch } from "./apiClient";

const BASE_URL = "/api/root/orders";

async function handleResponse(response) {
  if (!response.ok) {
    let message = `Request failed (${response.status})`;

    try {
      const body = await response.json();

      message =
        body.message ||
        body.error ||
        message;
    } catch {
      // Preserve the default error message.
    }

    throw new Error(message);
  }

  return response.json();
}

function validateOrderId(orderId) {
  if (
    !Number.isSafeInteger(Number(orderId)) ||
    Number(orderId) <= 0
  ) {
    throw new Error("A valid order ID is required");
  }

  return Number(orderId);
}

/*
 * GET refund accounting.
 */
export async function getRefundSummary(orderId) {
  const id = validateOrderId(orderId);

  const response = await authenticatedFetch(
    `${BASE_URL}/${id}/refund-summary`
  );

  return handleResponse(response);
}

/*
 * GET refund history.
 */
export async function getRefundHistory(orderId) {
  const id = validateOrderId(orderId);

  const response = await authenticatedFetch(
    `${BASE_URL}/${id}/refunds`
  );

  return handleResponse(response);
}

/*
 * POST a partial or full refund.
 *
 * The caller must provide a stable idempotency key.
 * Never generate a new key automatically on retry.
 */
export async function createRefund({
  orderId,
  amountMinor,
  idempotencyKey,
}) {
  const id = validateOrderId(orderId);

  if (
    !Number.isSafeInteger(amountMinor) ||
    amountMinor <= 0
  ) {
    throw new Error(
      "Refund amount must be a positive integer in minor units"
    );
  }

  if (
    typeof idempotencyKey !== "string" ||
    !idempotencyKey.trim() ||
    idempotencyKey.length > 255
  ) {
    throw new Error("A valid idempotency key is required");
  }

  const response = await authenticatedFetch(
    `${BASE_URL}/${id}/refunds`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amountMinor,
        idempotencyKey,
      }),
    }
  );

  return handleResponse(response);
}



export async function reconcileRefund({
  orderId,
  refundId,
}) {
  const id = validateOrderId(orderId);

  if (
    typeof refundId !== "string" ||
    !refundId.trim()
  ) {
    throw new Error("A valid refund ID is required");
  }

  const response = await authenticatedFetch(
    `${BASE_URL}/${id}/refunds/${encodeURIComponent(refundId)}/reconcile`,
    {
      method: "POST",
    }
  );

  return handleResponse(response);
}

