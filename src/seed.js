require("dotenv").config();
const { db } = require("./firebase");

/**
 * ⚠️ CONFIG
 * Coins */

const TOKENS = [
  { id: "SYRUP", decimals: 6, type: "COIN", sort: 1 },
  { id: "OG", decimals: 6, type: "COIN", sort: 2 },
  { id: "HERO", decimals: 6, type: "COIN", sort: 3 },
  { id: "SUP300", decimals: 6, type: "COIN", sort: 4 },
  { id: "COSMO", decimals: 6, type: "COIN", sort: 5 },
  { id: "SUPD", decimals: 6, type: "COIN", sort: 6 },
  { id: "LEO", decimals: 6, type: "COIN", sort: 7 },
  { id: "SOLID", decimals: 8, type: "COIN", sort: 8 },
];

// Labels (alias lisibles → adresses)
const LABELS = [
  { id: "burn_wallet", address: "0xa4a4a31116e114bf3c4f4728914e6b43db73279a4421b0768993e07248fe2234", category: "burn" },
  { id: "treasury", address: "0x1a42391599836b53eb45aa937e5f4378a1a5aee5cefe829e80372235843b7c2e", category: "treasury" },
  { id: "staking_pool", address: "0x45c9a1d622eeeb723b6eddc1f4b7c0d07bc7b6fa615f7449dab95c526a298f30", category: "pool" },
];

// Entry ID counter
const INITIAL_ENTRY_ID = 1;

/**
 * FIN CONFIG
 */

async function seedTokens() {
  console.log("🔹 Seeding ledger_tokens...");
  const col = db().collection("ledger_tokens");

  for (const t of TOKENS) {
    const ref = col.doc(t.id);
    const snap = await ref.get();

    if (snap.exists) {
      console.log(`⚠️ Token ${t.id} already exists → skipped`);
      continue;
    }

    await ref.set({
      symbol: t.id,
      decimals: t.decimals,
      displayName: t.id,
      tokenType: t.type,
      enabled: true,
      sort: t.sort ?? 100,
    });

    console.log(`✅ Token ${t.id} created`);
  }
}

async function seedLabels() {
  console.log("🔹 Seeding ledger_labels...");
  const col = db().collection("ledger_labels");

  for (const l of LABELS) {
    const ref = col.doc(l.id);
    const snap = await ref.get();

    if (snap.exists) {
      console.log(`⚠️ Label ${l.id} already exists → skipped`);
      continue;
    }

    await ref.set({
      label: l.id,
      address: l.address,
      category: l.category || "other",
    });

    console.log(`✅ Label ${l.id} created`);
  }
}

async function seedCounters() {
  console.log("🔹 Seeding ledger_counters...");
  const ref = db().collection("ledger_counters").doc("entries");
  const snap = await ref.get();

  if (snap.exists) {
    console.log("⚠️ ledger_counters/entries already exists → skipped");
    return;
  }

  await ref.set({ nextId: INITIAL_ENTRY_ID });
  console.log(`✅ ledger_counters/entries initialized at ${INITIAL_ENTRY_ID}`);
}

async function main() {
  console.log("🚀 Starting Firestore seed...\n");

  await seedTokens();
  await seedLabels();
  await seedCounters();

  console.log("\n🎉 Firestore seed completed successfully.");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ Seed error:", err);
  process.exit(1);
});

