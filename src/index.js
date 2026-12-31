"use strict";

require("dotenv").config();
const { Client, GatewayIntentBits, Partials } = require("discord.js");
const { loadCommands } = require("./handlers/commandHandler");
const { loadEvents } = require("./handlers/eventHandler");

if (!process.env.BOT_TOKEN) {
  console.error("[FATAL] BOT_TOKEN is missing in your .env file!");
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildModeration,
  ],
  partials: [
    Partials.Message,
    Partials.Channel,
    Partials.GuildMember,
    Partials.User,
  ],
});

// Process safety: prevent sudden crash on unhandled errors
process.on("unhandledRejection", (reason, promise) => {
  console.error("[ANTI-CRASH] Unhandled Rejection at:", promise, "reason:", reason);
});

process.on("uncaughtException", (err, origin) => {
  console.error(`[ANTI-CRASH] Uncaught Exception: ${err.message}`, `origin: ${origin}`);
});

// Load modular commands & events
loadCommands(client);
loadEvents(client);

// Connect
client.login(process.env.BOT_TOKEN).catch((err) => {
  console.error("[LOGIN-ERROR] Could not log in to Discord:", err.message);
  process.exit(1);
});
