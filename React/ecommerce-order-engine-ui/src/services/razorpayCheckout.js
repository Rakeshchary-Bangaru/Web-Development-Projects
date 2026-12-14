
const RAZORPAY_SCRIPT =
  "https://checkout.razorpay.com/v1/checkout.js";

let scriptPromise = null;

export function loadRazorpayCheckout() {
  if (window.Razorpay) {
    return Promise.resolve();
  }

  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");

      script.src = RAZORPAY_SCRIPT;
      script.async = true;

      script.onload = () => {
        if (window.Razorpay) {
          resolve();
        } else {
          reject(new Error("Razorpay Checkout is unavailable"));
        }
      };

      script.onerror = () => {
        reject(new Error("Unable to load Razorpay Checkout"));
      };

      document.body.appendChild(script);
    }).catch((error) => {
      scriptPromise = null;
      throw error;
    });
  }

  return scriptPromise;
}

export async function openRazorpayCheckout(session) {
  await loadRazorpayCheckout();

  if (session.provider !== "RAZORPAY") {
    throw new Error("Invalid Razorpay session");
  }

  const data = session.checkoutData || {};

  const key = session.publicKey;
  const orderId = session.providerOrderId;

  if (!key || !orderId) {
    throw new Error("Missing Razorpay checkout configuration");
  }

  const amount = Number(data.amount);
  const currency = data.currency;

  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error("Invalid Razorpay payment amount");
  }

  if (!/^[A-Za-z]{3}$/.test(currency || "")) {
    throw new Error("Invalid Razorpay payment currency");
  }

  return new Promise((resolve, reject) => {
    const options = {
      key,
      order_id: orderId,
      amount,
      currency,
      name: "ECommerceOrderEngine",
      description: "Order payment",

      handler: (response) => {
        // This callback is NOT proof of payment.
        // Only our verified backend webhook can mark
        // the order PAID.
        resolve(response);
      },

      modal: {
        ondismiss: () => {
          reject(new Error("Payment window closed"));
        },
      },
    };

    const checkout = new window.Razorpay(options);
    checkout.on("payment.failed " , (response) => {
        reject(
            new Error(
                response.error?.description ||
                "Razorpay payment failed"
            )
        );
    });
    checkout.open();
  });
}
