
import { useEffect, useRef, useState } from "react";
import {
  createRefund,
  getRefundHistory,
  getRefundSummary,
   reconcileRefund ,
} from "../../services/refundApi";



const formatMoney = (minor) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(Number(minor) / 100);

function parseAmountMinor(value) {
  const text = value.trim();

  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    throw new Error("Enter a valid amount, e.g. 299.00");
  }

  const [rupees, paise = ""] = text.split(".");
  const amount = Number(rupees) * 100
    + Number(paise.padEnd(2, "0"));

  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error("Enter a valid positive amount");
  }

  return amount;
}

function pendingStorageKey(orderId) {
  return `root-refund-pending:${orderId}`;
}

function getPendingRequest(orderId) {
  try {
    const stored = sessionStorage.getItem(
      pendingStorageKey(orderId)
    );

    if (!stored) return null;

    const value = JSON.parse(stored);

    if (
      !Number.isSafeInteger(value.amountMinor) ||
      value.amountMinor <= 0 ||
      typeof value.idempotencyKey !== "string" ||
      !value.idempotencyKey
    ) {
      return null;
    }

    return value;
  } catch {
    return null;
  }
}

function RefundManager({ orderId, onClose }) {
  const [summary, setSummary] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(
    () => getPendingRequest(orderId)
  );

  const submittingRef = useRef(false);

  useEffect(() => {
    let active = true;

    Promise.all([
      getRefundSummary(orderId),
      getRefundHistory(orderId),
    ])
      .then(([accounting, refunds]) => {
        if (!active) return;

        setSummary(accounting);
        setHistory(refunds);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [orderId]);

  async function refresh() {
    const [accounting, refunds] = await Promise.all([
      getRefundSummary(orderId),
      getRefundHistory(orderId),
    ]);

    setSummary(accounting);
    setHistory(refunds);
  }




async function handleReconcile() {
  if (busy) return;

  setBusy(true);
  setError("");
  setMessage("");

  try {
    const activeRefunds = history.filter(
      (refund) =>
        ["PENDING", "UNKNOWN", "SUBMITTING"].includes(
          refund.status
        ) && refund.providerRefundId
    );

    for (const refund of activeRefunds) {
      await reconcileRefund({
        orderId,
        refundId: refund.refundId,
      });
    }

    await refresh();

    setMessage(
      activeRefunds.length > 0
        ? "Refund status checked against Razorpay."
        : "Refund records refreshed."
    );
  } catch (err) {
    setError(err.message);

    // Reload any successful reconciliations.
    try {
      await refresh();
    } catch {
      // Preserve the original reconciliation error.
    }
  } finally {
    setBusy(false);
  }
}


  async function submitRefund(fullRemaining = false) {
    if (submittingRef.current) return;

    submittingRef.current = true;
    setBusy(true);
    setError("");
    setMessage("");

    try {
        
const available = summary?.accounting?.availableMinor;

const existing =
  pending || getPendingRequest(orderId);

const requestedMinor = existing
  ? existing.amountMinor
  : fullRemaining
    ? available
    : parseAmountMinor(amount);

if (
  !Number.isSafeInteger(requestedMinor) ||
  requestedMinor <= 0
) {
  throw new Error("No valid refundable amount");
}

if (
  !existing &&
  (!Number.isSafeInteger(available) ||
    requestedMinor > available)
) {
  throw new Error(
    "Refund exceeds the available balance"
  );
}

if (existing && !fullRemaining && amount.trim()) {
  if (parseAmountMinor(amount) !== existing.amountMinor) {
    throw new Error(
      "Resolve the previous refund request first"
    );
  }
}


      const request = existing || {
        amountMinor: requestedMinor,
        idempotencyKey: crypto.randomUUID(),
      };

      sessionStorage.setItem(
        pendingStorageKey(orderId),
        JSON.stringify(request)
      );

      setPending(request);

      /*
       * Only this function can initiate the refund.
       * A page reload retains the same request key.
       */
      const result = await createRefund({
        orderId,
        ...request,
      });

      sessionStorage.removeItem(
        pendingStorageKey(orderId)
      );

      setPending(null);
      setAmount("");

      if (result.status === "UNKNOWN") {
        setMessage(
          "Refund outcome is uncertain. Do not resubmit. " +
          "Await Razorpay reconciliation or webhook confirmation."
        );
      } else {
        setMessage(
          `Refund ${result.refundId}: ${result.status}. ` +
          (result.newlySubmitted
            ? "Submitted to Razorpay."
            : "Existing refund returned.")
        );
      }

      try {
        await refresh();
      } catch (refreshError) {
        setError(
          "Refund response was received, but refreshing " +
          `the display failed: ${refreshError.message}`
        );
      }
    } catch (err) {
      setError(err.message);
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  const accounting = summary?.accounting;
  const availableMinor = accounting?.availableMinor ?? 0;

  return (
    <section
      className="admin-card"
      style={{ padding: "20px", margin: "12px 0" }}
      aria-label={`Refund management for order ${orderId}`}
    >
      <div className="admin-section-header">
        <div>
          <h3>Refund Management — Order #{orderId}</h3>
          <p>Razorpay refund accounting and history</p>
        </div>

        <button
          type="button"
          className="secondary-button"
          onClick={onClose}
          disabled={busy}
        >
          Close
        </button>
      </div>

      {error && (
        <div className="error-message" role="alert">
          {error}
        </div>
      )}

      {message && (
        <div className="success-message" role="status">
          {message}
        </div>
      )}

      {loading ? (
        <p>Loading refund information...</p>
      ) : accounting ? (
        <>
          <div
            className="orders-admin-summary"
            style={{ margin: "16px 0" }}
          >
            <div className="dashboard-card">
              <p>Captured</p>
              <h3>{formatMoney(accounting.capturedMinor)}</h3>
            </div>

            <div className="dashboard-card">
              <p>Refunded</p>
              <h3>{formatMoney(accounting.succeededMinor)}</h3>
            </div>

            <div className="dashboard-card">
              <p>In flight / Unknown</p>
              <h3>{formatMoney(accounting.inFlightMinor)}</h3>
            </div>

            <div className="dashboard-card">
              <p>Available to Refund</p>
              <h3>{formatMoney(availableMinor)}</h3>
            </div>
          </div>

          <p>
            Refund coverage: <strong>{accounting.coverage}</strong>
          </p>

                {pending && (
            <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() => submitRefund(false)}
            >
                Retry Previous Request
            </button>
            )}

          {availableMinor > 0 && (
            <div style={{ margin: "20px 0" }}>
              <label htmlFor={`refund-amount-${orderId}`}>
                Refund amount (INR)
              </label>

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "10px",
                  marginTop: "8px",
                }}
              >
                <input
                  id={`refund-amount-${orderId}`}
                  type="text"
                  inputMode="decimal"
                  placeholder="Example: 299.00"
                  value={amount}
                  onChange={(event) =>
                    setAmount(event.target.value)
                  }
                  disabled={busy}
                />

                <button
                  type="button"
                  className="primary-button"
                  onClick={() => submitRefund(false)}
                  disabled={busy}
                >
                  {busy ? "Processing..." : "Partial Refund"}
                </button>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => submitRefund(true)}
                  disabled={busy}
                >
                  Refund Full Remaining Balance
                </button>
              </div>
            </div>
          )}

          <h4>Refund History</h4>

          <div className="table-container">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Refund ID</th>
                  <th>Razorpay ID</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Created (UTC)</th>
                </tr>
              </thead>

              <tbody>
                {history.map((refund) => (
                  <tr key={refund.refundId}>
                    <td>{refund.refundId}</td>
                    <td>{refund.providerRefundId || "—"}</td>
                    <td>{formatMoney(refund.amountMinor)}</td>
                    <td>{refund.status}</td>
                    <td>
                      {new Date(refund.createdAt).toISOString()}
                    </td>
                  </tr>
                ))}

                {history.length === 0 && (
                  <tr>
                    <td colSpan={5}>
                      No refund records for this order.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

                <button
            type="button"
            className="secondary-button"
            onClick={handleReconcile}
            disabled={busy}
            >
            {busy
                ? "Checking Razorpay..."
                : "Check Status with Razorpay"}
            </button>
        </>
      ) : (
        <p>
          Refund details are unavailable for this order.
          Check whether it has an eligible captured Razorpay
          payment.
        </p>
      )}
    </section>
  );
}

export default RefundManager;
