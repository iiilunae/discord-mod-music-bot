"use strict";

const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const musicService = require("../../services/MusicService");
const { COLOR_WARNING, COLOR_EMERALD } = require("../../utils/constants");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("skip")
    .setDescription("تخطي المقطع الصوتي الحالي (متاح لجميع الأعضاء)"),

  async execute(interaction) {
    const member = interaction.member;
    const voiceChannel = member.voice.channel;
    const player = musicService.getPlayer(interaction.guild.id);

    if (!player || !player.currentSong) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_WARNING)
            .setDescription("⚠️ لا يوجد أي مقطع صوتي لتخطيه حالياً!"),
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

    const skipped = player.skip();

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR_EMERALD)
          .setDescription(`⏭️ تم تخطي: **${skipped.title}**`),
      ],
    });
  },
};
