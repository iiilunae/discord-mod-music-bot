"use strict";

const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const musicService = require("../../services/MusicService");
const { COLOR_WARNING, COLOR_EMERALD } = require("../../utils/constants");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("resume")
    .setDescription("استئناف تشغيل المقطع الصوتي المتوقف مؤقتاً (متاح لجميع الأعضاء)"),

  async execute(interaction) {
    const member = interaction.member;
    const voiceChannel = member.voice.channel;
    const player = musicService.getPlayer(interaction.guild.id);

    if (!player || !player.currentSong) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_WARNING)
            .setDescription("⚠️ لا يوجد أي مقطع صوتي متوقف حالياً!"),
        ],
        ephemeral: true,
      });
    }

    if (!voiceChannel || (player.voiceChannel && player.voiceChannel.id !== voiceChannel.id)) {
      return interaction.reply({
        content: `⚠️ يجب أن تكون داخل نفس القناة الصوتية (<#${player.voiceChannel?.id}>)!`,
        ephemeral: true,
      });
    }

    player.player.unpause();
    player.isPlaying = true;

    if (player.dashboardMessage) {
      const payload = player.buildDashboard();
      player.dashboardMessage.edit(payload).catch(() => {});
    }

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR_EMERALD)
          .setDescription("▶️ تم استئناف تشغيل المقطع الصوتي بنجاح."),
      ],
    });
  },
};
