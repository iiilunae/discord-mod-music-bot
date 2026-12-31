"use strict";

const { Events, ActivityType } = require("discord.js");
const { registerSlashCommands } = require("../handlers/commandHandler");
const moderationService = require("../services/ModerationService");
const dashboardServer = require("../services/DashboardServer");

module.exports = {
  name: Events.ClientReady,
  once: true,
  async execute(client) {
    console.log(`[READY] Logged in as ${client.user.tag} (ID: ${client.user.id})`);

    // Set activity
    client.user.setActivity({
      name: "/help • /play • /panel",
      type: ActivityType.Listening,
    });

    // Auto-register slash commands
    await registerSlashCommands(client);

    // Initialize timed moderation checks
    moderationService.init(client);

    // Start web dashboard server
    dashboardServer.start(client);

    console.log("[STATUS] Bot is ready and listening for events.");
  },
};
