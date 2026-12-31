"use strict";

const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const hierarchyGuard = require("../../services/HierarchyGuard");
const moderationService = require("../../services/ModerationService");
const { parseDuration } = require("../../utils/helpers");
const { COLOR_WARNING, COLOR_EMERALD, COLOR_DANGER } = require("../../utils/constants");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("timeout")
    .setDescription("تطبيق كتم مؤقت (Timeout) على عضو مخالف مع تحديد المدة والسبب")
    .addUserOption((opt) =>
      opt
        .setName("user")
        .setDescription("العضو المراد معاقبته")
        .setRequired(true)
    )
    .addStringOption((opt) =>
      opt
        .setName("duration")
        .setDescription("المدة الزمنية (مثال: 10m للدقائق، 2h للساعات، 7d للأيام)")
        .setRequired(true)
    )
    .addStringOption((opt) =>
      opt
        .setName("reason")
        .setDescription("سبب العقوبة بالتفصيل")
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
      "كتم مؤقت (Timeout)"
    );

    if (hierarchyError) {
      return interaction.editReply({ content: hierarchyError });
    }

    const durationStr = interaction.options.getString("duration");
    const durationMs = parseDuration(durationStr);

    if (!durationMs) {
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_WARNING)
            .setDescription("⚠️ صيغة المدة غير صالحة! استخدم أرقاماً متبوعة بـ (m للدقائق، h للساعات، d للأيام). مثال: `10m` أو `2h` أو `1d`."),
        ],
      });
    }

    const MAX_TIMEOUT = 28 * 24 * 60 * 60 * 1000;
    if (durationMs > MAX_TIMEOUT) {
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_WARNING)
            .setDescription("⚠️ أقصى مدة كتم مؤقت (Timeout) يدعمها ديسكورد هي 28 يوماً!"),
        ],
      });
    }

    const reason = interaction.options.getString("reason") || "لم يُذكر سبب محدد";

    try {
      const result = await moderationService.applyTimeout(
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
            .setTitle("✅ تم تطبيق الكتم المؤقت بنجاح")
            .setDescription(`تم تطبيق كتم مؤقت على <@${targetMember.id}> بنجاح وتم إرسال الإشعار إلى سجل العقوبات الإدارية.`)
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
            .setDescription(`❌ فشل تطبيق العقوبة: \`${err.message}\``),
        ],
      });
    }
  },
};
