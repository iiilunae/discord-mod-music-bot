"use strict";

const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const musicService = require("../../services/MusicService");
const { COLOR_EMERALD, COLOR_WARNING } = require("../../utils/constants");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("loop")
    .setDescription("تفعيل أو تعطيل وضع التكرار (Repeat / Loop) للمقطع الصوتي الحالي"),

  async execute(interaction) {
    const member = interaction.member;
    const voiceChannel = member.voice.channel;
    const player = musicService.getPlayer(interaction.guild.id);

    if (!voiceChannel) {
      return interaction.reply({
        content: "⚠️ يجب أن تكون داخل قناة صوتية لاستخدام هذا الأمر!",
        ephemeral: true,
      });
    }

    if (!player || !player.currentSong) {
      return interaction.reply({
        content: "⚠️ لا يوجد مقطع صوتي قيد التشغيل حالياً لتكراره!",
        ephemeral: true,
      });
    }

    if (player.voiceChannel && player.voiceChannel.id !== voiceChannel.id) {
      return interaction.reply({
        content: `⚠️ يجب أن تكون في نفس القناة الصوتية المتواجد بها البوت (<#${player.voiceChannel.id}>)!`,
        ephemeral: true,
      });
    }

    const isLooping = player.toggleLoop();

    if (player.dashboardMessage) {
      const payload = player.buildDashboard();
      player.dashboardMessage.edit(payload).catch(() => {});
    }

    const embed = new EmbedBuilder()
      .setColor(isLooping ? COLOR_EMERALD : COLOR_WARNING)
      .setDescription(
        isLooping
          ? `🔁 تم **تفعيل** وضع التكرار (Repeat) للأغنية الحالية: [**${player.currentSong.title}**](${player.currentSong.url})`
          : "❌ تم **تعطيل** وضع التكرار (Repeat). ستنتقل الموسيقى للمقطع التالي تلقائياً عند انتهائها."
      )
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  },
};
