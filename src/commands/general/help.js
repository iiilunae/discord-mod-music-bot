"use strict";

const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const { COLOR_EMERALD } = require("../../utils/constants");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("help")
    .setDescription("عرض دليل الأوامر ولوحات التحكم الخاصة بالبوت"),

  async execute(interaction) {
    const embed = new EmbedBuilder()
      .setTitle("🛡️ دليل أوامر بوت الفلاح الصناعي | ModBot Pro")
      .setColor(COLOR_EMERALD)
      .setDescription(
        "بوت إداري وموسيقي متكامل واحترافي يدعم الأوامر التفاعلية ولوحات التحكم ونظام العقوبات الموقوتة."
      )
      .addFields(
        {
          name: "🎵 أوامر الموسيقى (متاحة لجميع الأعضاء):",
          value:
            "`/play <query>` - تشغيل بالاسم أو عبر رابط يوتيوب مباشر (عادي أو شورتس)\n" +
            "`/player` - إظهار لوحة تحكم الموسيقى التفاعلية (Music Dashboard) بأزرار التحكم\n" +
            "`/loop` - تفعيل أو إلغاء وضع التكرار (Repeat) للأغنية الحالية\n" +
            "`/pause` - إيقاف مؤقت للتشغيل\n" +
            "`/resume` - استئناف التشغيل\n" +
            "`/skip` - تخطي المقطع الحالي والانتقال للتالي\n" +
            "`/stop` - إيقاف التشغيل ومسح القائمة ومغادرة الروم\n" +
            "`/queue` - استعراض قائمة الانتظار الحالية",
          inline: false,
        },
        {
          name: "⚡ أوامر الإشراف والعقوبات الموقوتة (Admin Only):",
          value:
            "`/timeout <user> <duration> [reason]` - كتم مؤقت رسمي بديسكورد (10m, 2h, 7d)\n" +
            "`/untimeout <user> [reason]` - إلغاء الكتم المؤقت\n" +
            "`/mute <user> [duration] [reason]` - كتم رول مؤقت أو دائم\n" +
            "`/unmute <user> [reason]` - فك كتم الرول\n" +
            "`/tempban <user> <duration> [reason]` - حظر مؤقت مع فك تلقائي\n" +
            "`/unban <user_id> [reason]` - فك الحظر بواسطة ID\n" +
            "`/kick <user> [reason]` - طرد عضو من السيرفر",
          inline: false,
        },
        {
          name: "🛡️ لوحة التحكم الإدارية:",
          value:
            "`/panel` أو `/dashboard` - لوحة إشرافية خاصة وخفية (Ephemeral) للتحكم بالعضو واختيار العقوبة والمدة بنقرة زر.",
          inline: false,
        }
      )
      .setFooter({ text: "نظام أمني وموسيقي متكامل • تحكم تفاعلي فوري" })
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  },
};
