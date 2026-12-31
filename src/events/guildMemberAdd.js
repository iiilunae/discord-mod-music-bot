"use strict";

const { Events, EmbedBuilder } = require("discord.js");
const { COLOR_EMERALD } = require("../utils/constants");
const configService = require("../services/ConfigService");
const dashboardServer = require("../services/DashboardServer");

module.exports = {
  name: Events.GuildMemberAdd,
  async execute(member) {
    if (!member.guild) return;

    const accountAgeDays = Math.floor((Date.now() - member.user.createdTimestamp) / 86400000);
    dashboardServer.pushLog({
      type: "MEMBER",
      action: "MEMBER_JOIN",
      user: member.user.tag || member.user.username,
      accountAge: accountAgeDays,
      memberCount: member.guild.memberCount,
    });

    const logChannel = await configService.resolveLogChannel(member.guild, "MEMBER");
    if (!logChannel) return;

    const embed = new EmbedBuilder()
      .setTitle("📥 انضمام عضو جديد | Member Joined")
      .setColor(COLOR_EMERALD)
      .setThumbnail(member.user.displayAvatarURL({ dynamic: true }))
      .addFields(
        { name: "👤 العضو:", value: `<@${member.id}> (\`${member.user.tag}\`)`, inline: true },
        { name: "🆔 المعرف:", value: `\`${member.id}\``, inline: true },
        { name: "📅 تاريخ إنشاء الحساب:", value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: false }
      )
      .setTimestamp()
      .setFooter({ text: `إجمالي الأعضاء: ${member.guild.memberCount}` });

    logChannel.send({ embeds: [embed] }).catch(() => {});
  },
};
