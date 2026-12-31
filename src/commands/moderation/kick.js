"use strict";

const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const hierarchyGuard = require("../../services/HierarchyGuard");
const moderationService = require("../../services/ModerationService");
const { COLOR_EMERALD, COLOR_DANGER } = require("../../utils/constants");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("kick")
    .setDescription("طرد (Kick) عضو مخالف من السيرفر")
    .addUserOption((opt) =>
      opt
        .setName("user")
        .setDescription("العضو المراد طرده")
        .setRequired(true)
    )
    .addStringOption((opt) =>
      opt
        .setName("reason")
        .setDescription("سبب الطرد بالتفصيل")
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

    const hierarchyError = hierarchyGuard.canModerate(
      interaction.member,
      targetMember,
      interaction.guild.members.me,
      "طرد (Kick)"
    );

    if (hierarchyError) {
      return interaction.editReply({ content: hierarchyError });
    }

    const reason = interaction.options.getString("reason") || "لم يُذكر سبب محدد";

    try {
      await moderationService.applyKick(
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
            .setDescription(`✅ تم طرد <@${targetUser.id}> من السيرفر بنجاح وتوثيق ذلك في سجل العقوبات.`),
        ],
      });
    } catch (err) {
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_DANGER)
            .setDescription(`❌ فشل الطرد: \`${err.message}\``),
        ],
      });
    }
  },
};
