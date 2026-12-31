"use strict";

const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const musicService = require("../../services/MusicService");
const { COLOR_EMERALD, COLOR_WARNING, COLOR_DANGER } = require("../../utils/constants");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("play")
    .setDescription("تشغيل مقطع صوتي أو إضافة رابط يوتيوب إلى قائمة الانتظار (متاح لجميع الأعضاء)")
    .addStringOption((opt) =>
      opt
        .setName("query")
        .setDescription("اسم المقطع الصوتي أو رابط فيديو يوتيوب (يدعم الروابط المباشرة والشورتس)")
        .setRequired(true)
    ),

  async execute(interaction) {
    const member = interaction.member;
    const voiceChannel = member?.voice?.channel;

    if (!voiceChannel) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_WARNING)
            .setDescription("⚠️ يجب أن تكون متواجداً داخل قناة صوتية أولاً لتشغيل الموسيقى!"),
        ],
        ephemeral: true,
      });
    }

    const botVoiceChannel = interaction.guild.members.me?.voice?.channel;
    if (botVoiceChannel && botVoiceChannel.id !== voiceChannel.id) {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_WARNING)
            .setDescription(`⚠️ البوت متواجد حالياً في قناة أخرى: <#${botVoiceChannel.id}>!`),
        ],
        ephemeral: true,
      });
    }

    await interaction.deferReply();

    const query = interaction.options.getString("query");
    const song = await musicService.searchSong(query);

    if (!song) {
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_DANGER)
            .setDescription("❌ لم يتم العثور على أي نتائج بحث لهذا الرابط أو الاسم! تأكد من صحة الرابط."),
        ],
      });
    }

    song.requester = interaction.user;

    try {
      let player = musicService.getPlayer(interaction.guild.id);
      if (!player) {
        player = await musicService.getOrCreatePlayer(
          interaction.guild,
          voiceChannel,
          interaction.channel
        );
        player.enqueue(song);

        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(COLOR_EMERALD)
              .setDescription(`🎶 تم الاتصال بـ <#${voiceChannel.id}> وبدء تشغيل: [**${song.title}**](${song.url})`),
          ],
        });

        player.playNext();
      } else {
        const position = player.enqueue(song);
        return interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setTitle("📝 تمت الإضافة إلى قائمة الانتظار")
              .setColor(COLOR_EMERALD)
              .setDescription(`[**${song.title}**](${song.url})`)
              .setThumbnail(song.thumbnail)
              .addFields(
                { name: "🔢 المركز في القائمة", value: `#${position}`, inline: true },
                { name: "⏱️ المدة", value: `\`${song.duration}\``, inline: true },
                { name: "👤 الطلب بواسطة", value: `<@${interaction.user.id}>`, inline: true }
              )
              .setFooter({ text: "يمكنك فتح لوحة التحكم التفاعلية عبر أمر /player" }),
          ],
        });
      }
    } catch (err) {
      console.error("[PLAY-ERROR]", err);
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_DANGER)
            .setDescription(`❌ فشل تشغيل الصوت: \`${err.message}\``),
        ],
      });
    }
  },
};
