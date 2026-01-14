const { SlashCommandBuilder } = require("discord.js");

function buildCommands() {
  const ledger = new SlashCommandBuilder()
    .setName("ledger")
    .setDescription("Ledger tools")
    .addSubcommand(sc =>
      sc.setName("help").setDescription("Show help")
    )
    .addSubcommand(sc =>
      sc.setName("latest")
        .setDescription("Show latest ledger entries")
        .addIntegerOption(o => o.setName("count").setDescription("How many (max 50)").setMinValue(1).setMaxValue(50))
        .addStringOption(o => o.setName("type").setDescription("IN / OUT / TRANSFER").addChoices(
          { name: "IN", value: "IN" },
          { name: "OUT", value: "OUT" },
          { name: "TRANSFER", value: "TRANSFER" }
        ))
        .addStringOption(o => o.setName("token").setDescription("Token symbol (optional)"))
    )
    .addSubcommand(sc =>
      sc.setName("view")
        .setDescription("View a specific ledger entry by ID")
        .addIntegerOption(o => o.setName("id").setDescription("Entry ID").setRequired(true))
    )
    // ADMIN: add
    .addSubcommand(sc =>
      sc.setName("add")
        .setDescription("ADMIN: Add ledger entry (preview + confirm)")
        .addStringOption(o => o.setName("type").setDescription("IN / OUT / TRANSFER").setRequired(true).addChoices(
          { name: "IN", value: "IN" },
          { name: "OUT", value: "OUT" },
          { name: "TRANSFER", value: "TRANSFER" }
        ))
        .addStringOption(o => o.setName("amount").setDescription('Amount as string (example: "123.45")').setRequired(true))
        .addStringOption(o => o.setName("token").setDescription("Token symbol (example: SYRUP)").setRequired(true))
        .addStringOption(o => o.setName("to").setDescription("To address 0x... or label").setRequired(true))
        .addStringOption(o => o.setName("reason").setDescription("Reason").setRequired(true).addChoices(
          { name: "burn", value: "burn" },
          { name: "lp", value: "lp" },
          { name: "withdrawal", value: "withdrawal" },
          { name: "deposit", value: "deposit" },
          { name: "swap", value: "swap" },
          { name: "stake", value: "stake" },
          { name: "unstake", value: "unstake" },
          { name: "rewards", value: "rewards" },
          { name: "airdrop", value: "airdrop" },
          { name: "other", value: "other" },
        ))
        .addStringOption(o => o.setName("txhash").setDescription("0x... transaction hash").setRequired(true))
        .addStringOption(o => o.setName("note").setDescription("Optional note"))
        .addStringOption(o => o.setName("from").setDescription("Optional from address or label"))
    )
    // ADMIN: void
    .addSubcommand(sc =>
      sc.setName("void")
        .setDescription("ADMIN: Void an entry (does not delete)")
        .addIntegerOption(o => o.setName("id").setDescription("Entry ID").setRequired(true))
        .addStringOption(o => o.setName("reason").setDescription("Why void?").setRequired(true))
    );

  const ledgerIn = new SlashCommandBuilder()
    .setName("ledgerin")
    .setDescription("Dashboard: Incoming (IN) ledger");

  const ledgerOut = new SlashCommandBuilder()
    .setName("ledgerout")
    .setDescription("Dashboard: Outgoing (OUT) ledger");

  return [ledger, ledgerIn, ledgerOut].map(c => c.toJSON());
}

module.exports = { buildCommands };
