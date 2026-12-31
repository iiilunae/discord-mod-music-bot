"use strict";

const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  UserSelectMenuBuilder,
} = require("discord.js");
const hierarchyGuard = require("../../services/HierarchyGuard");
const musicService = require("../../services/MusicService");
const moderationService = require("../../services/ModerationService");
const configService = require("../../services/ConfigService");
const { COLOR_EMERALD, COLOR_DANGER, COLOR_INFO } = require("../../utils/constants");

const selectedUserPerMod = new Map();

function buildDashboardPayload(guild, adminMember, targetMember = null) {
  let userSection = "📌 **لم يتم تحديد عضو بعد.**\nاختر عضواً من القائمة المنسدلة بالأسفل للتحكم به.";
  const targetId = targetMember ? targetMember.id : "none";

  if (targetMember) {
    const isTimedOut = targetMember.isCommunicationDisabled();
    const timeoutUntil = isTimedOut ? targetMember.communicationDisabledUntil : null;
    const isMutedRole = targetMember.roles.cache.some(
      (r) => r.name.toLowerCase() === "muted" || r.name === "مكتوم"
    );

    userSection =
      `👤 **العضو المحدد:** <@${targetMember.id}> (\`${targetMember.user.tag || targetMember.user.username}\`)\n` +
      `🆔 **المعرف:** \`${targetMember.id}\`\n` +
      `📅 **تاريخ الانضمام:** <t:${Math.floor(targetMember.joinedTimestamp / 1000)}:R>\n` +
      `⚡ **حالة التايم أوت:** ${isTimedOut ? `\`مكتوم حتى\` <t:${Math.floor(timeoutUntil.getTime() / 1000)}:R>` : "`غير مطبق`"}\n` +
      `🔇 **حالة كتم الرول:** ${isMutedRole ? "`مكتوم برول Muted`" : "`غير مطبق`"}\n` +
      `🎖️ **أعلى رتبة:** \`${targetMember.roles.highest.name}\``;
  }

  const embed = new EmbedBuilder()
    .setTitle("🛡️ لوحة التحكم والإشراف | MODBOT DASHBOARD")
    .setDescription(
      `مرحباً بك يا <@${adminMember.id}> في لوحة التحكم الإدارية السريعة.\n\n` +
      `${userSection}\n\n` +
      `⚙️ **خيارات التحكم المتاحة:**\n` +
      `• **كتم مؤقت (Timeout):** كتم ديسكورد الرسمي مع تحديد المدة والسبب.\n` +
      `• **كتم رول (Mute):** سلب صلاحيات الكتابة والتحدث عبر رول Muted.\n` +
      `• **حظر مؤقت (Tempban):** حظر مع فك تلقائي وتوثيق بالسجل.\n` +
      `• **طرد (Kick):** إخراج العضو من السيرفر فوراً.\n` +
      `• **فك العقوبات:** إزالة التايم أوت أو رول الكتم بنقرة واحدة.`
    )
    .setColor(COLOR_EMERALD)
    .setThumbnail(targetMember ? targetMember.user.displayAvatarURL({ dynamic: true }) : guild.iconURL())
    .setFooter({ text: "لوحة التحكم الإشرافية المباشرة وتوثق كافة الإجراءات بسجل العقوبات." })
    .setTimestamp();

  const selectMenuRow = new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder()
      .setCustomId("panel_user_select")
      .setPlaceholder("🔍 اختر العضو المراد تطبيق الإجراء عليه...")
  );

  const buttonsRow1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`panel_btn_timeout_${targetId}`)
      .setLabel("كتم مؤقت (Timeout)")
      .setStyle(ButtonStyle.Primary)
      .setEmoji("⚡")
      .setDisabled(!targetMember),

    new ButtonBuilder()
      .setCustomId(`panel_btn_mute_${targetId}`)
      .setLabel("كتم رول (Mute)")
      .setStyle(ButtonStyle.Secondary)
      .setEmoji("🔇")
      .setDisabled(!targetMember),

    new ButtonBuilder()
      .setCustomId(`panel_btn_tempban_${targetId}`)
      .setLabel("حظر مؤقت (Tempban)")
      .setStyle(ButtonStyle.Danger)
      .setEmoji("🔨")
      .setDisabled(!targetMember),

    new ButtonBuilder()
      .setCustomId(`panel_btn_kick_${targetId}`)
      .setLabel("طرد (Kick)")
      .setStyle(ButtonStyle.Danger)
      .setEmoji("👢")
      .setDisabled(!targetMember),

    new ButtonBuilder()
      .setCustomId("panel_btn_unban_none")
      .setLabel("فك حظر (Unban)")
      .setStyle(ButtonStyle.Success)
      .setEmoji("🔓")
  );

  const buttonsRow2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`panel_btn_untimeout_${targetId}`)
      .setLabel("فك التايم أوت")
      .setStyle(ButtonStyle.Success)
      .setEmoji("✨")
      .setDisabled(!targetMember),

    new ButtonBuilder()
      .setCustomId(`panel_btn_unmute_${targetId}`)
      .setLabel("فك الميوت (Unmute)")
      .setStyle(ButtonStyle.Success)
      .setEmoji("🔊")
      .setDisabled(!targetMember),

    new ButtonBuilder()
      .setCustomId(`panel_btn_refresh_${targetId}`)
      .setLabel("تحديث")
      .setStyle(ButtonStyle.Secondary)
      .setEmoji("🔄"),

    new ButtonBuilder()
      .setCustomId("panel_btn_config_none")
      .setLabel("إعدادات القنوات")
      .setStyle(ButtonStyle.Primary)
      .setEmoji("⚙️")
  );

  const buttonsRow3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("panel_btn_music_none")
      .setLabel("مشغل الموسيقى")
      .setStyle(ButtonStyle.Primary)
      .setEmoji("🎵"),

    new ButtonBuilder()
      .setCustomId("panel_btn_status_none")
      .setLabel("حالة البوت والمساعدة")
      .setStyle(ButtonStyle.Secondary)
      .setEmoji("📊")
  );

  return {
    embeds: [embed],
    components: [selectMenuRow, buttonsRow1, buttonsRow2, buttonsRow3],
    ephemeral: true,
  };
}

function buildMusicGuiPayload(guild) {
  const player = musicService.getPlayer(guild.id);
  const current = player?.currentSong;
  const queueCount = player?.queue?.length || 0;

  const embed = new EmbedBuilder()
    .setTitle("🎵 التحكم في مشغل الموسيقى | Music GUI")
    .setColor(COLOR_INFO)
    .setDescription(
      current
        ? `🎶 **قيد التشغيل الآن:** [${current.title}](${current.url})\n⏱️ **المدة:** \`${current.duration}\` • 📋 **في الانتظار:** \`${queueCount}\` مقطع\n🔁 **التكرار:** ${player.isLooping ? "`مفعل`" : "`معطل`"}`
        : "🔇 **لا يوجد مقطع قيد التشغيل حالياً.**\nاضغط على **تشغيل مقطع** وأدخل اسم الأغنية أو رابط يوتيوب (يجب أن تكون داخل روم صوتي)."
    )
    .setFooter({ text: `سيرفر ${guild.name} • لوحة خاصة بك فقط` })
    .setTimestamp();

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("panel_music_play")
      .setLabel("تشغيل مقطع")
      .setStyle(ButtonStyle.Success)
      .setEmoji("▶️"),
    new ButtonBuilder()
      .setCustomId("panel_music_playpause")
      .setLabel("إيقاف / استئناف")
      .setStyle(ButtonStyle.Primary)
      .setEmoji("⏯️")
      .setDisabled(!player),
    new ButtonBuilder()
      .setCustomId("panel_music_skip")
      .setLabel("تخطي")
      .setStyle(ButtonStyle.Secondary)
      .setEmoji("⏭️")
      .setDisabled(!player || !current),
    new ButtonBuilder()
      .setCustomId("panel_music_loop")
      .setLabel("تكرار")
      .setStyle(ButtonStyle.Secondary)
      .setEmoji("🔁")
      .setDisabled(!player),
    new ButtonBuilder()
      .setCustomId("panel_music_stop")
      .setLabel("إيقاف وخروج")
      .setStyle(ButtonStyle.Danger)
      .setEmoji("⏹️")
      .setDisabled(!player)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("panel_music_queue")
      .setLabel("عرض القائمة")
      .setStyle(ButtonStyle.Secondary)
      .setEmoji("📋")
      .setDisabled(!player),
    new ButtonBuilder()
      .setCustomId("config_btn_back_panel")
      .setLabel("العودة للوحة التحكم")
      .setStyle(ButtonStyle.Secondary)
      .setEmoji("🛡️")
  );

  return { embeds: [embed], components: [row1, row2], ephemeral: true };
}

function buildStatusHelpPayload(guild, client) {
  const cfg = configService.getGuildConfig(guild.id);
  const uptimeSec = Math.floor(process.uptime());
  const hrs = Math.floor(uptimeSec / 3600);
  const mins = Math.floor((uptimeSec % 3600) / 60);
  const port = process.env.PORT || 3000;

  const embed = new EmbedBuilder()
    .setTitle("📊 حالة البوت ودليل الاستخدام | Bot Status & Guide")
    .setColor(COLOR_EMERALD)
    .addFields(
      { name: "📡 سرعة الاستجابة (Ping)", value: `\`${Math.round(client.ws.ping)} ms\``, inline: true },
      { name: "⏱️ مدة التشغيل", value: `\`${hrs}h ${mins}m\``, inline: true },
      { name: "🌐 داش بورد الويب", value: `\`Port ${port}\``, inline: true },
      {
        name: "⚖️ العقوبات النشطة",
        value: `حظر مؤقت: \`${moderationService.activePunishments.tempbans.length}\` • كتم مؤقت: \`${moderationService.activePunishments.tempmutes.length}\``,
        inline: false,
      },
      {
        name: "📋 قنوات السجلات الحالية",
        value:
          `• الرسائل: ${cfg.msgLogChannel ? `<#${cfg.msgLogChannel}>` : "`غير محدد`"}\n` +
          `• الأعضاء: ${cfg.memberLogChannel ? `<#${cfg.memberLogChannel}>` : "`غير محدد`"}\n` +
          `• الصوتيات: ${cfg.voiceLogChannel ? `<#${cfg.voiceLogChannel}>` : "`غير محدد`"}`,
        inline: false,
      },
      {
        name: "💡 طريقة الاستخدام السريعة",
        value:
          "• استخدم `/panel` لإدارة الأعضاء، ضبط القنوات، وتشغيل الموسيقى بواجهة خاصة بك فقط.\n" +
          "• إشعارات العقوبات تُرسل فقط في القناة التي نُفذت فيها العقوبة.",
        inline: false,
      }
    )
    .setFooter({ text: `سيرفر ${guild.name}` })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("config_btn_back_panel")
      .setLabel("العودة للوحة التحكم")
      .setStyle(ButtonStyle.Secondary)
      .setEmoji("🛡️")
  );

  return { embeds: [embed], components: [row], ephemeral: true };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("panel")
    .setDescription("فتح لوحة التحكم والإشراف التفاعلية (خاصة بك فقط Ephemeral)"),

  selectedUserPerMod,
  buildDashboardPayload,
  buildMusicGuiPayload,
  buildStatusHelpPayload,

  async execute(interaction) {
    if (!hierarchyGuard.isAdmin(interaction.member)) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_DANGER)
            .setDescription("⛔ لوحة الإشراف مخصصة للمسؤولين والمشرفين فقط!"),
        ],
        ephemeral: true,
      });
    }

    const payload = buildDashboardPayload(interaction.guild, interaction.member, null);
    return interaction.reply(payload);
  },
};
