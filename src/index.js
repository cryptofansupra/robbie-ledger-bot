require("dotenv").config();
const { Client, GatewayIntentBits, Partials } = require("discord.js");
const { isAdminMember } = require("./permissions");
const { parseDecimalToInt, formatIntToDecimal } = require("./amounts");
const {
  helpEmbed,
  entryEmbed,
  previewAddEmbed,
  previewVoidEmbed,
  confirmRow,
  tokenSelectRow,
  periodSelectRow,
  pagerRow,
  dashboardEmbed,
} = require("./render");

const {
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
} = require("./ledger");

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
  partials: [Partials.Channel],
});

function makeSessionId(userId) {
  return `${userId}_${Date.now()}`;
}

function makeCustomId(prefix, userId, sessionId) {
  return `LEDGER:${prefix}:${userId}:${sessionId}`;
}

function parseCustomId(customId) {
  // LEDGER:prefix:userId:sessionId[:action]
  const parts = customId.split(":");
  return {
    root: parts[0],
    prefix: parts[1],
    userId: parts[2],
    sessionId: parts[3],
    action: parts[4] || null,
  };
}

async function renderDashboard({ interaction, type, sessionId, userId, token, period, cursor }) {
  const pageSize = 10;

  const totals = await computeTotals({ type, token, period });
  const tokenCfg = token && token !== "ALL" ? await getTokenConfig(token) : null;
  const decimals = tokenCfg?.decimals ?? 6; // default if ALL (we just show raw total; later we can show per-token totals)
  const totalStr = formatIntToDecimal(totals.totalInt, decimals);

  const { docs, lastCursor } = await queryEntries({
    type,
    token,
    period,
    pageSize,
    cursorCreatedAt: cursor || null,
  });

  const lines = docs.map(e => {
    const tcfg = { decimals: e.decimals ?? 6 };
    const amt = formatIntToDecimal(BigInt(e.amountInt), tcfg.decimals);
    const id = `#${e.entryId}`;
    const tx = e.explorerUrl ? `[tx](${e.explorerUrl})` : "";
    const status = e.status === "VOID" ? `🚫 VOID (${e.voidReason || "—"}) • ` : "";
    return `**${id}** • ${status}${amt} ${e.token} • ${e.reason || ""} • ${tx}`.trim();
  });

  const summary = [
    `**Type:** ${type}`,
    `**Token:** ${token}`,
    `**Period:** ${period}`,
    `**Total (scaled by decimals):** ${totalStr}`,
    `**Count:** ${totals.count}`,
  ].join("\n");

  await saveSession(sessionId, {
    userId,
    type,
    token,
    period,
    cursor: lastCursor ? lastCursor : null,
    lastPageCursor: lastCursor || null,
  });

  const backId = makeCustomId("back", userId, sessionId);
  const prevId = makeCustomId("prev", userId, sessionId);
  const nextId = makeCustomId("next", userId, sessionId);

  const embed = dashboardEmbed(`${type} Dashboard`, summary, lines, "Use buttons to navigate.");

  return { embed, components: [pagerRow(prevId, nextId, backId)], lastCursor };
}

client.once("ready", () => {
  console.log(`Logged in as ${client.user.tag}`);
});

client.on("interactionCreate", async (interaction) => {
  try {
    // Slash commands
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "ledger") {
        const sub = interaction.options.getSubcommand();

        if (sub === "help") {
          return interaction.reply({ ephemeral: true, embeds: [helpEmbed()] });
        }

        if (sub === "latest") {
          const count = interaction.options.getInteger("count") || 10;
          const type = interaction.options.getString("type") || null;
          const token = (interaction.options.getString("token") || "").trim().toUpperCase() || null;

          const { docs } = await queryEntries({
            type,
            token,
            period: "all",
            pageSize: count,
            cursorCreatedAt: null,
          });

          const lines = docs.map(e => {
            const amt = formatIntToDecimal(BigInt(e.amountInt), e.decimals ?? 6);
            const tx = e.explorerUrl ? `[tx](${e.explorerUrl})` : "";
            return `**#${e.entryId}** • ${e.type} • ${amt} ${e.token} • ${e.reason || ""} • ${tx}`.trim();
          });

          const embed = dashboardEmbed("Latest entries", "Latest ledger entries (ACTIVE only).", lines, null);
          return interaction.reply({ ephemeral: true, embeds: [embed] });
        }

        if (sub === "view") {
          const id = interaction.options.getInteger("id");
          const entry = await getEntryById(id);
          if (!entry) return interaction.reply({ ephemeral: true, content: "Entry not found." });
          return interaction.reply({ ephemeral: true, embeds: [entryEmbed(entry)] });
        }

        if (sub === "add") {
          if (!isAdminMember(interaction)) {
            return interaction.reply({ content: "⛔ Admin only.", ephemeral: true });
          }
          

          const type = interaction.options.getString("type");
          const token = interaction.options.getString("token").trim().toUpperCase();
          const amountStr = interaction.options.getString("amount");
          const to = interaction.options.getString("to");
          const from = interaction.options.getString("from") || null;
          const reason = interaction.options.getString("reason");
          const txhash = interaction.options.getString("txhash").trim();
          const note = interaction.options.getString("note") || null;

          const tokenCfg = await getTokenConfig(token);
          if (!tokenCfg) {
            return interaction.reply({ ephemeral: true, content: `Unknown token "${token}". Add it in Firestore ledger_tokens first.` });
          }

          if (!/^0x[a-fA-F0-9]+$/.test(txhash)) {
            return interaction.reply({ ephemeral: true, content: "Invalid txhash format. Expected 0x..." });
          }

          const exists = await txhashExists(txhash);
          if (exists) {
            return interaction.reply({ ephemeral: true, content: "This txhash already exists in the ledger (duplicate blocked)." });
          }

          const decimals = tokenCfg.decimals;
          const amountInt = parseDecimalToInt(amountStr, decimals);

          const toRes = await resolveLabelOrAddress(to);
          const fromRes = from ? await resolveLabelOrAddress(from) : { label: null, address: null };

          // Prepare draft stored in a “pending action session”
          const sessionId = makeSessionId(interaction.user.id);
          const customBase = `LEDGER:admin_add:${interaction.user.id}:${sessionId}`;

          const draft = {
            type,
            token,
            amountInt: amountInt.toString(),
            decimals,
            to,
            from,
            reason,
            note,
            txhash,
          };

          await saveSession(sessionId, {
            kind: "admin_add",
            userId: interaction.user.id,
            draft,
            resolved: { toAddr: toRes.address, fromAddr: fromRes.address },
          });

          const embed = previewAddEmbed(draft, decimals, toRes.address || toRes.label, fromRes.address || fromRes.label);
          const row = confirmRow(customBase);

          return interaction.reply({ ephemeral: true, embeds: [embed], components: [row] });
        }

        if (sub === "void") {
          if (!isAdminMember(interaction)) {
            return interaction.reply({ content: "⛔ Admin only.", ephemeral: true });
          }
          
          const id = interaction.options.getInteger("id");
          const reason = interaction.options.getString("reason");

          const entry = await getEntryById(id);
          if (!entry) return interaction.reply({ ephemeral: true, content: "Entry not found." });
          if (entry.status === "VOID") return interaction.reply({ ephemeral: true, content: "Entry already VOID." });

          const sessionId = makeSessionId(interaction.user.id);
          const customBase = `LEDGER:admin_void:${interaction.user.id}:${sessionId}`;

          await saveSession(sessionId, {
            kind: "admin_void",
            userId: interaction.user.id,
            targetId: id,
            voidReason: reason,
          });

          const embed = previewVoidEmbed(entry, reason);
          const row = confirmRow(customBase);
          return interaction.reply({ ephemeral: true, embeds: [embed], components: [row] });
        }
      }

      // Dashboards
      if (interaction.commandName === "ledgerin" || interaction.commandName === "ledgerout") {
        const type = interaction.commandName === "ledgerin" ? "IN" : "OUT";
        const userId = interaction.user.id;
        const sessionId = makeSessionId(userId);

        const tokens = await listEnabledTokens(50);
        const tokenOptions = [
          { label: "ALL", value: "ALL" },
          ...tokens.map(t => ({ label: t.symbol, value: t.symbol })),
        ];

        await saveSession(sessionId, {
          kind: "dashboard",
          userId,
          type,
          step: "token",
          token: "ALL",
          period: "7d",
          cursor: null,
        });

        const tokenSelectId = makeCustomId("token", userId, sessionId);
        const embed = dashboardEmbed(`${type} Dashboard`, "Select a token to continue.", [], null);

        return interaction.reply({
          ephemeral: true,
          embeds: [embed],
          components: [tokenSelectRow(tokenSelectId, tokenOptions)],
        });
      }
    }

    // Select Menus
    if (interaction.isStringSelectMenu()) {
      const meta = parseCustomId(interaction.customId);
      if (meta.root !== "LEDGER") return;
      if (meta.userId !== interaction.user.id) {
        return interaction.reply({ ephemeral: true, content: "This menu is not for you." });
      }

      const session = await getSession(meta.sessionId);
      if (!session) return interaction.reply({ ephemeral: true, content: "Session expired. Re-run the command." });

      if (meta.prefix === "token") {
        const token = interaction.values[0];
        await saveSession(meta.sessionId, { token, step: "period" });

        const periodSelectId = makeCustomId("period", meta.userId, meta.sessionId);
        const embed = dashboardEmbed(`${session.type} Dashboard`, `Token selected: **${token}**\nNow select a period.`, [], null);

        return interaction.update({
          embeds: [embed],
          components: [periodSelectRow(periodSelectId)],
        });
      }

      if (meta.prefix === "period") {
        const period = interaction.values[0];
        await saveSession(meta.sessionId, { period, step: "results", cursor: null });

        const updated = await getSession(meta.sessionId);
        const { embed, components } = await renderDashboard({
          interaction,
          type: updated.type,
          sessionId: meta.sessionId,
          userId: meta.userId,
          token: updated.token,
          period: updated.period,
          cursor: null,
        });

        return interaction.update({ embeds: [embed], components });
      }
    }

    // Buttons
    if (interaction.isButton()) {
      const id = interaction.customId;

      // Admin confirm/cancel
      if (id.startsWith("LEDGER:admin_add:") || id.startsWith("LEDGER:admin_void:")) {
        const parts = id.split(":");
        const kind = parts[1]; // admin_add or admin_void
        const userId = parts[2];
        const sessionId = parts[3];
        const action = parts[4];

        if (userId !== interaction.user.id) {
          return interaction.reply({ ephemeral: true, content: "Not for you." });
        }

        if (action === "cancel") {
          return interaction.update({ content: "Cancelled.", embeds: [], components: [] });
        }

        const session = await getSession(sessionId);
        if (!session) return interaction.reply({ ephemeral: true, content: "Session expired." });

        if (kind === "admin_add" && action === "confirm") {
          // Create entry in Firestore
          const draft = session.draft;
          const resolved = session.resolved || {};

          const entry = {
            type: draft.type,
            token: draft.token,
            tokenType: draft.token.startsWith("LP_") ? "LP" : "COIN",
            amountInt: draft.amountInt, // stored as string in Firestore
            decimals: draft.decimals,
            amountStr: null,

            to: draft.to,
            from: draft.from || null,
            toAddr: resolved.toAddr || null,
            fromAddr: resolved.fromAddr || null,

            reason: draft.reason,
            note: draft.note || null,

            txhash: draft.txhash,
            explorerUrl: explorerUrlFromTxhash(draft.txhash),

            createdBy: { userId: interaction.user.id, tag: interaction.user.tag },
          };

          const { entryId } = await createLedgerEntry(entry);
          await addAudit("ADD", { userId: interaction.user.id, tag: interaction.user.tag }, { entryId, entry });

          return interaction.update({
            content: `✅ Saved entry **#${entryId}**.`,
            embeds: [],
            components: [],
          });
        }

        if (kind === "admin_void" && action === "confirm") {
          const targetId = session.targetId;
          const voidReason = session.voidReason;

          await voidEntry(targetId, voidReason, { userId: interaction.user.id, tag: interaction.user.tag });
          await addAudit("VOID", { userId: interaction.user.id, tag: interaction.user.tag }, { entryId: targetId, voidReason });

          return interaction.update({
            content: `✅ Entry **#${targetId}** marked as VOID.`,
            embeds: [],
            components: [],
          });
        }
      }

      // Dashboard navigation
      if (id.startsWith("LEDGER:")) {
        const meta = parseCustomId(id);
        if (meta.root !== "LEDGER") return;
        if (meta.userId !== interaction.user.id) {
          return interaction.reply({ ephemeral: true, content: "Not for you." });
        }

        const session = await getSession(meta.sessionId);
        if (!session) return interaction.reply({ ephemeral: true, content: "Session expired. Re-run the command." });

        if (meta.prefix === "back") {
          // go back to token step
          const tokens = await listEnabledTokens(50);
          const tokenOptions = [{ label: "ALL", value: "ALL" }, ...tokens.map(t => ({ label: t.symbol, value: t.symbol }))];
          await saveSession(meta.sessionId, { step: "token", cursor: null });

          const tokenSelectId = makeCustomId("token", meta.userId, meta.sessionId);
          const embed = dashboardEmbed(`${session.type} Dashboard`, "Select a token to continue.", [], null);
          return interaction.update({ embeds: [embed], components: [tokenSelectRow(tokenSelectId, tokenOptions)] });
        }

        if (meta.prefix === "next") {
          // continue from last cursor
          const cursor = session.cursor || null;
          const { embed, components } = await renderDashboard({
            interaction,
            type: session.type,
            sessionId: meta.sessionId,
            userId: meta.userId,
            token: session.token,
            period: session.period,
            cursor,
          });
          return interaction.update({ embeds: [embed], components });
        }

        if (meta.prefix === "prev") {
          // For simplicity in v1, prev is not implemented (needs cursor stack).
          // We keep chat clean and just explain.
          return interaction.reply({ ephemeral: true, content: "Prev not implemented in v1 (needs cursor stack). Use 'Change filters' or re-run the command." });
        }
      }
    }
  } catch (err) {
    console.error(err);
    if (interaction.isRepliable()) {
      try {
        return interaction.reply({ ephemeral: true, content: `Error: ${err.message || "unknown"}` });
      } catch {
        // ignore
      }
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
