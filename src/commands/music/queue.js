"use strict";

const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const musicService = require("../../services/MusicService");
const { COLOR_WARNING } = require("../../utils/constants");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("queue")
    .setDescription("عرض قائمة الانتظار والمقطع الصوتي المشغل حالياً"),

  async execute(interaction) {
    const player = musicService.getPlayer(interaction.guild.id);

    if (!player || (!player.currentSong && player.queue.length === 0)) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_WARNING)
            .setDescription("📭 قائمة الانتظار فارغة حالياً. استخدم `/play` لإضافة مقاطع."),
        ],
        ephemeral: true,
      });
    }

    const embed = player.buildQueueEmbed();
    return interaction.reply({ embeds: [embed] });
  },
};
