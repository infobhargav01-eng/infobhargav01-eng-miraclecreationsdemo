import "dotenv/config";
import express from "express";
import Razorpay from "razorpay";
import crypto from "crypto";
import cors from "cors";
import sgMail from "@sendgrid/mail"; // Import SendGrid

const app = express();
app.use(express.json());
app.use(cors());

// Configure SendGrid
sgMail.setApiKey(process.env.SENDGRID_API_KEY);

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// --- Routes ---

app.post("/create-order", async (req, res) => {
  try {
    const { amount } = req.body;
    const order = await razorpay.orders.create({
      amount: amount * 100,
      currency: "INR",
    });
    res.json(order);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post("/verify-payment", async (req, res) => {
  const {
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    customerEmail,
  } = req.body;

  // DEBUG LOG 1: Check what actually arrived
  console.log("👉 VERIFY REQUEST RECEIVED:");
  console.log("Order ID:", razorpay_order_id);
  console.log("Email:", customerEmail); // <--- IS THIS UNDEFINED?

  const body = razorpay_order_id + "|" + razorpay_payment_id;

  const expectedSignature = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(body)
    .digest("hex");

  if (expectedSignature === razorpay_signature) {
    console.log("✅ Signature Verified. Attempting to send email...");

    try {
      await sendPaymentSuccessEmails(
        customerEmail,
        razorpay_payment_id,
        razorpay_order_id
      );
      console.log("✅ Emails sent successfully via SendGrid");
    } catch (emailError) {
      // DEBUG LOG 2: The Critical SendGrid Error Check
      console.error("❌ EMAIL FAILED TO SEND");
      if (emailError.response) {
        console.error(JSON.stringify(emailError.response.body, null, 2));
      } else {
        console.error(emailError);
      }
    }

    res.json({ success: true });
  } else {
    console.log("❌ Signature Mismatch");
    res.status(400).json({ success: false });
  }
});

// --- Helper Function ---

const sendPaymentSuccessEmails = async (customerEmail, paymentId, orderId) => {
  const founderEmail = process.env.FOUNDER_EMAIL; // Add this to your .env
  const verifiedSender = process.env.VERIFIED_SENDER_EMAIL; // MUST be verified in SendGrid

  const emails = [
    {
      to: customerEmail,
      from: verifiedSender,
      subject: "Payment Successful",
      text: `Hello, your payment of was successful. Payment ID: ${paymentId}`,
      html: `<strong>Hello,</strong><br>Your payment was successful.<br>Order ID: ${orderId}<br>Payment ID: ${paymentId}`,
    },
    {
      to: founderEmail,
      from: verifiedSender,
      subject: "New Sale Alert!",
      text: `You received a new payment. Payment ID: ${paymentId}`,
      html: `<strong>Cha-ching!</strong><br>New payment received.<br>Customer: ${customerEmail}<br>Payment ID: ${paymentId}`,
    },
  ];

  await sgMail.send(emails);
};

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Backend running on port ${PORT}`));
