import crypto from "crypto";

export default async function handler(req, res) {
  // Allow POST only
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    // Parse body (Framer may send JSON or form-encoded)
    const contentType = req.headers["content-type"] || "";
    let body = req.body;

    // If Vercel gives you a string for some content-types, try parsing JSON
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch (_) {}
    }

    const emailRaw = body?.EMAIL || body?.email || body?.Email;
    const locationRaw = body?.LOCATION || body?.location || body?.Location;

    const email = (emailRaw || "").toString().trim().toLowerCase();
    const location = (locationRaw || "").toString().trim();

    if (!email) {
      return res.status(400).json({ error: "Missing EMAIL" });
    }

    // --- Mailchimp env vars ---
    const API_KEY = process.env.MAILCHIMP_API_KEY; // e.g. xxxx-us21
    const AUDIENCE_ID = process.env.MAILCHIMP_AUDIENCE_ID; // List/Audience ID
    if (!API_KEY || !AUDIENCE_ID) {
      return res.status(500).json({ error: "Missing Mailchimp env vars" });
    }

    // Data center is after the hyphen in the key (e.g. us21)
    const dc = API_KEY.split("-")[1];
    if (!dc) {
      return res.status(500).json({ error: "Invalid Mailchimp API key format" });
    }

    const subscriberHash = crypto.createHash("md5").update(email).digest("hex");

    // Upsert member (PUT /lists/{list_id}/members/{subscriber_hash})
    const url = `https://${dc}.api.mailchimp.com/3.0/lists/${AUDIENCE_ID}/members/${subscriberHash}`;

    const payload = {
      email_address: email,
      status_if_new: "subscribed", // change to "pending" if you require double opt-in
      status: "subscribed",
      merge_fields: {
        ...(location ? { LOCATION: location } : {}),
      },
    };

    const mcRes = await fetch(url, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        // Mailchimp uses HTTP Basic; username can be anything (commonly "anystring")
        Authorization: `Basic ${Buffer.from(`anystring:${API_KEY}`).toString("base64")}`,
      },
      body: JSON.stringify(payload),
    });

    const mcData = await mcRes.json();

    if (!mcRes.ok) {
      return res.status(400).json({
        error: "Mailchimp error",
        status: mcRes.status,
        details: mcData,
      });
    }

    return res.status(200).json({ ok: true, email, location });
  } catch (err) {
    return res.status(500).json({ error: "Server error", details: err?.message || err });
  }
}