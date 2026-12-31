"use strict";

const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const hierarchyGuard = require("../../services/HierarchyGuard");
const moderationService = require("../../services/ModerationService");
const { parseDuration } = require("../../utils/helpers");
const { COLOR_EMERALD, COLOR_DANGER } = require("../../utils/constants");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("mute")
    .setDescription("كتم عضو صوتياً وكتابياً عبر رول المكتومين (Muted Role)")
    .addUserOption((opt) =>
      opt
        .setName("user")
        .setDescription("العضو المراد كتمه")
        .setRequired(true)
    )
    .addStringOption((opt) =>
      opt
        .setName("duration")
        .setDescription("مدة الكتم (مثال: 30m، 2h، 1d) - اتركها فارغة لكتم دائم")
        .setRequired(false)
    )
    .addStringOption((opt) =>
      opt
        .setName("reason")
        .setDescription("سبب الكتم بالتفصيل")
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
      "كتم رول (Mute)"
    );

    if (hierarchyError) {
      return interaction.editReply({ content: hierarchyError });
    }

    const durationStr = interaction.options.getString("duration");
    const durationMs = durationStr ? parseDuration(durationStr) : null;
    const reason = interaction.options.getString("reason") || "لم يُذكر سبب محدد";

    try {
      const result = await moderationService.applyMute(
        interaction.guild,
        targetMember,
        interaction.user,
        durationMs,
        reason,
        interaction.channel
      );

      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_EMERALD)
            .setTitle("🔇 تم كتم العضو بنجاح")
            .setDescription(`تم إعطاء رول المكتومين لـ <@${targetMember.id}> بنجاح وتم إرسال الإشعار لسجل العقوبات.`)
            .addFields(
              { name: "⏳ المدة:", value: `\`${result.durationText}\``, inline: true },
              { name: "📝 السبب:", value: `\`${reason}\``, inline: true }
            ),
        ],
      });
    } catch (err) {
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_DANGER)
            .setDescription(`❌ فشل تطبيق الكتم: \`${err.message}\``),
        ],
      });
    }
  },
};
