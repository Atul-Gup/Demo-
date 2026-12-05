// Creates the two monthly plans in Razorpay (run once per mode: test keys first, live keys at launch).
//   RAZORPAY_KEY_ID=rzp_test_xxx RAZORPAY_KEY_SECRET=xxx node scripts/razorpay-setup.mjs
// Prints the plan ids to put on Railway as RAZORPAY_PLAN_INR and RAZORPAY_PLAN_USD. Prices: edit below.
const id = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET;
if (!id || !secret) { console.error("Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET first."); process.exit(1); }
const PLANS = [
  { var: "RAZORPAY_PLAN_INR", currency: "INR", amount: Number(process.env.PRICE_INR ?? 1499) * 100 },
  { var: "RAZORPAY_PLAN_INR_STARTER", currency: "INR", amount: Number(process.env.PRICE_INR_STARTER ?? 499) * 100, name: "Demoripple Starter - 10 minutes of video per month" },
  { var: "RAZORPAY_PLAN_USD", currency: "USD", amount: Number(process.env.PRICE_USD ?? 20) * 100 },
];
for (const p of PLANS) {
  const r = await fetch("https://api.razorpay.com/v1/plans", {
    method: "POST", headers: { authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"), "content-type": "application/json" },
    body: JSON.stringify({ period: "monthly", interval: 1, item: { name: p.name ?? "Demoripple - 45 minutes of video per month", amount: p.amount, currency: p.currency, description: "Monthly plan" } }),
  });
  const j = await r.json();
  console.log(r.ok ? `${p.var}=${j.id}` : `${p.currency} plan failed: ${j.error?.description ?? r.status}`);
}
