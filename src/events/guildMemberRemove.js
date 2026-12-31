"use strict";

const { Events, EmbedBuilder } = require("discord.js");
const { COLOR_DANGER } = require("../utils/constants");
const configService = require("../services/ConfigService");
const dashboardServer = require("../services/DashboardServer");

module.exports = {
  name: Events.GuildMemberRemove,
  async execute(member) {
    if (!member.guild) return;

    dashboardServer.pushLog({
      type: "MEMBER",
      action: "MEMBER_LEAVE",
      user: member.user.tag || member.user.username,
      memberCount: member.guild.memberCount,
    });

    const logChannel = await configService.resolveLogChannel(member.guild, "MEMBER");
    if (!logChannel) return;

    const embed = new EmbedBuilder()
      .setTitle("📤 مغادرة عضو | Member Left")
      .setColor(COLOR_DANGER)
      .setThumbnail(member.user.displayAvatarURL({ dynamic: true }))
      .addFields(
        { name: "👤 العضو:", value: `<@${member.id}> (\`${member.user.tag}\`)`, inline: true },
        { name: "🆔 المعرف:", value: `\`${member.id}\``, inline: true }
      )
      .setTimestamp()
      .setFooter({ text: `إجمالي الأعضاء: ${member.guild.memberCount}` });

    logChannel.send({ embeds: [embed] }).catch(() => {});
  },
};
