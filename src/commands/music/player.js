"use strict";

const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const musicService = require("../../services/MusicService");
const { COLOR_WARNING } = require("../../utils/constants");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("player")
    .setDescription("عرض لوحة تحكم مشغل الموسيقى التفاعلية (Music Dashboard) بأزرار التحكم"),

  async execute(interaction) {
    const player = musicService.getPlayer(interaction.guild.id);

    if (!player || (!player.currentSong && player.queue.length === 0)) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_WARNING)
            .setDescription("📭 لا يوجد مشغل موسيقى نشط حالياً. استخدم `/play` لتشغيل مقطع والتحكم به."),
        ],
        ephemeral: true,
      });
    }

    const payload = player.buildDashboard();
    const reply = await interaction.reply({ ...payload, fetchReply: true });
    player.dashboardMessage = reply;
  },
};
