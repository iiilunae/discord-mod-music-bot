"use strict";

const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const { COLOR_EMERALD } = require("../../utils/constants");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("ping")
    .setDescription("قياس سرعة استجابة البوت (Ping)"),

  async execute(interaction) {
    const sent = await interaction.reply({ content: "🏓 جاري القياس...", fetchReply: true });
    const latency = sent.createdTimestamp - interaction.createdTimestamp;
    const apiLatency = Math.round(interaction.client.ws.ping);

    const embed = new EmbedBuilder()
      .setTitle("🏓 سرعة الاستجابة | Bot Latency")
      .setColor(COLOR_EMERALD)
      .addFields(
        { name: "⚡ استجابة الرسائل (Roundtrip):", value: `\`${latency}ms\``, inline: true },
        { name: "🌐 استجابة ديسكورد API:", value: `\`${apiLatency}ms\``, inline: true }
      )
      .setTimestamp();

    return interaction.editReply({ content: null, embeds: [embed] });
  },
};
