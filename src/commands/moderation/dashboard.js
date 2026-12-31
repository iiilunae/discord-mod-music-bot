"use strict";

const { SlashCommandBuilder } = require("discord.js");
const panelCommand = require("./panel");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("dashboard")
    .setDescription("فتح لوحة التحكم والإشراف التفاعلية (مرادف لأمر /panel)"),

  async execute(interaction) {
    return panelCommand.execute(interaction);
  },
};
