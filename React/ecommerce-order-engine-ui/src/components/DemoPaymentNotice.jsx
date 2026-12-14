export default function DemoPaymentNotice() {
  return (
    <section
      role="note"
      className="demo-payment-notice"
    >
      <h3>⚠ Demo Website — Test Payments Only</h3>

      <p>
        This website is a portfolio demonstration.
        Do not enter real card details or UPI
        credentials. No real money is charged.
      </p>

      <p>
        <strong>Razorpay Test Card:</strong>
        {" "}4100280000001007
      </p>

      <p>
        <strong>Expiry:</strong> 12/30
        {" | "}
        <strong>CVV:</strong> 123
      </p>

      <p>
        Stripe is unavailable for live payments
        in this demonstration.
      </p>
    </section>
  );
}