"use strict";

const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const hierarchyGuard = require("../../services/HierarchyGuard");
const moderationService = require("../../services/ModerationService");
const { parseDuration } = require("../../utils/helpers");
const { COLOR_EMERALD, COLOR_DANGER, COLOR_WARNING } = require("../../utils/constants");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("tempban")
    .setDescription("حظر عضو مؤقتاً (Tempban) من السيرفر مع فك الحظر تلقائياً بعد انتهاء المدة")
    .addUserOption((opt) =>
      opt
        .setName("user")
        .setDescription("العضو المراد حظره مؤقتاً")
        .setRequired(true)
    )
    .addStringOption((opt) =>
      opt
        .setName("duration")
        .setDescription("مدة الحظر (مثال: 1h لساعة، 3d لثلاثة أيام، 1w لأسبوع)")
        .setRequired(true)
    )
    .addStringOption((opt) =>
      opt
        .setName("reason")
        .setDescription("سبب الحظر بالتفصيل")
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
      "حظر مؤقت (Tempban)"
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
            .setDescription("⚠️ صيغة المدة غير صالحة! استخدم أرقاماً متبوعة بـ (h للساعات، d للأيام، w للأسابيع)."),
        ],
      });
    }

    const reason = interaction.options.getString("reason") || "لم يُذكر سبب محدد";

    try {
      const result = await moderationService.applyTempBan(
        interaction.guild,
        targetUser,
        interaction.user,
        durationMs,
        reason,
        interaction.channel
      );

      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_EMERALD)
            .setTitle("🔨 تم حظر العضو مؤقتاً بنجاح")
            .setDescription(`تم حظر <@${targetUser.id}> وسيتم فك الحظر تلقائياً بعد انتهاء المدة مع توثيق ذلك في سجل العقوبات.`)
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
            .setDescription(`❌ فشل تطبيق الحظر المؤقت: \`${err.message}\``),
        ],
      });
    }
  },
};
