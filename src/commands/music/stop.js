"use strict";

const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const musicService = require("../../services/MusicService");
const { COLOR_EMERALD, COLOR_WARNING } = require("../../utils/constants");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("stop")
    .setDescription("إيقاف الموسيقى ومسح القائمة ومغادرة القناة الصوتية (متاح لجميع الأعضاء)"),

  async execute(interaction) {
    const member = interaction.member;
    const voiceChannel = member.voice.channel;
    const player = musicService.getPlayer(interaction.guild.id);

    if (!player) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_WARNING)
            .setDescription("⚠️ البوت غير متصل بأي قناة صوتية حالياً!"),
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

    player.destroy();

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR_EMERALD)
          .setDescription("⏹️ تم إيقاف التشغيل، ومسح قائمة الانتظار، ومغادرة القناة الصوتية."),
      ],
    });
  },
};
