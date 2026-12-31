"use strict";

const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ChannelSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ChannelType,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");
const hierarchyGuard = require("../../services/HierarchyGuard");
const configService = require("../../services/ConfigService");
const { COLOR_EMERALD, COLOR_DANGER, COLOR_INFO } = require("../../utils/constants");

function formatChannelMention(id) {
  return id ? `<#${id}> (\`${id}\`)` : "`غير محدد`";
}

function buildChannelConfigPayload(guild) {
  const cfg = configService.getGuildConfig(guild.id);

  const embed = new EmbedBuilder()
    .setTitle("⚙️ إعدادات قنوات السجلات | Channel Configuration")
    .setColor(COLOR_INFO)
    .setDescription(
      "اختر القنوات المخصصة لكل نوع من السجلات من القوائم بالأسفل.\n" +
      "⚠️ **ملاحظة:** تنبيهات العقوبات (Timeout / Mute / Ban / Kick) تُرسل **فقط** في القناة التي تم تنفيذ الأمر فيها."
    )
    .addFields(
      {
        name: "💬 قناة سجل الرسائل (حذف / تعديل)",
        value: formatChannelMention(cfg.msgLogChannel),
        inline: false,
      },
      {
        name: "👥 قناة سجل الأعضاء (دخول / خروج)",
        value: formatChannelMention(cfg.memberLogChannel),
        inline: false,
      },
      {
        name: "🔊 قناة سجل الغرف الصوتية",
        value: formatChannelMention(cfg.voiceLogChannel),
        inline: false,
      },
      {
        name: "🛡️ الرتب المسموح لها بالتحكم (لوحة الويب + /panel)",
        value: cfg.allowedRoleIds?.length
          ? cfg.allowedRoleIds.map((id) => `<@&${id}>`).join(" ، ")
          : "`صلاحية Administrator أو مالك السيرفر فقط (الافتراضي)`",
        inline: false,
      }
    )
    .setFooter({ text: `سيرفر ${guild.name} • يتم الحفظ تلقائياً` })
    .setTimestamp();

  const msgRow = new ActionRowBuilder().addComponents(
    new ChannelSelectMenuBuilder()
      .setCustomId("config_channel_MSG")
      .setPlaceholder("💬 اختر قناة سجل الرسائل...")
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
  );

  const memberRow = new ActionRowBuilder().addComponents(
    new ChannelSelectMenuBuilder()
      .setCustomId("config_channel_MEMBER")
      .setPlaceholder("👥 اختر قناة سجل الأعضاء (دخول/خروج)...")
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
  );

  const voiceRow = new ActionRowBuilder().addComponents(
    new ChannelSelectMenuBuilder()
      .setCustomId("config_channel_VOICE")
      .setPlaceholder("🔊 اختر قناة سجل الغرف الصوتية...")
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
  );

  const rolesRow = new ActionRowBuilder().addComponents(
    new RoleSelectMenuBuilder()
      .setCustomId("config_roles_ALLOWED")
      .setPlaceholder("🛡️ اختر الرتب المسموح لها باستخدام البوت والداش بورد...")
      .setMinValues(0)
      .setMaxValues(10)
  );

  const actionsRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("config_btn_reset")
      .setLabel("إعادة ضبط للافتراضي")
      .setStyle(ButtonStyle.Danger)
      .setEmoji("🔄"),
    new ButtonBuilder()
      .setCustomId("config_btn_back_panel")
      .setLabel("العودة للوحة التحكم")
      .setStyle(ButtonStyle.Secondary)
      .setEmoji("🛡️")
  );

  return {
    embeds: [embed],
    components: [msgRow, memberRow, voiceRow, rolesRow, actionsRow],
    ephemeral: true,
  };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("setup")
    .setDescription("إعداد وتخصيص قنوات السجلات مباشرة من الديسكورد"),

  buildChannelConfigPayload,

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

    return interaction.reply(buildChannelConfigPayload(interaction.guild));
  },
};
