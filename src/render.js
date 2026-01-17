const { EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const { formatIntToDecimal } = require("./amounts");

function helpEmbed() {
  return new EmbedBuilder()
    .setTitle("Ledger Bot Help")
    .setDescription([
      "**Dashboards (ephemeral):**",
      "- `/ledgerin` : incoming dashboard",
      "- `/ledgerout` : outgoing dashboard",
      "",
      "**Quick reads (ephemeral):**",
      "- `/ledger latest [count] [type] [token]`",
      "- `/ledger view id:<id>`",
      "",
      "**Admin only:**",
      "- `/ledger add ...` (preview + confirm)",
      "- `/ledger void id reason` (preview + confirm)",
    ].join("\n"));
}

function entryEmbed(entry) {
  const amountStr = formatIntToDecimal(BigInt(entry.amountInt), entry.decimals);
  const status = entry.status || "ACTIVE";

  const embed = new EmbedBuilder()
    .setTitle(`Ledger Entry #${entry.entryId} ${status === "VOID" ? "(VOID)" : ""}`)
    .addFields(
      { name: "Type", value: entry.type, inline: true },
      { name: "Token", value: entry.token, inline: true },
      { name: "Amount", value: amountStr, inline: true },
      { name: "To", value: entry.toAddr || entry.to || "-", inline: false },
      { name: "From", value: entry.fromAddr || entry.from || "-", inline: false },
      { name: "Reason", value: entry.reason || "-", inline: true },
      { name: "Note", value: entry.note || "-", inline: true },
      { name: "Tx", value: entry.explorerUrl ? `[View](${entry.explorerUrl})` : (entry.txhash || "-"), inline: false },
    )
    .setFooter({ text: `CreatedBy: ${entry.createdBy?.tag || "unknown"}` });

  // ✅ VOID details (transparency)
  if (status === "VOID") {
    embed.addFields(
      { name: "Void reason", value: entry.voidReason || "-", inline: false },
      { name: "Voided by", value: entry.voidedBy?.tag || entry.voidedBy?.userId || "-", inline: true },
      { name: "Voided at", value: entry.voidedAt?.toDate ? `<t:${Math.floor(entry.voidedAt.toDate().getTime() / 1000)}:f>` : "-", inline: true },
    );
  }

  return embed;
}


function previewAddEmbed(draft, tokenDecimals, resolvedTo, resolvedFrom) {
  const amountStr = formatIntToDecimal(BigInt(draft.amountInt), tokenDecimals);

  return new EmbedBuilder()
    .setTitle("Preview: Add Ledger Entry")
    .setDescription("Check everything, then confirm.")
    .addFields(
      { name: "Type", value: draft.type, inline: true },
      { name: "Token", value: draft.token, inline: true },
      { name: "Amount", value: amountStr, inline: true },
      { name: "To", value: resolvedTo || draft.to, inline: false },
      { name: "From", value: resolvedFrom || draft.from || "-", inline: false },
      { name: "Reason", value: draft.reason, inline: true },
      { name: "Note", value: draft.note || "-", inline: true },
      { name: "Txhash", value: draft.txhash, inline: false },
    );
}

function previewVoidEmbed(entry, reason) {
  return new EmbedBuilder()
    .setTitle(`Preview: VOID Entry #${entry.entryId}`)
    .setDescription("This will mark the entry as VOID (it will not be deleted).")
    .addFields(
      { name: "Reason", value: reason, inline: false },
      { name: "Tx", value: entry.explorerUrl ? `[View](${entry.explorerUrl})` : (entry.txhash || "-"), inline: false },
    );
}

function confirmRow(customIdBase) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${customIdBase}:confirm`)
      .setLabel("Confirm")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`${customIdBase}:cancel`)
      .setLabel("Cancel")
      .setStyle(ButtonStyle.Secondary),
  );
  return row;
}

// Dashboard UI
function tokenSelectRow(customId, tokenOptions) {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder("Select token")
    .addOptions(tokenOptions);

  return new ActionRowBuilder().addComponents(menu);
}

function periodSelectRow(customId) {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder("Select period")
    .addOptions([
      { label: "All-time", value: "all" },
      { label: "30 days", value: "30d" },
      { label: "7 days", value: "7d" },
      { label: "24 hours", value: "24h" },
    ]);

  return new ActionRowBuilder().addComponents(menu);
}

function pagerRow(customIdPrev, customIdNext, customIdBack) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(customIdPrev).setLabel("Prev").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(customIdNext).setLabel("Next").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(customIdBack).setLabel("Change filters").setStyle(ButtonStyle.Primary),
  );
}

function dashboardEmbed(title, summary, lines, pageInfo) {
  const embed = new EmbedBuilder()
    .setTitle(title)
    .setDescription(summary);

  if (lines.length) {
    embed.addFields({ name: "Entries", value: lines.join("\n").slice(0, 1024) });
  } else {
    embed.addFields({ name: "Entries", value: "_No entries found for these filters._" });
  }

  if (pageInfo) embed.setFooter({ text: pageInfo });
  return embed;
}

module.exports = {
  helpEmbed,
  entryEmbed,
  previewAddEmbed,
  previewVoidEmbed,
  confirmRow,
  tokenSelectRow,
  periodSelectRow,
  pagerRow,
  dashboardEmbed,
};
