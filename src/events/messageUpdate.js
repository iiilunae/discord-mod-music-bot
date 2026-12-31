"use strict";

const { Events, EmbedBuilder } = require("discord.js");
const { COLOR_WARNING } = require("../utils/constants");
const configService = require("../services/ConfigService");
const dashboardServer = require("../services/DashboardServer");

module.exports = {
  name: Events.MessageUpdate,
  async execute(oldMessage, newMessage) {
    if (!newMessage || newMessage.partial || !newMessage.guild || newMessage.author?.bot) return;
    if (oldMessage.content === newMessage.content) return;

    dashboardServer.pushLog({
      type: "MSG",
      action: "MESSAGE_UPDATE",
      author: newMessage.author.tag || newMessage.author.username,
      channelName: newMessage.channel?.name,
      channelId: newMessage.channel?.id,
      oldContent: oldMessage.content || "",
      newContent: newMessage.content || "",
    });

    const logChannel = await configService.resolveLogChannel(newMessage.guild, "MSG");
    if (!logChannel) return;

    const embed = new EmbedBuilder()
      .setTitle("✏️ تعديل رسالة | Message Edited")
      .setColor(COLOR_WARNING)
      .addFields(
        { name: "👤 الكاتب:", value: `<@${newMessage.author.id}> (\`${newMessage.author.tag}\`)`, inline: true },
        { name: "📍 القناة:", value: `<#${newMessage.channel.id}>`, inline: true },
        { name: "📄 المحتوى القديم:", value: oldMessage.content ? `\`\`\`\n${oldMessage.content.slice(0, 500)}\n\`\`\`` : "`غير متوفر`" },
        { name: "📝 المحتوى الجديد:", value: newMessage.content ? `\`\`\`\n${newMessage.content.slice(0, 500)}\n\`\`\`` : "`غير متوفر`" }
      )
      .setTimestamp()
      .setFooter({ text: `Message ID: ${newMessage.id}` });

    logChannel.send({ embeds: [embed] }).catch(() => {});
  },
};
