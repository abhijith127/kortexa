/**
 * Contacts Router - Contact management for Family/Personal mode
 */

import { Hono } from "hono";
import type { Context } from "hono";
import type { Database } from "../gates/index";

export const contactsRouter = new Hono();

contactsRouter.get("/", async (c: Context) => {
  const db = c.env.DB as Database;
  const userId = c.req.query("userId") || "1";

  const result = await db.query(
    "SELECT * FROM contacts WHERE user_id = ? ORDER BY created_at DESC",
    [Number(userId)]
  );

  return c.json({ contacts: result.rows });
});

contactsRouter.get("/action-links/:contactId", async (c: Context) => {
  const db = c.env.DB as Database;
  const contactId = c.req.param("contactId");

  const result = await db.query(
    "SELECT * FROM contacts WHERE id = ?",
    [Number(contactId)]
  );

  if (result.rows.length === 0) {
    return c.json({ error: "Contact not found" }, 404);
  }

  const contact = result.rows[0];

  // Generate action links (Gate 2 - deterministic)
  const links = {
    gmail: contact.email
      ? `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(contact.email)}`
      : "",
    whatsapp: contact.phone
      ? `https://wa.me/${contact.phone.replace(/\D/g, "")}`
      : "",
    upi: contact.upi_id
      ? `upi://pay?pa=${encodeURIComponent(contact.upi_id)}&pn=${encodeURIComponent(contact.full_name)}`
      : "",
    call: contact.phone ? `tel:${contact.phone}` : "",
    sms: contact.phone ? `sms:${contact.phone}` : "",
  };

  return c.json({ contact, links });
});

contactsRouter.post("/", async (c: Context) => {
  const db = c.env.DB as Database;
  const body = await c.req.json();

  const result = await db.query(
    `INSERT INTO contacts
     (user_id, label, full_name, email, phone, whatsapp_id, gmail_address, upi_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      body.userId || 1,
      body.label,
      body.fullName,
      body.email,
      body.phone,
      body.whatsappId,
      body.gmailAddress,
      body.upiId,
    ]
  );

  const row = result.rows[result.rows.length - 1];
  return c.json({ contact: row }, 201);
});

contactsRouter.put("/:id", async (c: Context) => {
  const db = c.env.DB as Database;
  const id = c.req.param("id");
  const body = await c.req.json();

  const result = await db.query(
    `UPDATE contacts SET
       label = ?, full_name = ?, email = ?, phone = ?, whatsapp_id = ?, gmail_address = ?, upi_id = ?
     WHERE id = ?`,
    [
      body.label, body.fullName, body.email, body.phone,
      body.whatsappId, body.gmailAddress, body.upiId, id
    ]
  );

  return c.json({ updated: result.rows.length > 0 });
});

contactsRouter.delete("/:id", async (c: Context) => {
  const db = c.env.DB as Database;
  const id = c.req.param("id");

  const result = await db.query("DELETE FROM contacts WHERE id = ?", [id]);
  return c.json({ deleted: result.rows.length > 0 });
});