"use strict";

const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const hierarchyGuard = require("../../services/HierarchyGuard");
const moderationService = require("../../services/ModerationService");
const { COLOR_EMERALD, COLOR_DANGER } = require("../../utils/constants");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("unban")
    .setDescription("فك الحظر (Unban) عن مستخدم عبر المعرف (ID)")
    .addStringOption((opt) =>
      opt
        .setName("user_id")
        .setDescription("معرف المستخدم (User ID) المراد فك الحظر عنه")
        .setRequired(true)
    )
    .addStringOption((opt) =>
      opt
        .setName("reason")
        .setDescription("سبب فك الحظر")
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

    const userId = interaction.options.getString("user_id").trim();
    const reason = interaction.options.getString("reason") || "فك الحظر إدارياً";

    try {
      await moderationService.applyUnban(
        interaction.guild,
        userId,
        interaction.user,
        reason,
        interaction.channel
      );

      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_EMERALD)
            .setDescription(`✅ تم فك الحظر عن المستخدم (\`${userId}\`) بنجاح وتوثيق ذلك في سجل العقوبات.`),
        ],
      });
    } catch (err) {
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_DANGER)
            .setDescription(`❌ فشل فك الحظر: \`${err.message}\``),
        ],
      });
    }
  },
};
