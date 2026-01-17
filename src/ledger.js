const { db } = require("./firebase");
const admin = require("firebase-admin");
const { isAdmin } = require("./permissions");


function nowTs() {
  return admin.firestore.FieldValue.serverTimestamp();
}

async function getTokenConfig(symbolUpper) {
  const ref = db().collection("ledger_tokens").doc(symbolUpper);
  const snap = await ref.get();
  if (!snap.exists) return null;
  return snap.data();
}

async function listEnabledTokens(limit = 50) {
  const snap = await db()
    .collection("ledger_tokens")
    .where("enabled", "==", true)
    .orderBy("sort", "asc")
    .limit(limit)
    .get();

  return snap.docs.map(d => d.data());
}

async function resolveLabelOrAddress(input) {
  const v = (input || "").trim();
  if (v.startsWith("0x")) return { label: null, address: v };

  const snap = await db().collection("ledger_labels").doc(v).get();
  if (snap.exists) {
    const data = snap.data();
    return { label: v, address: data.address };
  }
  return { label: v, address: null }; // unknown label
}

async function allocateEntryId() {
  const counterRef = db().collection("ledger_counters").doc("entries");

  const entryId = await db().runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    let nextId = 1;
    if (snap.exists) {
      nextId = snap.data().nextId || 1;
    }
    tx.set(counterRef, { nextId: nextId + 1 }, { merge: true });
    return nextId;
  });

  return entryId;
}

function explorerUrlFromTxhash(txhash) {
  // TODO: replace with SupraScan tx URL pattern you use
  // Example placeholder:
  return txhash ? `https://suprascan.io/tx/${txhash}` : null;
}

async function txhashExists(txhash) {
  const snap = await db().collection("ledger_entries").where("txhash", "==", txhash).limit(1).get();
  return !snap.empty;
}

async function createLedgerEntry(entry) {
  const entryId = await allocateEntryId();
  const ref = db().collection("ledger_entries").doc(String(entryId));

  const payload = {
    ...entry,
    entryId,
    status: "ACTIVE",
    createdAt: nowTs(),
  };

  await ref.set(payload);
  return { entryId, payload };
}

async function getEntryById(entryId) {
  const ref = db().collection("ledger_entries").doc(String(entryId));
  const snap = await ref.get();
  if (!snap.exists) return null;
  return snap.data();
}

async function voidEntry(entryId, voidReason, voidedBy) {
  const ref = db().collection("ledger_entries").doc(String(entryId));

  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new Error("Entry not found");
    const data = snap.data();
    if (data.status === "VOID") throw new Error("Entry already VOID");

    tx.update(ref, {
      status: "VOID",
      voidReason,
      voidedAt: nowTs(),
      voidedBy,
    });
  });
}

async function addAudit(action, by, details) {
  await db().collection("ledger_audit").add({
    at: nowTs(),
    action,
    by,
    details,
  });
}

function startDateFromPeriod(period) {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  if (period === "24h") return new Date(now - day);
  if (period === "7d") return new Date(now - 7 * day);
  if (period === "30d") return new Date(now - 30 * day);
  return null; // all-time
}

async function queryEntries({ type, token, period, pageSize, cursorCreatedAt }) {
  let q = db().collection("ledger_entries")
    .where("status", "==", "ACTIVE")
    .orderBy("createdAt", "desc");

  if (type) q = q.where("type", "==", type);
  if (token && token !== "ALL") q = q.where("token", "==", token);

  const startDate = startDateFromPeriod(period);
  if (startDate) {
    q = q.where("createdAt", ">=", admin.firestore.Timestamp.fromDate(startDate));
  }

  if (cursorCreatedAt) {
    q = q.startAfter(cursorCreatedAt);
  }

  q = q.limit(pageSize);

  const snap = await q.get();
  const docs = snap.docs.map(d => d.data());
  const last = snap.docs.length ? snap.docs[snap.docs.length - 1].get("createdAt") : null;

  return { docs, lastCursor: last };
}

async function computeTotals({ type, token, period }) {
  // Firestore aggregation would be nicer, but simplest for novice version:
  // We do limited scan for period (may be enough for 7d/30d). For all-time large sets, later we’ll add aggregates.
  const pageSize = 200;
  let cursor = null;
  let total = 0n;
  let count = 0;

  for (let i = 0; i < 10; i++) { // safety cap 10 pages = 2000 docs
    const { docs, lastCursor } = await queryEntries({ type, token, period, pageSize, cursorCreatedAt: cursor });
    for (const e of docs) {
      total += BigInt(e.amountInt);
      count += 1;
    }
    if (!lastCursor || docs.length < pageSize) break;
    cursor = lastCursor;
  }
  return { totalInt: total, count };
}

async function saveSession(sessionId, data) {
  const ref = db().collection("ledger_sessions").doc(sessionId);
  await ref.set({
    ...data,
    createdAt: nowTs(),
    // You can later enable Firestore TTL on this field:
    // expiresAt: admin.firestore.Timestamp.fromDate(new Date(Date.now() + 30 * 60 * 1000)),
  }, { merge: true });
}

async function getSession(sessionId) {
  const snap = await db().collection("ledger_sessions").doc(sessionId).get();
  return snap.exists ? snap.data() : null;
}

module.exports = {
  getTokenConfig,
  listEnabledTokens,
  resolveLabelOrAddress,
  explorerUrlFromTxhash,
  txhashExists,
  createLedgerEntry,
  getEntryById,
  voidEntry,
  addAudit,
  queryEntries,
  computeTotals,
  saveSession,
  getSession,
};
