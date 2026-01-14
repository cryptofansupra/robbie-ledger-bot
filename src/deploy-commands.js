require("dotenv").config();
const { REST, Routes } = require("discord.js");
const { buildCommands } = require("./commands");

async function main() {
  const token = process.env.DISCORD_TOKEN;
  const clientId = process.env.DISCORD_CLIENT_ID;
  const guildId = process.env.GUILD_ID;

  if (!token || !clientId || !guildId) throw new Error("Missing DISCORD_TOKEN / DISCORD_CLIENT_ID / GUILD_ID");

  const rest = new REST({ version: "10" }).setToken(token);
  const commands = buildCommands();

  console.log("Deploying commands...");
  await rest.put(
    Routes.applicationGuildCommands(clientId, guildId),
    { body: commands }
  );
  console.log("Commands deployed to guild:", guildId);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
