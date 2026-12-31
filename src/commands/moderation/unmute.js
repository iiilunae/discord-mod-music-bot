"use strict";

const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const hierarchyGuard = require("../../services/HierarchyGuard");
const moderationService = require("../../services/ModerationService");
const { COLOR_EMERALD, COLOR_DANGER } = require("../../utils/constants");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("unmute")
    .setDescription("فك كتم الرول (Unmute) عن عضو")
    .addUserOption((opt) =>
      opt
        .setName("user")
        .setDescription("العضو المراد فك الكتم عنه")
        .setRequired(true)
    )
    .addStringOption((opt) =>
      opt
        .setName("reason")
        .setDescription("سبب فك الكتم")
        .setRequired(false)
    ),

  async execute(interaction) {
    if (!hierarchyGuard.isAdmin(interaction.member)) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_DANGER)
            .setDescription("⛔ هذا الأمر مخصص للمسؤولين والمشرفين فقط!"),
        ],
        ephemeral: true,
      });
    }

    await interaction.deferReply({ ephemeral: true });

    const targetUser = interaction.options.getUser("user");
    const targetMember = await interaction.guild.members.fetch(targetUser.id).catch(() => null);

    if (!targetMember) {
      return interaction.editReply({ content: "❌ تعذر العثور على هذا العضو في السيرفر." });
    }

    const reason = interaction.options.getString("reason") || "إلغاء الكتم إدارياً";

    try {
      await moderationService.removeMute(
        interaction.guild,
        targetMember,
        interaction.user,
        reason,
        interaction.channel
      );

      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_EMERALD)
            .setDescription(`✅ تم إزالة رول الكتم عن <@${targetMember.id}> بنجاح وتوثيق ذلك في سجل العقوبات.`),
        ],
      });
    } catch (err) {
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_DANGER)
            .setDescription(`❌ فشل فك الكتم: \`${err.message}\``),
        ],
      });
    }
  },
};
